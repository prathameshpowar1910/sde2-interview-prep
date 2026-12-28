# Payment idempotency: preventing duplicate operations under retries

*A client submits a payment, the server processes it, but the response gets lost. The client cannot tell whether the payment happened. Why can a retry create a duplicate—and how should a production system prevent it?*

> **Core idea:** A timeout is an unknown outcome, not proof that the operation failed. The system needs a stable operation identity and durable state so retries return the original outcome rather than performing the business action again.

## Visual map

The request passes through four boundaries: client intent, the payment API, durable idempotency state, and asynchronous provider dispatch. If a response disappears, the retry must resolve the original operation rather than create a new one.

```mermaid
flowchart LR
    A["Client request<br/>Idempotency key K-123"] --> B["Payment API<br/>Authenticate + validate"]
    B --> C["Idempotency store<br/>Unique key + request hash"]
    C --> D["Payment intent<br/>Durable state"]
    D --> E["Outbox worker<br/>Stable provider key"]
    E --> F["Payment provider"]
    F --> G["Persist outcome<br/>Webhook + reconciliation"]
```

## 1. The failure scenario

Imagine a mobile app sends a request to transfer ₹2,000. The payment service validates it and sends the request to a payment provider. The provider accepts it, but the response is lost before the app receives confirmation. The app retries.

Without duplicate protection, the second request can create a second transfer. This is not necessarily a double-click bug: it is a normal distributed-systems failure caused by uncertain delivery and response loss.

```text
Client             Payment API          Provider
  | POST payment       |                    |
  |------------------>|                    |
  |                   | create payment     |
  |                   |------------------->|
  |                   |     accepted       |
  |                   |< - - - - - - - - -|
  |     response lost |                    |
  X                   |                    |
  | retry same intent |                    |
  |------------------>|                    |
  |                   | return prior result|
  |<------------------|                    |
```

The key insight: retry the same intent with the same identity; do not create a fresh operation just because the response disappeared.

## 2. Idempotency in plain language

An operation is idempotent when repeating the same logical request has the same effect as performing it once. HTTP method semantics are not enough for payment creation; the application must explicitly identify the logical operation.

The client generates a high-entropy idempotency key for one user intent, for example pay_01J...X9. Every retry of that same intent reuses the key. A genuinely new payment gets a new key.

## Visual 2 · The uncertain-outcome timeline

This sequence shows why a client timeout does not mean the provider failed. The retry reuses the same key and resolves the original operation.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Payment API
    participant P as Provider
    C->>A: POST payment (key K-123)
    A->>P: Create payment
    P-->>A: Accepted
    Note over A,C: Response is lost
    C->>A: Retry same intent (key K-123)
    A-->>C: Return existing payment result
```

## Visual 3 · A safe request path

The idempotency store serializes competing requests for one logical operation. The outbox makes dispatch intent durable before a worker contacts the provider.

```mermaid
flowchart LR
    A["API request<br/>Authenticate + validate"] --> B["Idempotency store<br/>Unique key + fingerprint"]
    B --> C["Payment intent<br/>Durable operation state"]
    C --> D["Outbox worker<br/>Stable provider key"]
```

## 3. A practical request contract

```http
POST /v1/payments
Idempotency-Key: 7f2a...d91c
Content-Type: application/json

{
  "sourceAccountId": "acct_123",
  "destinationAccountId": "acct_789",
  "amount": 2000,
  "currency": "INR"
}
```

Store a record scoped to the correct caller or merchant and operation. A useful uniqueness boundary is often (tenant_id, operation_type, idempotency_key). Also store a canonical request fingerprint so a key cannot accidentally be reused for a different amount or destination.

## 4. Persistence and concurrency

A simplified table might contain:

```sql
CREATE TABLE idempotency_record (
    tenant_id       text        NOT NULL,
    operation_type  text        NOT NULL,
    idempotency_key text        NOT NULL,
    request_hash    text        NOT NULL,
    status          text        NOT NULL,
    resource_id     uuid,
    response_code   integer,
    response_body   jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    expires_at      timestamptz,
    PRIMARY KEY (tenant_id, operation_type, idempotency_key)
);
```

The database unique constraint is essential. An application-level “check then insert” is unsafe under concurrency: two requests can both observe no record and both proceed. Let the database arbitrate the race with a unique constraint or an atomic insert/upsert pattern.

Typical request flow:

1. Authenticate and validate the request.
2. Calculate a stable hash of the relevant business fields.
3. Atomically claim the idempotency key by inserting an IN_PROGRESS record.
4. If the key already exists, compare the request hash. Reject mismatched payloads.
5. If completed, return the stored result. If in progress, return a defined in-progress response or safely wait/poll.
6. Perform the business operation and persist its outcome.

```mermaid
flowchart TD
    A["Receive request"] --> B["Authenticate + validate"]
    B --> C["Atomic insert with unique key"]
    C --> D{"Was this key claimed?"}
    D -->|Yes| E["Create payment intent"]
    D -->|No| F{"Request hash matches?"}
    F -->|No| G["409 Conflict"]
    F -->|Yes| H{"Existing state?"}
    H -->|Completed| I["Return stored result"]
    H -->|In progress| J["Return status / poll"]
    E --> K["Persist intent + outbox event"]
    K --> L["Return accepted response"]
```

The idempotency record protects the API boundary; the outbox and downstream deduplication protect the asynchronous boundary.

## 5. The hard part: external providers and crash windows

Your database transaction cannot atomically commit with an external provider's system. Consider the provider accepting a payment and your service crashing before recording success. A retry must not blindly submit a new provider operation.

- Persist a payment intent and stable provider idempotency key before dispatch.
- Reuse that provider key on every retry of the same logical provider operation, if the provider supports it.
- Track states such as CREATED, SUBMITTED, UNKNOWN, SUCCEEDED and FAILED.
- Use provider status lookup and signed webhooks to resolve uncertain outcomes.
- Reconcile unresolved records against provider reports; do not infer failure merely from a timeout.

```mermaid
flowchart LR
    A["Provider call sent"] --> B{"Did we receive a definitive result?"}
    B -->|Yes| C["Persist provider result"]
    B -->|No / timeout| D["Mark outcome UNKNOWN"]
    D --> E["Query provider using stable reference"]
    D --> F["Accept verified webhook"]
    E --> G["Reconcile state"]
    F --> G
    G --> C
```

> **Important distinction:** Idempotency prevents duplicate execution for a known operation key. It does not by itself guarantee exactly-once delivery across services. Durable messaging, deduplication, state transitions and reconciliation are still needed.

## 6. Spring Boot implementation sketch

```java
@Transactional
public PaymentResult startPayment(
        String tenantId, String key, CreatePayment request) {

    String requestHash = fingerprint(request);

    IdempotencyRecord record =
        repository.insertIfAbsent(tenantId, key, requestHash);

    if (!record.isNewRequest()) {
        if (!record.getRequestHash().equals(requestHash)) {
            throw new IdempotencyConflictException();
        }
        return resolveExisting(record);
    }

    Payment payment = paymentService.createIntent(request);
    record.attachResource(payment.getId());
    repository.save(record);

    return PaymentResult.accepted(payment.getId());
}
```

This is an architectural sketch, not a complete safe implementation. The insert-if-absent operation must be backed by a database uniqueness constraint, and provider I/O should not be hidden inside a long-running database transaction. A transactional outbox can atomically persist the payment intent and a dispatch event; a worker then calls the provider with the stable provider key.

## 7. Edge cases interviewers expect

- **Same key, same payload:** return the original result or current operation status.
- **Same key, different payload:** reject with a conflict; never reinterpret the key.
- **Two concurrent first requests:** only one wins the unique-key claim.
- **Worker crashes after provider acceptance:** retry with the same provider key or query provider status.
- **Webhook arrives before synchronous response:** state transitions must be safe and monotonic; duplicate webhook delivery must be deduplicated.
- **Key expires:** retention must exceed realistic client retry and reconciliation windows; financial records may require longer-lived business-level deduplication.

## 8. Interview questions

**Q1. Why isn't a client-side button disable enough?**

It reduces accidental duplicate clicks but cannot handle network retries, app restarts, multiple devices, load balancer retries or response loss. The server must enforce the invariant durably.

**Q2. Why use a unique constraint instead of checking first?**

A check-then-act sequence races under concurrency. The unique index makes the claim atomic at the database boundary.

**Q3. Can we promise exactly-once payment processing?**

Avoid claiming end-to-end exactly-once execution across independent systems. Design for at-least-once delivery with idempotent handlers, durable state, provider deduplication and reconciliation.

**Q4. What if the same key is sent with a different amount?**

Compare a canonical request fingerprint and reject the mismatch. A key represents one immutable intent.

## 9. Hands-on exercise

Design an idempotent POST /payments endpoint for a Spring Boot service backed by PostgreSQL. Work through these decisions:

1. Define the unique key scope and the request fields included in the fingerprint.
2. Define the response for a completed duplicate, an in-progress duplicate and a mismatched payload.
3. Explain how a worker recovers if the provider accepted the payment but the service crashed.
4. Explain how webhooks and reconciliation resolve an UNKNOWN payment state.

## 10. Recap

- A timeout means the outcome may be unknown.
- One idempotency key identifies one immutable business intent.
- Enforce uniqueness in durable storage; do not rely on in-memory checks.
- Use stable downstream keys, outbox-driven dispatch, webhook deduplication and reconciliation.

*Next connection: we will build on this by examining the transactional outbox pattern and reliable event delivery.*
