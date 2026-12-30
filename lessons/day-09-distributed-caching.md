# Distributed caching: cache-aside, invalidation and stampede control

**Interview focus:** Design a cache that reduces read latency and database load without silently serving unsafe or misleading data.

> **Core idea:** A cache is a performance layer, not the source of truth. Decide what can be stale, for how long, how updates become visible, and what happens when the cache is unavailable.

## Learning objectives

By the end of this lesson, you should be able to:

- Explain cache-aside and compare it with read-through and write-through approaches.
- Design cache keys, TTLs and invalidation for a multi-instance Spring Boot service.
- Prevent cache stampedes, hot keys and cache penetration.
- Reason about stale reads, concurrent updates and cache failure.
- Define metrics, security boundaries and operational trade-offs for Redis-backed caching.

## Visual map

A request checks the cache first. On a miss, the service reads the database and populates the cache. Updates commit to the database first, then invalidate or refresh the relevant cache entry. The hard part is controlling the gap between those steps.

```mermaid
flowchart TD
    A[Read request] --> B{Cache hit?}
    B -->|Yes| C[Return cached value]
    B -->|No| D[Read source database]
    D --> E[Populate cache with TTL]
    E --> F[Return value]
    U[Write request] --> V[Commit database]
    V --> W[Invalidate or refresh cache]
```

This is the cache-aside pattern. The database remains authoritative; cache contents can be evicted, expire or be rebuilt.

## 1. Production scenario: a busy product catalogue

Imagine a commerce API serving product details from a relational database. A small number of popular products account for a large share of reads. During a campaign, many application instances request the same product simultaneously.

Without caching, every request hits the database. With a naïve cache, the first miss can trigger hundreds of concurrent database queries. A product update can also leave old values visible on some instances.

The goal is not simply “add Redis”. It is to define a data freshness contract and keep the database protected during both normal traffic and failures.

## 2. Cache-aside request flow

In cache-aside, the application explicitly reads and populates the cache:

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Spring service
    participant R as Redis
    participant DB as Database
    C->>S: GET /products/42
    S->>R: GET product:42
    alt Cache hit
        R-->>S: Product value
    else Cache miss
        R-->>S: nil
        S->>DB: SELECT product
        DB-->>S: Product row
        S->>R: SET value with TTL
    end
    S-->>C: Product response
```

A hit avoids a database round trip. A miss pays for both Redis and the database, then makes subsequent reads cheaper.

### Other common cache patterns

| Pattern | Read behaviour | Write behaviour | Typical trade-off |
|---|---|---|---|
| Cache-aside | App checks cache, then DB | App updates DB and invalidates cache | Flexible and common; app owns consistency logic |
| Read-through | Cache layer loads on miss | Depends on provider | Simpler application reads; cache provider owns loader |
| Write-through | Reads use cache | Write goes through cache to backing store | Can keep cache current; write path is more coupled |
| Write-behind | Reads use cache | Cache buffers writes for later persistence | Fast writes but more complex durability and recovery |

For many Spring services, cache-aside is the easiest starting point because database writes remain explicit and authoritative.

## 3. Cache keys and TTLs are part of the data model

A key must identify the complete logical value, including dimensions that affect visibility:

```text
product:v3:tenant-17:product-42:locale-en
```

Consider including:
- Entity identity and tenant or account scope.
- Locale, currency, permission tier or representation version when they change the result.
- A schema/version prefix so deployments can safely change serialized values.

Do not put raw credentials, payment card data or unnecessary personal information in keys. Keys can appear in logs, monitoring dashboards and operational tooling.

### Choosing a TTL

TTL is a business decision, not just a Redis setting.

| Data | Example policy | Reason |
|---|---|---|
| Public product description | Minutes | Some staleness is acceptable |
| Frequently changing stock | Very short TTL or no cache for final check | Stale stock can cause overselling |
| Exchange-rate display | Short TTL with visible timestamp | Freshness matters and can be communicated |
| Authorisation or ledger balance | Read authoritative state for decisions | Stale financial state can be unsafe |
| Expensive, rarely changing reference data | Longer TTL | Low change frequency |

Use a TTL with a small random jitter so thousands of keys do not expire simultaneously. For a 10-minute base TTL, a service might choose a random duration around 9–11 minutes. The exact range should be based on freshness requirements.

## 4. Spring Boot example

A simple cache-aside implementation using Spring's `StringRedisTemplate`:

```java
@Service
@RequiredArgsConstructor
public class ProductQueryService {
    private final StringRedisTemplate redis;
    private final ProductRepository repository;
    private final ObjectMapper mapper;

    public ProductView getProduct(String tenantId, UUID productId) {
        String key = "product:v3:" + tenantId + ":" + productId;
        String cached = redis.opsForValue().get(key);

        if (cached != null) {
            return read(cached);
        }

        Product product = repository.findByTenantIdAndId(tenantId, productId)
            .orElseThrow(ProductNotFoundException::new);

        ProductView view = ProductView.from(product);
        redis.opsForValue().set(
            key, write(view), Duration.ofMinutes(10));
        return view;
    }

    private ProductView read(String value) {
        try {
            return mapper.readValue(value, ProductView.class);
        } catch (JsonProcessingException ex) {
            throw new InvalidCachedValueException(ex);
        }
    }

    private String write(ProductView value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
```

This is a teaching example, not a complete production component. In production, decide what to do when Redis is unavailable or contains malformed data. A common approach is to treat a cache read failure as a miss, read from the database under a bounded concurrency limit, and record the cache error. Do not let an outage in Redis automatically become an unbounded surge against the database.

### Updating a product

A safe basic order is:

1. Commit the database update.
2. Invalidate the cache key.
3. Let the next read reload the committed value.

```java
@Transactional
public void updateProduct(UUID id, UpdateProductCommand command) {
    Product product = repository.findByIdForUpdate(id)
        .orElseThrow(ProductNotFoundException::new);

    product.updateDetails(command);
    repository.save(product);

    // Do not assume this Redis call is part of the DB transaction.
    // Prefer post-commit invalidation or a durable invalidation event.
    transactionHooks.afterCommit(() ->
        cache.evict(product.getTenantId(), product.getId()));
}
```

The `transactionHooks.afterCommit` is illustrative: implement it using a Spring transaction synchronization or an application event listener configured for after-commit delivery. A Redis invalidation failure after the database commit still needs a recovery strategy.

For important data, persist an invalidation event in the same database transaction using the transactional outbox pattern from Day 02. A consumer can then invalidate or refresh the cache with retries.

## 5. The stale-write race

Invalidation alone does not eliminate every race:

```mermaid
sequenceDiagram
    participant A as Reader A
    participant B as Writer B
    participant DB as Database
    participant R as Redis
    A->>R: Cache miss
    A->>DB: Read old value V1
    B->>DB: Update to V2
    B->>DB: Commit
    B->>R: Delete key
    A->>R: SET old value V1
    Note over R: Stale V1 is now cached again
```

A reader that started before the update can repopulate the cache after invalidation. Options include:

- **Short TTL:** limits the stale window but does not remove it immediately.
- **Versioned values:** store the entity version and reject older writes where the cache update protocol can compare versions atomically.
- **Generation keys:** increment a version/generation after a write and include it in read keys.
- **Durable invalidation events:** retry failed invalidations and monitor consumer lag.
- **Stronger read path:** bypass cache for operations where stale data is unacceptable.

There is no universal fix. Choose based on the business invariant. A catalogue description can tolerate a brief stale window; a financial authorisation decision generally should not rely on an eventually refreshed cache.

## 6. Cache stampede, penetration and hot keys

### Stampede

When a popular key expires, many requests can miss simultaneously and all query the database. Use single-flight request coalescing, a short per-key refresh lock, stale-while-revalidate, or prewarming for predictable hot keys.

A distributed lock must have a lease and safe ownership token. A lock that never expires can block refresh forever; a lock that expires too early can allow concurrent refreshes. Keep the fallback safe even when locking fails.

### Penetration

Requests for nonexistent IDs never become cache hits, so they repeatedly query the database. Consider short-lived negative caching for confirmed not-found results, request validation, rate limits and abuse detection. Do not negative-cache transient database errors as if the entity did not exist.

### Hot keys

One extremely popular key can overload a Redis shard or become a bottleneck. Consider local in-process caching for safe immutable data, replication/read scaling where supported, or splitting derived data. Local caches add another consistency layer and must have bounded size and expiry.

## 7. Failure modes and edge cases

| Failure | Risk | Response |
|---|---|---|
| Redis unavailable | Cache reads/writes fail | Bounded DB fallback, concurrency limits, alert |
| Cache miss storm | DB overload | Single-flight, refresh lock, stale-while-revalidate |
| Invalidation lost | Stale value persists | Outbox-driven invalidation, TTL, lag monitoring |
| Malformed cached JSON | Request errors | Evict bad entry, count decode failures, reload source |
| Negative cache too long | Newly created entity appears absent | Short TTL and invalidation on create |
| Key omits tenant | Cross-tenant data leak | Include tenant scope and test isolation |
| Serialization changes | Old entries cannot be read | Versioned keys and safe rollout |
| Cache eviction | Sudden DB load | Capacity planning, warm-up and admission controls |

## 8. Security, reliability and observability

### Security

- Include tenant/account scope in keys and enforce authorization independently of cache presence.
- Never treat possession of a cache key as permission to read a record.
- Avoid storing sensitive payment data or authentication material in Redis.
- Use TLS, authentication, network isolation and least-privilege Redis ACLs.
- Set limits on value size and validate deserialized data.
- Ensure cache namespaces and invalidation operations cannot cross tenant boundaries.

### Reliability and scaling

- Set connection and command timeouts for Redis.
- Use bounded thread pools and database concurrency limits for fallback reads.
- Define what happens when the cache is cold after deployment or failover.
- Monitor memory, eviction policy, key cardinality, replication health and connection saturation.
- Use TTL jitter and refresh-ahead for predictable expiry peaks.
- Keep authoritative writes in the database unless a deliberate write-behind architecture has been designed for durability.

### Metrics and traces

Track:
- Cache hit and miss ratio, split by cache and key family.
- Redis command latency percentiles and error rate.
- Database query rate and pool saturation during cache misses.
- Evictions, memory use and key count.
- Refresh lock contention and duplicate refreshes.
- Invalidation event lag and oldest pending invalidation age.

A high hit ratio is not automatically success: a cache can have a high hit ratio while returning stale or incorrectly scoped data. Monitor freshness and correctness signals as well.

## 9. Trade-offs and common mistakes

1. **Caching everything:** increases complexity and can hide database query problems. Cache measured hot reads with a clear freshness contract.
2. **Using TTL as the only consistency strategy:** TTL bounds staleness; it does not guarantee immediate visibility after a write.
3. **Invalidating before DB commit:** another request can reload the old committed value and cache it again.
4. **Ignoring cache failure:** a Redis outage can overwhelm the database unless fallback concurrency is bounded.
5. **Using one global key namespace:** missing tenant or locale dimensions can leak or mix data.
6. **Treating cache as durable storage:** evictions and restarts are normal; the source of truth must rebuild values.
7. **Overusing distributed locks:** locks add latency and failure modes; first consider request coalescing and stale-while-revalidate.
8. **Caching money decisions:** stale balances, limits or payment states can violate financial invariants. Cache display projections only when the freshness contract is explicit.

## 10. Interview questions

**Q1. What is cache-aside, and why is it common?**

The application checks the cache, reads the database on a miss, then populates the cache. It is simple, keeps the database authoritative and lets the application choose what to cache. The cost is that application code owns expiry, invalidation and race handling.

**Q2. Why can invalidating after a database update still leave stale data?**

A reader may have loaded the old value before the update and write it into Redis after the writer deletes the key. Short TTLs limit the duration; version-aware writes, generation keys or stronger read paths can address stricter requirements.

**Q3. How would you prevent a cache stampede?**

Coalesce concurrent loads for the same key, use a short refresh lease, serve a still-valid stale value while one worker refreshes, and apply database concurrency limits. Prewarm predictable hot keys where useful. Measure whether the added coordination is worth its complexity.

**Q4. Should payment balances be cached?**

A display-only projection may be cached if its staleness is visible and acceptable. Do not use a stale cache as the authority for debiting, authorising or enforcing a spending limit. Those decisions need an authoritative consistency boundary.

**Q5. How does a transactional outbox help cache invalidation?**

The database update and invalidation event are committed together. A relay/consumer retries the invalidation if Redis is unavailable, reducing the chance that a failed cache call leaves stale data indefinitely. The invalidation consumer still needs idempotency and lag monitoring.

## 11. Hands-on exercise

Design caching for a multi-tenant product API with 20,000 reads/second and 500 writes/second.

1. Choose which fields to cache and define a freshness contract for each.
2. Design a tenant-safe key format and TTL policy.
3. Write the read path and the post-commit invalidation flow.
4. Explain the stale-write race and choose a mitigation.
5. Design stampede protection for the top 10 hot products.
6. Describe behaviour when Redis is down for five minutes.
7. Define four metrics and two alerts that reveal correctness or capacity problems.

**Stretch:** The product service publishes update events through an outbox. Design a cache invalidation consumer that is safe under duplicate and out-of-order events.

## Recap

- Cache-aside keeps the database authoritative and populates cache entries on demand.
- Key design and TTL are part of the data contract; tenant and representation dimensions matter.
- Invalidation has races, and TTL alone does not guarantee immediate consistency.
- Stampedes, penetration and hot keys need different mitigations.
- Cache failure must not turn into uncontrolled database overload.
- Do not use eventually consistent cached values for critical financial decisions.

**Next lesson direction:** Move from distributed caching into consistency models and data access trade-offs, then broaden into HLD and LLD topics.
