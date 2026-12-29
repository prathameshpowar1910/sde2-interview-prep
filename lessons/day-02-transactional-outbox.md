# Transactional outbox: reliable event publication without dual writes

*A payment service updates its database and publishes a message. The database commit succeeds, but the broker is unavailable. Or the message is published, then the database transaction rolls back. How do you prevent these two systems from disagreeing?*

> **Core idea:** Write the business change and an event record in the same local database transaction. A separate relay publishes committed outbox records to the broker. Delivery is normally at least once, so consumers must be idempotent.

## Learning objectives

By the end of this lesson, you should be able to:

- Explain the dual-write problem and why a local database transaction cannot atomically commit a separate broker operation.
- Design an outbox schema and write business data plus an event in one transaction.
- Compare polling relays with transaction-log/CDC relays.
- Handle duplicate delivery, ordering, retries, poison events, and relay crashes.
- Describe the security, observability, operational and scaling controls expected in a production system.

## Visual map

The application transaction writes two rows in one database commit: the business state and its outbox event. A relay later publishes committed events. The broker may deliver more than once, so the consumer records processed event IDs in the same transaction as its own business update.

```mermaid
flowchart TD
    A[API command] --> B[One database transaction]
    B --> C[Update payment state]
    B --> D[Insert outbox event]
    C --> E[(Commit)]
    D --> E
    E --> F[Outbox relay]
    F --> G[Message broker]
    G --> H[Consumer]
    H --> I[Deduplicate event ID]
    I --> J[Apply consumer state change]
```

The key boundary is the local database commit. The broker is deliberately outside that transaction; the outbox makes the intent to publish durable before the relay attempts delivery.

## 1. The dual-write failure

Suppose a payment API marks a payment as `AUTHORIZED` in PostgreSQL and publishes `PaymentAuthorized` to a message broker so an order service can continue its workflow.

A naïve implementation does this:

```java
@Transactional
public void authorize(UUID paymentId) {
    paymentRepository.markAuthorized(paymentId);
    broker.publish(new PaymentAuthorized(paymentId));
}
```

The annotation controls the database transaction. It does not enlist an ordinary HTTP or broker call in the same atomic commit.

There are two dangerous orderings:

| Ordering | Failure window | Result |
|---|---|---|
| Database, then broker | DB commits; broker publish fails | Payment is authorized, downstream never hears about it |
| Broker, then database | Broker accepts; DB rolls back | Downstream acts on a change that never committed |

Reversing the calls only swaps which inconsistency is possible. Retrying the whole method can create duplicates, and a process crash can occur between any two instructions.

## 2. The outbox pattern

The service writes the business change and a durable event record in one database transaction:

```mermaid
sequenceDiagram
    participant API as Payment API
    participant DB as PostgreSQL
    participant R as Outbox relay
    participant MQ as Broker
    API->>DB: BEGIN
    API->>DB: UPDATE payment SET status='AUTHORIZED'
    API->>DB: INSERT outbox_event(...)
    API->>DB: COMMIT
    Note over DB: Business state and event intent commit together
    R->>DB: Read eligible outbox rows
    DB-->>R: Event payload + event ID
    R->>MQ: Publish event
    MQ-->>R: Broker acknowledgement
    R->>DB: Mark event published
```

If the transaction rolls back, neither write exists. If it commits, the event intent is durable even if the broker is down. The relay can retry later.

**Important:** The outbox does not make the database and broker one transaction. It removes the unsafe dual write from the request path and makes publication recoverable.

## 3. A practical schema

A compact PostgreSQL schema:

```sql
CREATE TABLE outbox_event (
    event_id       UUID PRIMARY KEY,
    aggregate_type TEXT NOT NULL,
    aggregate_id   UUID NOT NULL,
    aggregate_seq  BIGINT NOT NULL,
    event_type     TEXT NOT NULL,
    payload        JSONB NOT NULL,
    occurred_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at   TIMESTAMPTZ,
    attempts       INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_by      TEXT,
    locked_until   TIMESTAMPTZ,
    last_error     TEXT,
    UNIQUE (aggregate_type, aggregate_id, aggregate_seq)
);

CREATE INDEX outbox_ready_idx
    ON outbox_event (next_attempt_at, occurred_at)
    WHERE published_at IS NULL;
```

Why these fields?

- `event_id`: globally unique identity used for consumer deduplication and tracing.
- `aggregate_id` and `aggregate_seq`: identify the entity and its event order.
- `event_type` and `payload`: describe what happened, not merely the latest entity snapshot.
- `published_at`: records successful broker acknowledgement.
- `attempts`, `next_attempt_at`, `last_error`: support bounded retry scheduling and operations.
- `locked_by`, `locked_until`: support relay workers claiming rows with expiring leases.

The unique aggregate sequence constraint is one way to prevent two events from claiming the same version. The sequence must be assigned consistently with the aggregate update, not generated by an unrelated process.

### Write both records in one transaction

```java
@Service
@RequiredArgsConstructor
public class PaymentApplicationService {
    private final PaymentRepository payments;
    private final OutboxRepository outbox;
    private final ObjectMapper objectMapper;

    @Transactional
    public void markAuthorized(UUID paymentId, String providerRef) {
        Payment payment = payments.findByIdForUpdate(paymentId)
            .orElseThrow(PaymentNotFoundException::new);

        if (payment.isAuthorized()) {
            return;
        }

        payment.markAuthorized(providerRef);
        payments.save(payment);

        PaymentAuthorized event = new PaymentAuthorized(
            UUID.randomUUID(),
            payment.getId(),
            payment.getVersion(),
            providerRef
        );

        outbox.save(OutboxEvent.from(
            event.eventId(),
            "Payment",
            payment.getId(),
            payment.getVersion(),
            "PaymentAuthorized",
            objectMapper.valueToTree(event)
        ));
    }
}
```

Both repository operations must use the same transaction manager and the same database transaction. Do not call the broker from this method. A failure inserting the outbox row must roll back the payment update too.

This sketch assumes the domain method and repository versioning prevent invalid transitions. The idempotent command handling from Day 01 is still relevant: the outbox guarantees durable publication intent, not that a repeated business command is valid.

## 4. Building a relay

A polling relay periodically claims eligible rows, publishes them, then marks them published after broker acknowledgement.

A PostgreSQL worker can claim a small batch without blocking other workers:

```sql
WITH candidates AS (
    SELECT event_id
    FROM outbox_event
    WHERE published_at IS NULL
      AND next_attempt_at <= now()
      AND (locked_until IS NULL OR locked_until < now())
    ORDER BY occurred_at, event_id
    FOR UPDATE SKIP LOCKED
    LIMIT 100
)
UPDATE outbox_event e
SET locked_by = :worker_id,
    locked_until = now() + interval '30 seconds',
    attempts = attempts + 1
FROM candidates c
WHERE e.event_id = c.event_id
RETURNING e.*;
```

The claim transaction should be short: claim rows and commit, then perform network I/O outside the database transaction. Do not hold row locks while waiting for a broker.

For each claimed event:

1. Publish with `event_id`, aggregate identity and sequence in message metadata.
2. Wait for the broker's configured acknowledgement.
3. Mark the row published only after acknowledgement.
4. On failure, clear or allow the lease to expire and set a backoff time.
5. If the worker dies, another worker can reclaim the row after `locked_until`.

The lease is not proof that the first worker stopped. A slow worker may still publish after its lease expires. This is one reason duplicates are unavoidable in the general case.

## 5. The unavoidable duplicate window

Consider this sequence:

```mermaid
sequenceDiagram
    participant R as Relay
    participant B as Broker
    participant D as Outbox DB
    R->>B: Publish event E-42
    B-->>R: Acknowledged
    Note over R,D: Relay crashes before recording published_at
    R->>D: (No update happened)
    Note over D: E-42 still looks pending
    R->>B: Retry publish E-42
    B-->>R: Acknowledged
```

The broker may receive the same event twice. Marking the row published before sending would instead create a message-loss window. The safer ordering is publish, receive acknowledgement, then mark published—and accept that a crash between the last two steps can duplicate delivery.

This is typically described as **at-least-once publication**. The practical goal is one business effect, not a promise that a message physically appears exactly once.

### Consumer-side idempotency

The consumer needs a durable inbox/deduplication table:

```sql
CREATE TABLE processed_message (
    consumer_name TEXT NOT NULL,
    event_id UUID NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (consumer_name, event_id)
);
```

Within one local transaction, insert the event ID and apply the consumer's business update. If the ID already exists, skip the repeated effect.

```java
@Transactional
public void onPaymentAuthorized(PaymentAuthorized event) {
    boolean firstDelivery = inbox.insertIfAbsent(
        "order-service", event.eventId());

    if (!firstDelivery) {
        return;
    }

    orders.markPaymentAuthorized(event.paymentId());
}
```

The inbox insert and business update must commit together. If the business update fails, the inbox insert rolls back, allowing safe redelivery. If the consumer calls another external service, it has its own dual-write problem and may need another outbox.

## 6. Ordering and event semantics

A broker partition key such as `aggregate_id` can preserve order within a partition, but it cannot repair events published out of order by competing relay workers.

If order matters:

- Assign a monotonically increasing aggregate sequence in the same transaction as the state change.
- Ensure the relay does not publish sequence 12 before sequence 11 for that aggregate.
- Partition messages by aggregate ID where the broker supports ordered partitions.
- Have consumers detect sequence gaps or stale events and decide whether to buffer, retry, or reload authoritative state.

Do not assume global ordering across all payments. It is expensive and usually unnecessary. Prefer ordering only within the aggregate whose transitions require it.

Choose event semantics carefully:

- **Domain event:** `PaymentAuthorized` says a business fact occurred.
- **Command:** `CapturePayment` asks another component to do work.
- **Snapshot/event-carried state:** carries enough data for consumers to act without an immediate lookup.

Events should be immutable facts with explicit schema versions. Avoid publishing sensitive payment data or an entire database row by default.

## 7. Polling versus CDC

| Dimension | Polling relay | CDC / transaction-log relay |
|---|---|---|
| Mechanism | Query unpublished rows | Read committed changes from DB log |
| Complexity | Easier to build and operate initially | More infrastructure and connector expertise |
| Latency | Poll interval and batch dependent | Often near real time |
| DB load | Repeated index scans and status updates | Log and connector overhead |
| Cleanup | Published rows can be archived/deleted | Retention and connector offsets matter |
| Ordering | Must be explicitly coordinated | Log order helps, but partitioning still matters |

Polling is a good first implementation for moderate throughput and simple operations. CDC can be attractive at higher throughput or where the organisation already operates a reliable Kafka Connect/Debezium platform. CDC does not remove consumer idempotency, schema evolution, or operational failure handling.

## 8. Failure modes and recovery

| Failure | Expected behaviour |
|---|---|
| Broker unavailable | Keep event pending; retry with backoff |
| Relay crashes before publish | Lease expires; another worker claims event |
| Relay crashes after broker ack | Event may be published again |
| DB unavailable after broker ack | Do not assume completion; retry may duplicate |
| Poison event / invalid schema | Bounded retries, quarantine/dead-letter workflow, alert |
| Consumer crashes before DB commit | Message redelivered; inbox transaction rolls back |
| Consumer commits but ack is lost | Redelivery is deduplicated |
| Event arrives out of order | Detect aggregate sequence gap; do not apply invalid transition blindly |

A dead-letter or quarantine state must not silently discard a business-critical event. Define an operator workflow: inspect payload and error, correct the root cause, then replay with the original event ID or a documented repair process. Replaying with a new ID can defeat consumer deduplication.

## 9. Production concerns

### Reliability and scalability

- Use bounded batches and multiple relay workers with `SKIP LOCKED` or an equivalent claim mechanism.
- Set lease duration above normal publish latency, but renew leases for legitimately long work.
- Apply exponential backoff with jitter and a maximum delay; avoid hot-looping on a failing broker.
- Keep the outbox table indexed for the pending-event query.
- Archive or partition old published rows; avoid unbounded table growth and expensive vacuum pressure.
- Monitor oldest pending event age, backlog count, publish latency, retry rate, lease expiry and dead-letter count.
- Alert on sustained backlog growth, not only individual publish failures.

### Security and privacy

- Publish only the fields consumers need. Never include PAN, CVV, secrets, access tokens or unnecessary personal data in event payloads.
- Use TLS and broker authentication/authorization; grant producers write access only to required topics.
- Validate event schema and size at consumer boundaries.
- Protect replay and administrative endpoints with strong authorization and audit logs.
- Treat payloads as untrusted input even when produced by an internal service.

### Observability

Every event should carry an `event_id`, `correlation_id`, aggregate ID, sequence, event type and schema version. Propagate trace context from the API through relay and consumer. Log identifiers and state transitions, not full sensitive payloads.

Useful metrics:

- `outbox_pending_count`
- `outbox_oldest_pending_seconds`
- `outbox_publish_attempts_total`
- `outbox_publish_failures_total`
- `outbox_lease_expirations_total`
- `consumer_duplicate_events_total`
- `consumer_processing_lag_seconds`

A low pending count can still hide one stuck old event; oldest-event age is a particularly useful signal.

## 10. Common mistakes

1. **Publishing inside the business transaction and assuming `@Transactional` covers it.** It does not cover an ordinary broker call.
2. **Marking published before broker acknowledgement.** A crash can lose the event permanently.
3. **Assuming broker acknowledgement means the consumer completed work.** It usually means only that the broker accepted the message.
4. **Skipping consumer deduplication.** Relay retries can repeat side effects.
5. **Holding DB locks during network I/O.** This increases contention and can exhaust connections.
6. **Deleting events immediately after publish.** Keep enough history for diagnosis, replay and audit requirements.
7. **Assuming ordering is automatic.** Multiple workers and partitions can reorder events.
8. **Treating a dead-letter queue as a fix.** It is a containment mechanism that needs ownership and replay procedures.

## 11. Interview questions

**Q1. What problem does the transactional outbox solve?**

It atomically persists a business state change and the intent to publish an event using one local database transaction. It avoids the failure window where one succeeds and the other does not. A relay performs the external publish later.

**Q2. Does the outbox guarantee exactly-once delivery?**

No. If the broker accepts an event and the relay crashes before marking it published, the relay must retry and may publish a duplicate. Use stable event IDs and idempotent consumers to make repeated delivery have one business effect.

**Q3. Why not keep a database transaction open while publishing to Kafka?**

It couples DB lock and connection lifetime to broker latency, still does not create a true atomic commit unless using a carefully configured distributed transaction protocol, and creates difficult operational failure modes. The outbox keeps the local transaction short and makes the event durable.

**Q4. When would you choose CDC over polling?**

Choose CDC when throughput/latency requirements justify the added connector and log-management complexity, or when the platform already operates CDC infrastructure. Polling is often simpler for a first implementation and moderate event volume.

**Q5. How do you preserve ordering for one payment?**

Assign a sequence/version on the payment aggregate in the same DB transaction, publish with the aggregate ID as partition key, and ensure the relay does not release later sequence numbers before earlier ones. Consumers should detect gaps and stale events. Do not impose global ordering unless the business actually needs it.

## 12. Hands-on exercise

Design the outbox for a payment service that emits `PaymentAuthorized`, `PaymentCaptured` and `PaymentFailed`.

1. Write the SQL schema and indexes. Include an aggregate sequence and a lease.
2. Show the Spring transaction that updates payment state and inserts an outbox row.
3. Explain what happens if the relay crashes immediately after broker acknowledgement.
4. Design the consumer inbox transaction and explain why its insert must commit with the consumer's business update.
5. Decide how to handle a poison event and how an operator can safely replay it.
6. Name three metrics and two alerts that would reveal a stuck relay.

**Stretch:** Compare a `FOR UPDATE SKIP LOCKED` polling relay with a CDC-based relay. State the throughput, latency, operational and ordering assumptions behind your choice.

## Recap

- A database transaction cannot automatically atomically publish to a separate broker.
- The outbox stores business state and event intent in one local transaction.
- A relay publishes committed rows and marks them only after broker acknowledgement.
- Crashes can create duplicate delivery; stable event IDs and transactional consumer inboxes prevent duplicate business effects.
- Ordering, retries, poison events, retention, security and observability are part of the design—not optional afterthoughts.

*Connection to the next lessons: outbox publication is one building block in an event-driven system. Next we can examine consumer design, message ordering, retries, and dead-letter handling in more depth.*
