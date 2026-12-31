# SQL transaction isolation: MVCC, anomalies and safe concurrency

*Understand what a database transaction can see, which anomalies remain possible, and how to protect business invariants without reaching for the strongest isolation level everywhere.*

> **Core idea:** Transaction isolation defines the visibility and concurrency guarantees of database transactions. Choose the weakest level that safely protects the invariant, then use constraints, conditional writes, locks or serializable retries where needed.

## Learning objectives

By the end of this lesson, you should be able to:

- Explain MVCC snapshots and the practical differences between READ COMMITTED, REPEATABLE READ and SERIALIZABLE in PostgreSQL.
- Recognise dirty reads, non-repeatable reads, phantom reads, lost updates and write skew.
- Select a concurrency-control technique based on the business invariant.
- Implement safe conditional SQL updates and explain optimistic and pessimistic locking.
- Handle serialization failures, deadlocks, retries and production observability.

## Visual map

A transaction reads from a database snapshot and attempts to commit its writes. The isolation level determines which concurrent changes it can observe and which conflicting schedules the database rejects.

```mermaid
flowchart TD
    A[Business invariant] --> B{Can one SQL constraint or atomic update enforce it?}
    B -->|Yes| C[Constraint or conditional UPDATE]
    B -->|No| D{Can rows be locked explicitly?}
    D -->|Yes| E[Row locks / optimistic version]
    D -->|No| F[Serializable transaction]
    C --> G[Retry known transient conflicts]
    E --> G
    F --> G
    G --> H[Measure contention and correctness]
```

This is the decision order: start with a narrow database-enforced invariant, then use broader isolation only when the rule spans reads and writes that cannot be protected more simply.

## 1. Production scenario: concurrent spending limit

A wallet has a daily spending limit of ₹10,000. The current committed spend is ₹7,000. Two requests arrive at almost the same time, each attempting to spend ₹2,000.

Both requests read ₹7,000. Each calculates ₹9,000, which is below the limit. Both then insert a transaction and update the total. If the application logic is not protected by an atomic database operation, the final total can exceed the intended limit or the projection can lose an update.

The invariant is:

`daily_spend + requested_amount <= daily_limit`

The key question is not “which isolation level is best?” It is “how do we make this invariant true for every committed execution?”

## 2. MVCC and snapshots

PostgreSQL uses multiversion concurrency control (MVCC). Updates create new row versions rather than requiring every reader to wait for writers. A query sees a snapshot of committed data according to its transaction isolation level.

A simplified mental model:

```mermaid
sequenceDiagram
    participant T1 as Transaction A
    participant DB as Database versions
    participant T2 as Transaction B
    T1->>DB: Read row version v1
    T2->>DB: Update row to v2
    T2->>DB: COMMIT
    T1->>DB: Read again
    Note over T1,DB: Visibility depends on isolation level
    DB-->>T1: v2 at READ COMMITTED; original snapshot at REPEATABLE READ
```

The diagram shows why two SELECT statements inside one transaction can observe different committed versions under READ COMMITTED, while PostgreSQL REPEATABLE READ keeps a stable transaction snapshot.

MVCC improves reader/writer concurrency, but it does not mean every concurrent business operation is automatically safe. Anomalies can still arise from how a transaction combines multiple reads and writes.

## 3. Isolation levels in PostgreSQL

PostgreSQL's default is READ COMMITTED. Each statement sees rows committed before that statement began. Two statements in one transaction can therefore see different snapshots.

| Level | Snapshot behaviour | Important guarantee / limitation |
|---|---|---|
| READ COMMITTED | New snapshot per statement | No dirty reads; non-repeatable reads and serialization anomalies can occur |
| REPEATABLE READ | Stable snapshot from first statement | PostgreSQL prevents phantom reads at this level, but serialization anomalies such as write skew can still occur |
| SERIALIZABLE | Stable snapshot plus conflict monitoring | Committed transactions behave as if run serially; a transaction may abort and require a full retry |

Do not assume every database implements these levels identically. The table describes PostgreSQL behaviour.

### Common anomalies

- **Dirty read:** reading another transaction's uncommitted write. PostgreSQL does not permit this.
- **Non-repeatable read:** reading the same row twice and seeing a different committed value.
- **Phantom read:** repeating a predicate query and seeing a different set of matching rows.
- **Lost update:** one update overwrites another update's effect because application code read and later wrote a stale value.
- **Write skew:** two transactions read a shared condition, update different rows, and jointly violate an invariant.

Write skew is especially important because both transactions may update different rows. A row-level lock on just one of those rows may not protect a rule defined across the whole set.

## 4. Write skew example

Imagine a support rota must always have at least one engineer on call. Two engineers are currently on call. Each transaction checks that two are active, then independently marks a different engineer off call.

```mermaid
sequenceDiagram
    participant A as Transaction A
    participant DB as Database
    participant B as Transaction B
    A->>DB: Count on-call engineers = 2
    B->>DB: Count on-call engineers = 2
    A->>DB: Set engineer A off-call
    B->>DB: Set engineer B off-call
    A->>DB: COMMIT
    B->>DB: COMMIT
    Note over DB: Zero engineers remain on-call
```

Under snapshot-style REPEATABLE READ, both transactions can read the same initial snapshot and update different rows. Neither necessarily conflicts at the row level. The final state violates the cross-row invariant.

SERIALIZABLE detects dangerous read/write dependency patterns and aborts a transaction when needed to preserve serializable behaviour. The application must retry the entire transaction from the beginning.

## 5. Prefer narrow, database-enforced invariants

For the spending-limit example, if the current total is stored in one row, an atomic conditional update is often simpler than reading, calculating and writing in application code:

```sql
UPDATE wallet_daily_limit
SET spent_amount = spent_amount + :amount,
    updated_at = now()
WHERE wallet_id = :wallet_id
  AND spend_date = :spend_date
  AND spent_amount + :amount <= daily_limit
RETURNING spent_amount;
```

If one row is returned, the reservation succeeded. If no row is returned, the limit was missing or the condition was not met; distinguish those outcomes if the API needs different responses.

A database CHECK constraint can also protect row-local rules:

```sql
ALTER TABLE wallet_daily_limit
ADD CONSTRAINT non_negative_spend
CHECK (spent_amount >= 0 AND daily_limit >= 0);
```

A CHECK constraint cannot generally enforce an aggregate rule across arbitrary rows. For cross-row rules, consider a single guard row, explicit locking, a carefully designed unique/exclusion constraint, or SERIALIZABLE transactions.

### Conditional writes versus read-then-write

Unsafe pattern:

```sql
SELECT spent_amount, daily_limit
FROM wallet_daily_limit
WHERE wallet_id = :wallet_id AND spend_date = :spend_date;

-- Application checks the limit, then later writes a new total.
UPDATE wallet_daily_limit
SET spent_amount = :calculated_total
WHERE wallet_id = :wallet_id AND spend_date = :spend_date;
```

The check and write are separated, leaving a race. The conditional UPDATE evaluates the condition and changes the row as one database statement.

## 6. Pessimistic and optimistic locking

### Pessimistic locking

Use `SELECT ... FOR UPDATE` when a transaction must inspect a row and then make a dependent decision while preventing concurrent writers from changing that row.

```sql
BEGIN;
SELECT spent_amount, daily_limit
FROM wallet_daily_limit
WHERE wallet_id = :wallet_id AND spend_date = :spend_date
FOR UPDATE;

-- Validate and update while holding the row lock.
UPDATE wallet_daily_limit
SET spent_amount = spent_amount + :amount
WHERE wallet_id = :wallet_id AND spend_date = :spend_date;
COMMIT;
```

Keep the transaction short. Never make a slow HTTP call while holding the lock. Lock rows in a consistent order when an operation needs multiple rows to reduce deadlock risk.

### Optimistic locking

Optimistic locking allows concurrent readers and detects a conflicting update through a version column:

```sql
UPDATE wallet
SET balance = :new_balance,
    version = version + 1
WHERE wallet_id = :wallet_id
  AND version = :expected_version;
```

Zero updated rows means the version changed since it was read. Reload and recompute the operation, subject to the command's idempotency and business rules.

In Spring Data JPA, an entity can use `@Version`:

```java
@Entity
public class Wallet {
    @Id
    private UUID id;

    @Version
    private long version;

    private BigDecimal balance;
}
```

A version conflict normally surfaces as an optimistic-locking exception. Retry the business operation in a fresh transaction only when it is safe to recompute. Do not blindly retry external side effects.

## 7. SERIALIZABLE and safe retries in Spring

A PostgreSQL SERIALIZABLE transaction may fail at commit with a serialization failure. The correct response is to retry the **whole transaction**, not just the final SQL statement, because the transaction's earlier reads came from a snapshot that is no longer valid for the intended serial execution.

A simplified service boundary:

```java
@Service
@RequiredArgsConstructor
public class LimitService {
    private final TransactionTemplate transactionTemplate;
    private final LimitRepository repository;

    public SpendResult spend(UUID walletId, BigDecimal amount) {
        for (int attempt = 1; attempt <= 3; attempt++) {
            try {
                return transactionTemplate.execute(status -> {
                    // Configure SERIALIZABLE on the transaction template.
                    return repository.applySpend(walletId, amount);
                });
            } catch (CannotSerializeTransactionException ex) {
                if (attempt == 3) {
                    throw ex;
                }
                backoffWithJitter(attempt);
            }
        }
        throw new IllegalStateException("unreachable");
    }
}
```

This is illustrative: configure the transaction template's isolation level as SERIALIZABLE, and translate the driver's serialization SQLSTATE (PostgreSQL `40001`) into the retryable exception at the persistence boundary. The retry loop must be outside the transaction boundary so every attempt starts a new transaction. Use bounded retries and jitter.

Do not retry every database exception. A constraint violation, invalid input or business rejection is not a transient serialization conflict. Deadlocks may be retryable too, but classify them separately and keep retry budgets bounded.

## 8. Choosing a technique

| Technique | Best fit | Cost / risk |
|---|---|---|
| CHECK / UNIQUE constraint | Row-local or uniqueness invariant | Limited to what the constraint can express |
| Conditional UPDATE | Single-row arithmetic or state transition | Requires clear affected-row handling |
| Optimistic version | Conflicts are uncommon; recomputation is safe | Caller must handle version conflicts |
| SELECT FOR UPDATE | A small known set of rows must be serialised | Lock waits, deadlocks and lower concurrency |
| SERIALIZABLE | Cross-row or predicate invariant is difficult to protect narrowly | Aborts, retries and extra database work |

The strongest isolation level is not automatically the best. A narrow atomic update can be faster, easier to reason about and more available under contention.

## 9. Failure modes and edge cases

- **Serialization failure:** abort and retry the entire transaction in a new transaction.
- **Deadlock:** the database aborts one participant. Keep transactions short, acquire locks in a consistent order and retry only classified transient failures.
- **Lock timeout:** return a controlled retryable or unavailable response; do not leave requests waiting indefinitely.
- **Retry storm:** cap attempts, add jitter and enforce an overall request deadline.
- **Duplicate API request:** use the idempotency design from Day 01 so a retried command does not create a second business operation.
- **External side effect inside retry loop:** a transaction retry could send the same provider request more than once. Keep external calls outside the DB transaction and use durable workflow/outbox boundaries where appropriate.
- **Missing guard row:** conditional updates may affect zero rows. Decide whether this means not found, rejected or a concurrent change.
- **Hot row:** one wallet or account can become a serial bottleneck. Measure contention and consider partitioning the invariant only if the business rule permits it.

## 10. Security, scalability and observability

### Security and correctness

- Derive tenant and wallet scope from authenticated server-side identity, not arbitrary client-supplied IDs.
- Use parameterized SQL and database constraints as defence in depth.
- Keep money calculations in exact decimal types with an explicit currency/scale policy; do not use floating-point arithmetic for monetary values.
- Audit accepted and rejected state transitions without logging secrets or sensitive payment data.
- Ensure retry behaviour does not bypass authorisation or idempotency checks.

### Scalability and reliability

- Keep transactions short and avoid remote calls while holding locks.
- Use bounded retries and a request-level deadline.
- Monitor connection-pool saturation and lock wait time.
- Consider a single-row atomic update before moving to SERIALIZABLE.
- Use read replicas only for reads whose freshness contract permits replica lag; do not make a critical decision from stale replica data.

### Observability

Track:
- Transaction latency by isolation level and operation.
- Serialization failures and deadlocks.
- Retry attempts and exhausted retry budgets.
- Lock wait duration and lock timeout count.
- Database connection-pool active, idle and pending counts.
- Business invariant rejection counts.

Log correlation ID, operation type, attempt number and SQLSTATE. Avoid logging raw account or payment data.

## 11. Common mistakes

1. Assuming READ COMMITTED means every statement in a transaction sees the same data.
2. Believing REPEATABLE READ prevents every concurrency anomaly.
3. Using SERIALIZABLE without implementing full-transaction retries.
4. Retrying only the last statement after a serialization failure.
5. Holding row locks across network calls.
6. Treating every optimistic-lock conflict as a server error rather than a possible concurrency outcome.
7. Retrying non-idempotent external side effects.
8. Using a cached or replica value to enforce a critical write invariant.

## 12. Interview questions

**Q1. What is the practical difference between READ COMMITTED and REPEATABLE READ in PostgreSQL?**

READ COMMITTED takes a new snapshot for each statement, so a later SELECT in the same transaction may see a concurrent commit. REPEATABLE READ uses a stable snapshot from the transaction's first relevant statement. PostgreSQL's implementation also prevents phantom reads at REPEATABLE READ, but write skew can still occur.

**Q2. Why can write skew happen even when both transactions use REPEATABLE READ?**

The transactions can read the same snapshot and update different rows. Since their writes do not necessarily conflict on the same row, both may commit even though their combined result violates a cross-row invariant. SERIALIZABLE detects the dangerous dependency pattern and aborts one transaction.

**Q3. When would you use a conditional UPDATE instead of SELECT FOR UPDATE?**

Use a conditional UPDATE when the invariant can be expressed in one atomic predicate and mutation, such as decrementing inventory only when quantity is sufficient. It reduces round trips and avoids a separate read/decision/write race. Use row locking when the decision genuinely requires inspecting several values or rows before changing them.

**Q4. What should an application do after a serialization failure?**

Abort and retry the entire transaction from the beginning in a new transaction, with a bounded retry policy and jitter. Re-evaluate the business decision against a fresh snapshot. Do not repeat external side effects unless they have their own idempotency protection.

**Q5. Does SERIALIZABLE guarantee that an operation will always succeed?**

No. It guarantees that successfully committed transactions are equivalent to some serial order. Under contention, a transaction can be aborted. The application must handle retries, and the system must monitor contention and retry exhaustion.

## 13. Hands-on exercise

Design a wallet daily-limit operation with two concurrent spend requests.

1. State the invariant precisely, including currency and date boundaries.
2. Implement a conditional UPDATE that reserves spend only if the limit remains satisfied.
3. Explain how a unique constraint prevents duplicate daily-limit rows.
4. Construct a write-skew example involving two separate rows.
5. Compare optimistic locking, `FOR UPDATE` and SERIALIZABLE for your design.
6. Define the retry boundary and identify which errors are safe to retry.
7. Propose metrics and alerts for contention and retry exhaustion.

**Stretch:** Write an integration test that launches two concurrent requests whose combined amount exceeds the remaining limit. Demonstrate that no committed execution can exceed the limit.

## Recap

- MVCC provides snapshots, but isolation level determines how those snapshots behave across statements and transactions.
- PostgreSQL READ COMMITTED is the default; REPEATABLE READ gives a stable snapshot but can still allow write skew.
- SERIALIZABLE protects serial execution semantics by aborting conflicting transactions; the application must retry the whole transaction.
- Prefer constraints and atomic conditional updates for narrow invariants.
- Use optimistic or pessimistic locking when the operation needs them, and keep transactions short.
- Retries must be bounded, observable and safe for the business operation.

## Interview checkpoint

Explain MVCC in two minutes, distinguish non-repeatable reads from write skew, and defend the concurrency-control technique you would choose for a wallet spending limit.

## Further reading

- PostgreSQL documentation: [Transaction Isolation](https://www.postgresql.org/docs/18/transaction-iso.html).
- PostgreSQL documentation: [SET TRANSACTION](https://www.postgresql.org/docs/current/sql-set-transaction.html).
- PostgreSQL documentation: [Data Consistency Checks at the Application Level](https://www.postgresql.org/docs/18/applevel-consistency.html).

The PostgreSQL documentation describes the exact isolation semantics used in this lesson. Other database engines may differ, so verify behaviour against the database deployed by the system.
