# Spring transaction boundaries: making business operations atomic

> **Interview objective:** Explain where a transaction should begin and end in a Spring Boot service, and how propagation, rollback rules and remote calls affect correctness.

## 1. Start with the business invariant

A transaction should protect one local business operation whose database changes must succeed or fail together. For example, a transfer might create a transfer record, debit one account, credit another and insert an outbox event.

```mermaid
flowchart LR
 A[Request validation] --> B[Transactional service]
 B --> C[Debit account]
 B --> D[Credit account]
 B --> E[Insert outbox event]
 C --> F{All writes succeed?}
 D --> F
 E --> F
 F -->|Yes| G[Commit]
 F -->|No| H[Rollback]
```

## 2. Put the boundary in the service layer

A controller should handle HTTP concerns and delegate to a service method that represents the business operation. Keep the transaction focused on database work. Avoid putting transaction boundaries around an entire request if it includes slow remote calls or long-running computation.

```java
@Service
@RequiredArgsConstructor
class TransferService {
    private final AccountRepository accounts;
    private final TransferRepository transfers;
    private final OutboxRepository outbox;

    @Transactional
    public TransferResult transfer(TransferCommand command) {
        // Validate and update both accounts.
        // Persist the transfer and outbox event.
        // Return only after the local unit of work is complete.
        return process(command);
    }
}
```

The method body is illustrative; production code must enforce account ownership, currency, sufficient funds, concurrency control and idempotency.

## 3. Understand proxy-based transaction management

Spring's common declarative transaction model applies advice through a proxy. A call entering through the proxy can start or join a transaction. A method calling another method on the same object is self-invocation and typically bypasses that proxy.

Prefer clear service boundaries over self-injection workarounds. Put a separately transactional operation in another bean only when it represents a real independent boundary.

## 4. Propagation

- **REQUIRED:** join the existing transaction or create one. This is the common default.
- **REQUIRES_NEW:** suspend the existing transaction and create a separate one. It can commit even if the outer transaction later rolls back; use deliberately.
- **MANDATORY:** require an existing transaction.
- **SUPPORTS:** join one if present, otherwise run without one.
- **NOT_SUPPORTED:** suspend an existing transaction for the method.
- **NESTED:** use a savepoint when supported by the transaction manager and database.

Do not select propagation based only on the method name. Explain which data must commit together.

## 5. Rollback rules

By default, Spring rolls back for unchecked exceptions and errors; checked exceptions do not trigger rollback by default. Configure rollback rules when the business contract requires them.

Do not swallow an exception inside a transactional method and expect Spring to infer failure. If an exception is caught, decide whether to rethrow it or explicitly mark the transaction rollback-only.

## 6. Never hold a database transaction across an unreliable remote call without a reason

Calling a payment provider while holding database locks increases lock duration and couples database availability to network latency. A better design often uses a short local transaction to persist an operation and an outbox/work item, then performs the remote call asynchronously with idempotency and explicit state transitions.

A saga or workflow coordinates multiple local transactions; it is not one giant ACID transaction.

## 7. Interview scenarios

**Why is a self-invoked @Transactional method not transactional?**  
The internal call does not pass through the Spring proxy that applies transaction advice.

**When is REQUIRES_NEW dangerous?**  
It can commit independently of the outer transaction. A record written in the inner transaction may survive even when the outer business operation rolls back.

**Should a payment provider HTTP request run inside a database transaction?**  
Usually avoid holding locks across the network call. Persist intent and an idempotent workflow step, call the provider outside the local transaction, then persist the result in another short transaction.

## 8. Hands-on exercise

Design a transfer service with a transactional outbox.

- Identify every database write that must commit together.
- Choose the service method that owns the transaction.
- Explain behaviour when validation fails, a checked exception occurs or the outbox insert fails.
- Explain why the provider call should not be inside the database transaction.
- Describe the idempotency key and concurrency control for two simultaneous transfers.

## Recap

- Transactions protect business invariants, not arbitrary blocks of code.
- Put boundaries around short local units of work.
- Understand proxy interception and self-invocation.
- Know propagation and rollback semantics.
- Keep slow remote calls outside database transactions where possible.
