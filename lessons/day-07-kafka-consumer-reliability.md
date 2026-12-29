# Kafka consumer reliability: duplicates, ordering and replay

> **Interview objective:** Design a consumer that remains correct when messages are duplicated, delayed, reordered, retried or replayed.

## 1. Start with the delivery contract

Assume a consumer can receive the same event more than once. A producer may retry after an acknowledgement is lost, or a consumer may commit its database work and crash before committing its Kafka offset.

```mermaid
sequenceDiagram
 participant K as Kafka
 participant C as Consumer
 participant D as Database
 K->>C: Event E
 C->>D: Apply business effect + record E
 D-->>C: Commit
 Note over C: Process crashes before offset commit
 K->>C: Redeliver E
 C->>D: Check event ID
 D-->>C: Already processed
 C->>K: Commit offset
```

## 2. Make the business effect idempotent

Give every event a stable ID. Persist a processed-event record with a uniqueness constraint and apply the business update in the same database transaction where possible.

A common structure:

```sql
create table processed_event (
  consumer_name text not null,
  event_id text not null,
  processed_at timestamptz not null default now(),
  primary key (consumer_name, event_id)
);
```

If inserting the event identity conflicts, the consumer has already applied that event. Do not store the deduplication marker in a separate transaction from the business effect.

## 3. Offset commit timing

For manual acknowledgement, acknowledge only after the durable business effect succeeds. If the consumer commits its offset before the database transaction commits, a crash can lose the event's effect. If it commits after the database commit, a crash can cause redelivery—which idempotency handles.

Understand the difference between consumer position and committed offset, and how rebalances affect in-flight work.

## 4. Ordering and partition keys

Kafka ordering is guaranteed within a partition, not globally across a topic. Events that must be ordered for one aggregate should use a consistent key, such as account ID or payment ID, so they route to the same partition.

Ordering can still be affected by concurrent processing within one partition or by application-level asynchronous work. Preserve sequence numbers and reject or buffer stale/out-of-order events when the domain requires it.

## 5. Retries and poison messages

Distinguish transient failures from permanent data or contract failures.

- Retry transient failures with bounded backoff.
- Avoid blocking a partition indefinitely on one poison event.
- Use a dead-letter topic with original topic, partition, offset, event ID and failure metadata.
- Define an authorised replay process; do not blindly replay malformed or non-idempotent events.

A retry topic can change ordering. Explain whether the business operation tolerates that trade-off.

## 6. Rebalances and slow processing

A consumer that takes too long to process records can exceed poll or session constraints and trigger a rebalance. Keep polling behaviour healthy, bound in-flight work and coordinate shutdown so completed database work is not acknowledged incorrectly.

Monitor consumer lag, processing latency, rebalance frequency, retry volume, dead-letter volume and oldest unprocessed message age.

## 7. Interview questions

**Why can Kafka deliver a record twice even if the consumer uses manual acknowledgement?**  
The database transaction may commit, then the process can crash before the offset is committed. Kafka redelivers the record after restart or reassignment.

**Does an idempotent producer make the consumer idempotent?**  
No. Producer idempotence protects producer retry behaviour within its scope. Consumers still need idempotent business effects because duplicates can enter through replay, multiple paths or processing failures.

**How do you preserve per-account ordering?**  
Use account ID as the partition key and avoid parallel processing that reorders effects for the same key. Validate sequence numbers if the domain requires stronger ordering checks.

## 8. Hands-on exercise

Design a payment-event consumer that updates payment state and creates a ledger posting.

- Choose an event ID and partition key.
- Define the processed-event table and transaction boundary.
- Choose offset acknowledgement timing.
- Explain how retries, DLQ and replay work.
- Describe how you prevent out-of-order events from regressing payment state.
- Define the metrics and alerts you would operate.

## Recap

- Design for at-least-once delivery and duplicate handling.
- Commit the business effect and deduplication marker atomically.
- Acknowledge offsets only after durable processing.
- Kafka ordering is per partition.
- Retries and DLQs need replay controls and observability.
