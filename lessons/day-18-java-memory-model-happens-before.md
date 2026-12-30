# Java Memory Model: visibility, happens-before and safe publication

*Reason about visibility, ordering, atomicity and safe publication using the Java Memory Model and happens-before relationships.*

> **Core idea:** ## 1. Three distinct concurrency concerns

## 1. Three distinct concurrency concerns

When threads share state, ask three separate questions:

1. **Atomicity:** can an operation be observed partially or interleaved?
2. **Visibility:** when one thread writes, when can another thread reliably observe it?
3. **Ordering:** which operations are guaranteed to appear before others?

A program can be free of obvious data races and still have poor performance due to contention. Conversely, using a thread-safe collection does not automatically make a multi-step workflow atomic.

## 2. Happens-before

The Java Memory Model defines a happens-before relation. If action A happens-before action B, B is guaranteed to observe the effects of A as required by the memory model.

Important sources include:
- program order within one thread;
- monitor unlock happens-before a later lock of the same monitor;
- a volatile write happens-before a subsequent read of that same field;
- actions before starting a thread happen-before actions in that thread;
- actions in a thread happen-before another thread successfully returns from joining it.

```mermaid
flowchart LR
    A[Thread 1: write state] --> B[Unlock monitor]
    B --> C[Thread 2: lock same monitor]
    C --> D[Read state]
```

This relationship is a correctness guarantee, not merely a timing hint.

## 3. Volatile: visibility and ordering, not compound atomicity

```java
private volatile boolean running = true;

void stop() {
    running = false;
}

void runLoop() {
    while (running) {
        doWork();
    }
}
```

A volatile write/read provides visibility and ordering guarantees for that variable. But `count++` is a read-modify-write sequence and is not made atomic by declaring count volatile. Use AtomicLong or synchronization when compound atomicity is required.

## 4. Monitor synchronization

A synchronized block protects a critical section with a monitor:

```java
synchronized (lock) {
    if (available >= quantity) {
        available -= quantity;
        reserve(quantity);
    }
}
```

All code that accesses the protected invariant must use the same coordination mechanism. Synchronization also establishes visibility. Keep critical sections small and avoid calling slow external services while holding a lock.

## 5. Safe publication

An object should be made visible to other threads only after construction is complete. Safe publication can be achieved through static initialization, volatile references, synchronized access, thread-safe collections, or properly constructed immutable objects with final fields.

A final field provides special initialization-safety guarantees when the object does not escape during construction. It does not make referenced mutable objects immutable.

## 6. Data races and compound invariants

Consider:

```java
if (account.balance() >= amount) {
    account.debit(amount);
}
```

If multiple threads run this concurrently without a shared atomic boundary, both can pass the check. The fix may require a database conditional update or transaction, not merely a Java lock—especially when multiple service instances are involved.

## 7. Interview questions

**Does volatile make an increment thread-safe?** No. It provides visibility and ordering for reads/writes, not atomicity of compound read-modify-write operations.

**What does happens-before mean?** It defines a guaranteed ordering and visibility relationship between actions.

**Can synchronized fix races across multiple JVM instances?** No. A Java monitor coordinates threads within one JVM only.

## 8. Practice

A Spring singleton has a shared feature flag and a shared daily quota. Explain which field could use volatile, which operation needs atomic coordination, and why a distributed quota must be enforced outside a single JVM.

## Recap

Do not treat concurrency as one problem. Identify visibility, ordering and atomicity separately, then choose a mechanism whose scope matches the invariant.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.