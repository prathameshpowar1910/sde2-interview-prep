# Synchronization, locks, atomics and concurrent collections

*Choose among monitors, explicit locks, atomic variables and concurrent collections for safe shared-state coordination.*

> **Core idea:** ## 1. Start with the invariant

## 1. Start with the invariant

Before selecting a primitive, state what must remain true. Is one counter updated atomically? Must two fields change together? Must only one thread perform a transition? The primitive should protect the entire invariant.

## 2. synchronized

A synchronized method or block acquires an intrinsic monitor. It provides mutual exclusion and visibility through unlock/lock happens-before rules. It is simple and often the best starting point for a small critical section.

```java
synchronized void reserve(int quantity) {
    if (available < quantity) {
        throw new IllegalStateException("Insufficient inventory");
    }
    available -= quantity;
}
```

All accesses that can violate the invariant must coordinate on the same monitor. Do not hold the monitor during network I/O or long waits.

## 3. ReentrantLock

`ReentrantLock` offers capabilities such as timed lock acquisition, interruptible acquisition and optional fairness. It requires explicit unlock, normally in a finally block.

```java
lock.lock();
try {
    updateState();
} finally {
    lock.unlock();
}
```

Use it when those additional capabilities are useful. It is not automatically faster or safer than synchronized.

## 4. Atomic variables and CAS

Atomic classes provide operations such as increment-and-get and compare-and-set. Compare-and-set updates a value only if it still equals the expected value.

```java
AtomicInteger state = new AtomicInteger(0);
boolean moved = state.compareAndSet(0, 1);
```

CAS can implement lock-free state transitions, but retry loops and multi-field invariants need careful design. Atomicity of one variable does not imply atomicity of an entire object graph.

## 5. LongAdder versus AtomicLong

`AtomicLong` provides an exact atomic value suitable for sequence numbers and counters where each read must observe one coherent current value. `LongAdder` spreads updates across cells to reduce contention and is often useful for metrics; its sum is not an atomic snapshot during concurrent updates.

## 6. Concurrent collections

`ConcurrentHashMap` supports concurrent map operations and atomic methods such as `putIfAbsent` and `compute`. Keep mapping functions short and avoid recursive updates to the same map. Iterators are weakly consistent.

A thread-safe map does not make this compound sequence safe:

```java
if (!map.containsKey(key)) {
    map.put(key, createValue());
}
```

Use `computeIfAbsent` or another atomic map operation when its semantics fit. For a durable cross-instance uniqueness requirement, use a database constraint.

## 7. Deadlocks and lock ordering

Deadlock can occur when threads acquire locks in inconsistent order. Reduce risk by:
- acquiring multiple locks in a globally consistent order;
- keeping critical sections short;
- avoiding callbacks or external calls while holding locks;
- using timed acquisition where recovery is meaningful;
- collecting thread dumps when threads appear stuck.

## 8. Interview questions

**When use AtomicLong rather than synchronized?** For a single independent atomic value, AtomicLong offers a direct operation; synchronized is often clearer for multiple related fields.

**Does ConcurrentHashMap make values thread-safe?** No. The map coordinates its structure and operations; mutable values need their own concurrency design.

**Can a Java lock protect a database row across service instances?** No. Use database-level concurrency control or a distributed coordination mechanism appropriate to the requirement.

## 9. Practice

A singleton service tracks a per-account in-flight request count. Explain whether ConcurrentHashMap plus AtomicInteger is sufficient, how entries are removed safely, and why the design is not a durable global limit across multiple service replicas.

## Recap

Choose the smallest primitive that protects the complete invariant. Understand its scope: one variable, one JVM data structure, or a durable distributed resource.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.