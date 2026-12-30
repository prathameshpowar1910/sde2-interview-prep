# Threads, executors, futures and bounded task execution

*Manage concurrent work with executors, bounded queues, futures, cancellation and explicit resource limits.*

> **Core idea:** ## 1. Threads are resources

## 1. Threads are resources

Creating a platform thread has memory and scheduling cost. Starting a new thread per request can exhaust resources under load. Use an executor to separate task submission from execution and to control concurrency.

```java
ExecutorService executor = Executors.newFixedThreadPool(8);
try {
    Future<Report> future = executor.submit(this::buildReport);
    Report report = future.get(2, TimeUnit.SECONDS);
} finally {
    executor.shutdown();
}
```

This illustrates lifecycle management; in a long-running Spring application, configure and manage the executor as a bean rather than constructing it per request.

## 2. Pool sizing is workload-dependent

CPU-bound work is usually constrained by available processor capacity. Blocking I/O workloads may benefit from more concurrent tasks, but only within downstream capacity and memory limits. Measure queue wait, active threads, task duration and rejection rates.

A pool is not a magic throughput multiplier. Too many threads cause context switching and can overload databases or providers.

## 3. Bound queues and define rejection

An unbounded queue can hide overload: requests accumulate, latency grows, and memory usage rises. A bounded queue makes overload visible. Choose a rejection policy that fits the caller contract—reject, run in caller, or apply backpressure where possible.

For request-serving systems, silently running expensive work on the caller thread can unexpectedly increase request latency. Make the policy explicit.

## 4. Futures and cancellation

A `Future` represents a result that may become available later. `get(timeout, unit)` bounds how long the caller waits, but timing out does not guarantee the underlying operation has stopped. Cancellation is cooperative and depends on interruption handling and the called library.

Always define:
- what happens when the caller times out;
- whether the task can be cancelled safely;
- how late results are handled;
- whether retrying could duplicate a side effect.

## 5. Thread-local context

Thread-local values do not automatically follow work submitted to another executor. This matters for tracing, security context and request metadata. Use supported context propagation mechanisms and clear thread-local state to avoid leaking one request's context into another task.

## 6. Virtual threads

Virtual threads can make thread-per-task blocking code more scalable for many I/O-heavy workloads, but they do not make CPU work faster and do not remove downstream limits. They still require bounded access to scarce resources such as database connections. Pinning and library compatibility should be evaluated for the target JDK.

## 7. Interview questions

**Why use a bounded queue?** It provides a defined overload boundary and prevents unbounded memory growth.

**Does Future timeout stop the task?** No. It stops the caller waiting; cancellation is separate and cooperative.

**How do you size a pool?** Start from workload type and downstream capacity, then validate with measurements under representative load.

## 8. Practice

A service accepts report-generation requests and calls a database plus an external API. Design its executor: pool size strategy, queue capacity, rejection response, timeout, cancellation and metrics. Explain how you prevent a slow dependency from exhausting all workers.

## Recap

Executors are resource-management tools. Bound concurrency and queues, understand cancellation, propagate context deliberately and align capacity with downstream systems.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.