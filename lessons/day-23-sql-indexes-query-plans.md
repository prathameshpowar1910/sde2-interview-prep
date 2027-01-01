# SQL indexes and query plans: diagnosing slow queries

**Duration:** 22 minutes  
**Level:** Intermediate  
**Category:** Databases · Performance engineering

## Learning objectives

By the end of this lesson, you should be able to:

- Explain how a B-tree index helps PostgreSQL locate and order rows.
- Design composite, partial, expression and covering indexes from real query shapes.
- Read the important parts of `EXPLAIN` and `EXPLAIN ANALYZE`.
- Diagnose sequential scans, bad row estimates, expensive sorts, heap fetches and join choices.
- Balance read performance against write amplification, storage and operational risk.

## Production scenario

A payment operations API lists recent transactions for one merchant:

```sql
SELECT payment_id, status, amount, created_at
FROM payment
WHERE merchant_id = :merchant_id
  AND created_at >= :from_time
ORDER BY created_at DESC
LIMIT 50;
```

It is fast in staging but slow for a large merchant in production. The table has tens of millions of rows, many indexes, and a skewed distribution: a small number of merchants generate most traffic.

The right response is not “add an index to every WHERE column”. First understand the query, the data distribution, the planner's estimate, and the actual work performed.

## Visual map

A query is parsed and planned, then executed using scans, joins, sorts and filters. Indexes offer access paths, but the planner chooses the cheapest estimated plan using statistics and cost settings.

```mermaid
flowchart TD
    A[SQL query] --> B[Planner + table statistics]
    B --> C{Choose access path}
    C --> D[Sequential scan]
    C --> E[Index scan]
    C --> F[Bitmap index + heap scan]
    D --> G[Filter / join / sort]
    E --> G
    F --> G
    G --> H[Rows returned]
    I[EXPLAIN ANALYZE] --> J[Compare estimates with actual work]
    J --> B
```

The visual separates index lookup from the rest of query execution. An index can reduce row discovery cost, but joins, sorting, heap access and returning many rows can still dominate.

## 1. What an index actually buys you

An index is an auxiliary data structure that helps the database find qualifying rows without examining every table row. PostgreSQL's default B-tree index is useful for equality, range predicates and ordered access. Indexes also have a cost: inserts and relevant updates must maintain them, they consume storage, and they can add cache pressure. [PostgreSQL index documentation](https://www.postgresql.org/docs/current/indexes.html).

A sequential scan is not inherently bad. If a query needs a large fraction of a table, reading the table sequentially can be cheaper than traversing an index and then fetching many scattered heap pages.

Think in terms of total work, not whether the plan contains the word “Index”.

## 2. Read an execution plan

Start with estimates:

```sql
EXPLAIN
SELECT payment_id, status, amount, created_at
FROM payment
WHERE merchant_id = '...'
  AND created_at >= now() - interval '7 days'
ORDER BY created_at DESC
LIMIT 50;
```

Then, in a safe environment with representative data, inspect actual execution:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT payment_id, status, amount, created_at
FROM payment
WHERE merchant_id = '...'
  AND created_at >= now() - interval '7 days'
ORDER BY created_at DESC
LIMIT 50;
```

**Caution:** `EXPLAIN ANALYZE` executes the statement. For a write query, its side effects occur. Use a disposable environment or a transaction that you explicitly roll back when appropriate. [PostgreSQL EXPLAIN](https://www.postgresql.org/docs/current/sql-explain.html).

### Plan-reading checklist

| Plan detail | What to ask |
|---|---|
| Estimated rows vs actual rows | Are planner statistics or selectivity estimates inaccurate? |
| `Seq Scan` | Is scanning most of the table actually cheaper? |
| `Index Scan` | How many heap rows/pages are visited? |
| `Bitmap Heap Scan` | Is combining many matches efficient for this query? |
| `Sort` | Could a suitable index provide the required order? |
| `Nested Loop` | Is the inner side indexed and executed a reasonable number of times? |
| `Hash Join` | Is the hash table sized appropriately, or spilling? |
| `Buffers` | Are reads served from cache or requiring physical I/O? |

The plan is a tree. Read from the leaves upward: lower nodes produce rows for their parent nodes. Do not compare cost numbers as milliseconds; planner cost is an internal estimate, while actual time is measured execution time.

## 3. Design the composite index from the query

For the production query, a candidate index is:

```sql
CREATE INDEX CONCURRENTLY payment_merchant_created_idx
ON payment (merchant_id, created_at DESC)
INCLUDE (payment_id, status, amount);
```

Why this order?

- `merchant_id` is constrained by equality.
- `created_at` is then used for a range and descending order.
- Included columns may allow an index-only scan when PostgreSQL's visibility information permits it.

For a B-tree composite index, leading columns matter. An index on `(merchant_id, created_at)` is especially useful when the query constrains `merchant_id`, optionally with a range on `created_at`. It is not automatically a good index for queries that filter only on `created_at`. [Multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html).

### Equality, range and ordering

A useful design heuristic is:

1. Put equality-constrained columns first.
2. Follow with range/order columns that match the query.
3. Add only the projected columns that are worth carrying in the index.

This is a heuristic, not a universal law. Consider selectivity, other query shapes, sort direction, NULL ordering, and whether the index can be used for the actual predicates.

```mermaid
flowchart TD
    A[Collect frequent query shapes] --> B[Identify equality predicates]
    B --> C[Identify range and ordering]
    C --> D[Choose candidate key columns]
    D --> E[Consider INCLUDE columns]
    E --> F[Measure read benefit]
    F --> G[Measure write and storage cost]
    G --> H{Net benefit?}
    H -->|Yes| I[Keep index]
    H -->|No| J[Revise or remove]
```

The point is to design indexes around observed workload, then validate the trade-off rather than optimising one query in isolation.

## 4. Index types and specialised indexes

| Index type | Typical use |
|---|---|
| B-tree | Equality, ranges, ordered scans |
| GIN | Inverted lookup, such as JSONB keys or array membership |
| GiST | Geometric, range and specialised operator classes |
| BRIN | Very large tables where values correlate with physical row order |
| Hash | Equality lookup; less general than B-tree |

Choose an index type based on the operators and data layout, not fashion. See [PostgreSQL index types](https://www.postgresql.org/docs/current/indexes-types.html).

### Partial index

If operations staff frequently query only unresolved payments:

```sql
CREATE INDEX CONCURRENTLY payment_pending_merchant_idx
ON payment (merchant_id, created_at)
WHERE status IN ('PENDING', 'UNKNOWN');
```

This index is smaller when pending rows are a small subset. The query predicate must imply the partial-index predicate for the planner to use it. A parameterised query or a logically different condition may prevent that implication from being established.

### Expression index

For case-insensitive lookup:

```sql
CREATE INDEX customer_email_lower_idx
ON customer (lower(email));
```

The query should use the matching expression:

```sql
SELECT customer_id
FROM customer
WHERE lower(email) = lower(:email);
```

Expression indexes speed reads for that expression but add computation and maintenance work on writes. [Indexes on expressions](https://www.postgresql.org/docs/current/indexes-expressional.html).

## 5. Covering indexes and index-only scans

An index-only scan can avoid fetching table rows when all requested values are available from the index and PostgreSQL can establish tuple visibility using its visibility map.

The `INCLUDE` clause adds non-key columns to leaf entries without making them part of the search ordering. This can help a read-heavy query, but wide included values make the index larger and increase write cost.

Do not add every selected column. Measure:
- Index size and cache residency.
- Heap fetches in the actual plan.
- Write throughput and WAL volume.
- Whether vacuum keeps visibility-map information useful.

## 6. Why the planner may ignore your index

Common reasons include:

- The query returns a large proportion of the table.
- The index does not match the predicate or ordering.
- A function or cast prevents a useful index condition.
- Statistics are stale or too coarse for skewed data.
- The table is small enough that a sequential scan is cheaper.
- The query uses a leading-wildcard pattern such as `LIKE '%term'` that a normal B-tree cannot efficiently support.
- The query's parameter values have very different selectivity.

After a large data change, refresh statistics:

```sql
ANALYZE payment;
```

PostgreSQL's planner uses statistics collected by `ANALYZE` to estimate row counts and choose plans. [ANALYZE documentation](https://www.postgresql.org/docs/current/sql-analyze.html).

If one merchant accounts for a huge share of rows, average statistics may not represent every parameter well. Inspect estimated versus actual rows for both typical and high-volume merchants. Extended statistics can help with some correlated-column estimates, but they do not solve every skew or parameter-planning issue.

## 7. Make predicates index-friendly

Avoid wrapping an indexed timestamp in a function when a range predicate expresses the same logic:

Less useful:

```sql
WHERE date(created_at) = :day
```

Usually better:

```sql
WHERE created_at >= :day_start
  AND created_at < :next_day_start
```

The range form can use a normal index on `created_at`, avoids applying a function to every candidate row, and makes the time-zone boundary explicit. Compute the two instants using the business timezone, then bind them as parameters.

Other reminders:
- Match parameter types to column types to avoid unnecessary casts.
- Avoid leading-wildcard searches with a plain B-tree; consider trigram or full-text search where appropriate.
- Keep predicates sargable: write them so the planner can use an index condition.

## 8. Spring Data and pagination

A repository method should reflect the access pattern:

```java
public interface PaymentRepository
        extends JpaRepository<Payment, UUID> {

    Page<Payment> findByMerchantIdAndCreatedAtGreaterThanEqual(
        UUID merchantId,
        Instant from,
        Pageable pageable
    );
}
```

For a high-volume feed, offset pagination can become expensive at deep page numbers because the database still has to walk past skipped rows. Keyset pagination uses the last observed ordering key:

```sql
SELECT payment_id, status, amount, created_at
FROM payment
WHERE merchant_id = :merchant_id
  AND (created_at, payment_id) < (:last_created_at, :last_payment_id)
ORDER BY created_at DESC, payment_id DESC
LIMIT 50;
```

The matching index should include the equality key and both cursor-order columns:

```sql
CREATE INDEX CONCURRENTLY payment_feed_idx
ON payment (merchant_id, created_at DESC, payment_id DESC);
```

The unique tie-breaker makes pagination deterministic when multiple payments share the same timestamp. Keyset pagination is excellent for sequential traversal but does not naturally support jumping to an arbitrary page number.

## 9. Production rollout and operational safety

Creating an index on a busy table can affect availability. PostgreSQL's `CREATE INDEX CONCURRENTLY` avoids the lock level of a normal index build that blocks writes, but it takes longer, performs multiple phases, and has restrictions: it cannot run inside a transaction block. Failed concurrent builds can leave an invalid index that should be inspected and cleaned up before retrying. [CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html).

A safe rollout:
1. Capture the slow query and its parameters without exposing sensitive values.
2. Record baseline latency, rows scanned, buffers and write rate.
3. Add one candidate index in a controlled migration.
4. Check index validity and size.
5. Compare plans and p95/p99 latency under representative traffic.
6. Monitor insert/update latency, WAL, disk and replication lag.
7. Remove redundant indexes only after checking all query consumers.

Indexes are not free. A table with too many indexes can become write-bound.

## 10. Failure modes and edge cases

| Symptom | Likely cause | Investigation |
|---|---|---|
| Index exists but query uses Seq Scan | Low selectivity or wrong index shape | Compare estimated cost and actual rows |
| Estimate differs greatly from actual | Stale or insufficient statistics, skew | Run ANALYZE; inspect distributions |
| Query is fast for most tenants, slow for one | Data skew / parameter sensitivity | Compare plans and row counts by tenant |
| Index scan still reads many buffers | Many heap fetches or low selectivity | Inspect BUFFERS and rows removed |
| Sort dominates latency | Index does not match ordering | Check composite key and direction |
| Writes slow after adding indexes | Write amplification and index maintenance | Measure write latency and index count |
| Deep pages become slower | OFFSET work grows with page depth | Consider keyset pagination |
| Concurrent index build fails | Operational phase or conflicting DDL | Inspect index validity and migration logs |

## 11. Security, scalability and observability

**Security**
- Use parameterised SQL; never concatenate user-controlled sort or filter fragments.
- Allowlist dynamic sort fields and directions.
- Apply tenant/account predicates in every query; an index is not an authorisation boundary.
- Avoid logging full payment records or sensitive query parameters.

**Scalability**
- Index only proven high-value access paths.
- Consider partitioning only when retention, pruning or maintenance needs justify the complexity.
- Keep indexes narrow and avoid unnecessary included columns.
- Evaluate read benefit against write amplification, storage and cache pressure.

**Observability**
- Track query latency by normalised query fingerprint, not raw SQL with sensitive values.
- Monitor p50/p95/p99 latency, calls, rows returned, buffer reads and temporary-file usage.
- Use `pg_stat_statements` to find high-total-time and high-mean-time queries.
- Watch table/index bloat, index usage, write latency, WAL and replica lag.
- Compare plans after major data growth and schema changes.

## 12. Trade-offs and alternatives

| Option | Benefit | Cost |
|---|---|---|
| Add a B-tree index | Faster selective lookup and ordered access | Storage and write overhead |
| Composite index | Supports a specific multi-column access path | Less reusable for unrelated leading predicates |
| Partial index | Smaller and focused on a subset | Query predicate must match |
| Covering index | Can reduce heap reads | Larger index and maintenance cost |
| Keyset pagination | Stable, efficient deep traversal | No arbitrary page jumps |
| Partitioning | Pruning and lifecycle management | More schema and operational complexity |
| Materialised view / projection | Precomputes expensive reads | Refresh lag and consistency complexity |

## 13. Common mistakes

1. Adding an index to every column appearing in a WHERE clause.
2. Assuming an index scan is always faster than a sequential scan.
3. Ignoring actual row counts and buffer reads in EXPLAIN ANALYZE.
4. Creating a composite index with the wrong leading columns.
5. Adding large payload columns to a covering index.
6. Using OFFSET pagination for very deep feeds.
7. Running EXPLAIN ANALYZE on a write query without considering its side effects.
8. Deploying an index without measuring write impact and checking concurrent-build status.

## 14. Interview questions

**Q1. Why might PostgreSQL choose a sequential scan even when a matching index exists?**

If the query returns a large share of the table, random heap access through the index may cost more than a sequential read. Table size, cache state, selectivity, statistics and cost settings all influence the choice. The right question is whether the plan is efficient for the workload, not whether an index was used.

**Q2. How would you design an index for filtering by merchant and time, then sorting newest first?**

A candidate is `(merchant_id, created_at DESC)`: equality on merchant narrows the range, then the timestamp supports range filtering and ordering. Add a unique tie-breaker if pagination requires deterministic ordering. Validate with representative plans and write-load measurements.

**Q3. What is the difference between Index Scan and Index Only Scan?**

An Index Scan uses index entries to find tuple locations and may fetch heap rows. An Index Only Scan can return values from the index itself, but PostgreSQL may still visit the heap to verify visibility when the visibility map does not establish that pages are all-visible.

**Q4. How do you investigate a query whose estimated rows are 100 but actual rows are 500,000?**

Check statistics freshness, value distribution and correlation between predicates. Run ANALYZE, inspect the parameter values and consider extended statistics or a different query/index design. Compare plans for common and skewed parameter values.

**Q5. When would you choose keyset pagination over OFFSET?**

For large ordered feeds where users move forward or backward from a cursor, keyset pagination avoids scanning and discarding all earlier rows. It requires a deterministic ordering with a unique tie-breaker and does not provide convenient random access to page N.

## 15. Hands-on exercise

You own a payment table with 40 million rows. Operations users commonly:
- Search one merchant's recent payments.
- Filter by status and date range.
- Export payments in chronological order.
- Open the next page repeatedly.

1. Write the three most important query shapes.
2. Propose no more than three indexes and explain each leading column.
3. Explain which query might benefit from a partial index.
4. Read a sample EXPLAIN ANALYZE plan and identify estimate errors, sorts and buffer reads.
5. Replace deep OFFSET pagination with a keyset cursor.
6. Define rollout checks and the metrics that would cause you to roll back an index change.

**Stretch:** Explain how you would investigate a plan that is fast for small merchants but slow for one very large merchant without assuming that the same index will solve both cases.

## Recap

- Indexes create alternative access paths; the planner chooses based on estimated cost.
- Composite B-tree indexes are most effective when predicates constrain leading columns.
- Partial, expression and covering indexes solve specific access patterns but carry maintenance cost.
- EXPLAIN shows the plan; EXPLAIN ANALYZE executes the query and reveals actual work.
- Statistics, skew, buffers and row estimates are essential to diagnosis.
- Keyset pagination is usually better for deep sequential feeds.
- Measure read gains and write costs before and after every index rollout.

## Further reading

- [PostgreSQL: Indexes](https://www.postgresql.org/docs/current/indexes.html)
- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- [PostgreSQL: Multicolumn Indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html)
- [PostgreSQL: ANALYZE](https://www.postgresql.org/docs/current/sql-analyze.html)
- [PostgreSQL: CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html)
