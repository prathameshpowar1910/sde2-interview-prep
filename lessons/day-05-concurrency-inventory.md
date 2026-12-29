# Concurrency control: preventing overselling and lost updates

> **Interview objective:** Explain how concurrent requests can violate business invariants, and choose an appropriate database consistency strategy.

## Visual map

A read-check-write sequence is not automatically atomic. Two requests can both observe the same available quantity before either writes.

```mermaid
sequenceDiagram
  participant A as Request A
  participant B as Request B
  participant DB as Database
  A->>DB: Read available = 1
  B->>DB: Read available = 1
  A->>DB: Reserve 1
  B->>DB: Reserve 1
  Note over DB: Without atomic protection, both may succeed
```

## 1. State the invariant first

For inventory, a common invariant is:

`available_quantity >= 0`

For a wallet or account, it may be:

`posted_balance - reserved_amount >= 0`

For a seat reservation:

`one active reservation per seat and show`

Good SDE-2 answers begin with the invariant and the concurrency boundary, not with a favourite technology.

## 2. The unsafe read-check-write pattern

This application code is unsafe when multiple requests run concurrently:

```text
quantity = SELECT available_quantity
if quantity >= requested:
    UPDATE inventory SET available_quantity = quantity - requested
```

Both transactions can read the same old value and both decide that the operation is valid. This is a race condition.

## 3. Atomic conditional update

For a simple counter, put the condition in the write itself:

```sql
update inventory
set available_quantity = available_quantity - :requested
where sku = :sku
  and available_quantity >= :requested;
```

Check the affected-row count. One row updated means the reservation succeeded; zero means the SKU was missing or insufficient inventory remained.

This approach is concise and often effective for a single-row invariant. Add validation for positive quantities and make the reservation request idempotent.

## 4. Optimistic locking

Use a version column when conflicts are relatively uncommon and retries are acceptable.

```sql
update inventory
set available_quantity = :new_quantity,
    version = version + 1
where sku = :sku
  and version = :expected_version;
```

If no row is updated, another transaction changed the record. Reload and retry within a bounded policy, or return a conflict to the caller.

Optimistic locking avoids holding a lock during application processing, but contention can cause repeated work and starvation if retries are poorly designed.

## 5. Pessimistic row locking

A transaction can lock the inventory row before checking and changing it:

```sql
begin;

select available_quantity
from inventory
where sku = :sku
for update;

-- Validate, then update while the row lock is held.

commit;
```

This serializes competing writers for the locked row. Keep transactions short, lock rows in a consistent order, and define timeout/deadlock retry behaviour. A row lock does not solve every multi-row invariant automatically.

## 6. Isolation levels and write skew

Isolation level names are not substitutes for understanding the invariant.

- **Read committed:** each statement sees committed data, but read-then-write races can remain.
- **Repeatable read / snapshot isolation:** a transaction sees a stable snapshot, but some multi-row anomalies such as write skew may still be possible depending on the database.
- **Serializable:** asks the database to make committed transactions equivalent to some serial order; applications must be prepared to retry serialization failures.

Choose the weakest mechanism that correctly protects the invariant and meets throughput requirements. For a critical multi-row rule, consider serializable transactions or an explicit lock/constraint strategy.

## 7. Idempotency is a separate concern

Concurrency control prevents invalid simultaneous state changes. Idempotency prevents the same logical request from applying twice after retries.

A robust reservation flow often needs both:

1. A unique idempotency key scoped to the customer or operation.
2. A durable reservation record.
3. An atomic inventory decrement or conditional update.
4. A transaction that commits the reservation and inventory change together.
5. A stable response for duplicate requests.

Do not assume a distributed lock alone provides durable idempotency.

## 8. Hot keys and scaling

A very popular SKU or account can become a hot row. Options include queueing requests per key, partitioning inventory into allocatable buckets, reserving capacity ahead of time, or accepting a short queue for strict correctness.

Each option trades complexity, fairness, throughput and availability. Do not split a single invariant across independent partitions unless you can explain how global correctness is preserved.

## 9. Interview questions

**When would you choose optimistic over pessimistic locking?**  
Optimistic locking fits low-contention updates where a conflict can be retried. Pessimistic locking fits high-contention critical sections where serializing writers is acceptable and transactions can remain short.

**Does Redis SET NX solve overselling?**  
It may coordinate a lock, but it does not automatically make the database update, reservation record and idempotency record atomic. Lock expiry, process pauses and partial failures must be considered. Prefer database-enforced invariants when the data lives in the database.

**Why can serializable transactions still require retries?**  
The database may abort a transaction to preserve serializable execution. The application must retry the entire transaction safely, with bounded attempts and idempotent external effects.

## 10. Hands-on design exercise

Design a reservation endpoint for limited inventory.

- State the invariant.
- Compare conditional update, optimistic locking and pessimistic locking.
- Add idempotency for client retries.
- Define transaction boundaries.
- Explain deadlock and serialization retry behaviour.
- Discuss a hot SKU and the trade-offs of queueing or inventory buckets.

## Recap

- Identify the invariant before selecting a locking strategy.
- A read followed by a write is not automatically atomic.
- Conditional updates are excellent for simple single-row invariants.
- Optimistic and pessimistic locking solve different contention profiles.
- Serializable transactions can abort and need safe retries.
- Concurrency control and idempotency are complementary, not interchangeable.
