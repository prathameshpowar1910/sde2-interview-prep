# Collections framework: hash maps, sets, queues and complexity

*Choose Java collections based on lookup, ordering, concurrency and memory trade-offs, and understand their expected complexity.*

> **Core idea:** ## 1. Choose by required operations

## 1. Choose by required operations

The Collections Framework gives interfaces and implementations with different performance and ordering guarantees. Start with the operations the workload needs, not with a favourite implementation.

| Requirement | Typical choice | Important property |
|---|---|---|
| Indexed access, append | ArrayList | Fast random access; middle inserts shift elements |
| Unique membership | HashSet | Expected constant-time add/contains |
| Key-value lookup | HashMap | Expected constant-time get/put |
| Sorted keys | TreeMap / TreeSet | Logarithmic operations; sorted order |
| FIFO / deque | ArrayDeque | Efficient operations at both ends |
| Highest/lowest priority next | PriorityQueue | O(log n) insert/remove head |
| Concurrent key-value access | ConcurrentHashMap | Concurrent operations with defined guarantees |

These are typical complexities, not absolute latency guarantees. Hash-based operations depend on hash distribution and implementation details.

## 2. HashMap mental model

A hash map uses a key's hash to choose a bucket, then uses equality to identify the key within that bucket. A correct key must obey the contract:

- If `a.equals(b)` is true, their hash codes must be equal.
- A key's equality-relevant state should not change while it is stored.
- Unequal keys may share a hash code; collisions are expected and handled.

```java
Map<String, Payment> byReference = new HashMap<>();
byReference.put("provider-ref-42", payment);
Payment found = byReference.get("provider-ref-42");
```

A mutable key is dangerous: if a field used by `hashCode` changes after insertion, lookup may search a different bucket. Prefer immutable keys such as records composed of immutable fields.

## 3. Set, ordering and deduplication

`HashSet` provides uniqueness without a stable iteration-order promise. `LinkedHashSet` preserves insertion order. `TreeSet` maintains sorted order using natural ordering or a comparator.

For webhook processing, a set can help identify repeated event IDs in one process, but it is not durable or shared across instances. Financial deduplication belongs in persistent storage with a unique constraint.

## 4. Queues and priority

`ArrayDeque` is usually a good general-purpose in-memory FIFO or stack. `PriorityQueue` returns the least element according to its ordering at the head; it does not keep the entire collection sorted. Adding and removing the head are O(log n), while peeking is O(1).

Do not use an unbounded in-memory queue as a substitute for durable messaging. Process restart loses its contents, and a producer can overwhelm memory if consumers fall behind.

## 5. Complexity and memory

Big-O describes growth, not a direct wall-clock promise. An ArrayList append is amortized O(1): occasional resizing copies elements, but average cost over many appends remains constant. A HashMap lookup is expected O(1), but poor hash distribution can increase work.

Consider:
- number of elements and expected growth;
- read/write ratio;
- ordering and range-query needs;
- object allocation and memory overhead;
- concurrency and consistency requirements;
- whether data must survive process restart.

## 6. Concurrency variants

Collections such as ArrayList and HashMap are not safe for unsynchronised concurrent mutation. `Collections.synchronizedMap` synchronizes individual operations, but compound actions may still need external synchronization. `ConcurrentHashMap` supports concurrent access and atomic methods such as `computeIfAbsent`; its iterators are weakly consistent, not snapshots.

```java
ConcurrentMap<String, LongAdder> counts = new ConcurrentHashMap<>();
counts.computeIfAbsent(eventType, ignored -> new LongAdder())
      .increment();
```

The map protects its own structure; it does not automatically make a multi-step business workflow atomic.

## 7. Interview questions

**Why is HashMap lookup expected O(1), not guaranteed O(1)?** Hash distribution, collisions, resizing and key equality cost affect the operation.

**Does PriorityQueue iterate in sorted order?** No. Only the head is guaranteed to be the next element according to its comparator.

**When use LinkedHashMap?** When predictable insertion or access order is part of the requirement, such as a simple LRU structure.

## 8. Practice

Design an in-memory aggregation for payment events by merchant. Explain the map key, counter type, concurrency guarantees and why this structure cannot be the source of truth for durable financial totals.

## Recap

Select collections from operation and ordering requirements. Understand key contracts, expected complexity and the boundary between thread-safe data structures and atomic business operations.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.