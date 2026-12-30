# Garbage collection: generations, pauses and memory pressure

*Understand garbage collection goals, generational behaviour, pause trade-offs and practical investigation of memory pressure.*

> **Core idea:** ## 1. What garbage collection does

## 1. What garbage collection does

Garbage collection reclaims memory occupied by objects that are no longer reachable. The JVM does not promise a particular collector algorithm or exact collection schedule. Collector choice depends on the runtime version, configuration and workload.

Many collectors exploit the generational hypothesis: many objects become unreachable quickly, while a smaller subset survives longer. This motivates separating young and old object populations in generational collectors.

## 2. Allocation, survival and promotion

A simplified lifecycle:

```mermaid
flowchart TD
    A[New object allocation] --> B[Young collection]
    B -->|Unreachable| C[Reclaimed]
    B -->|Survives| D[Survivor area / age]
    D --> E{Survives enough collections?}
    E -->|No| B
    E -->|Yes| F[Old generation]
    F --> G[Old-generation collection]
```

This is a conceptual model. Exact regions and promotion policies vary by collector. Large objects may follow different allocation paths.

## 3. Throughput versus latency

Collectors balance goals:
- throughput: proportion of time application threads do useful work;
- pause time: how long application threads are stopped;
- footprint: memory consumed;
- predictability: consistency of latency under load.

A collector that improves throughput may tolerate longer pauses. A low-pause collector may use more CPU or memory. There is no universally best collector.

## 4. Read GC evidence, not folklore

Monitor:
- allocation rate and allocation hotspots;
- collection frequency and pause distribution;
- post-collection heap occupancy;
- promotion and old-generation growth;
- time spent in GC;
- application latency and throughput at the same timestamps.

If post-GC occupancy keeps rising, investigate retained objects. If young collections are frequent but quick and post-GC occupancy is stable, the service may simply have a high allocation rate.

## 5. Common causes of pressure

- Unbounded caches or queues.
- Large request/response buffers.
- Retained collections in singleton services.
- Excessive object churn from inefficient transformations.
- Too many concurrent requests or oversized batches.
- Memory leaks through listeners, thread locals or class loaders.

Fix retention and workload causes before tuning collector flags.

## 6. A safe investigation workflow

1. Establish a baseline for heap, allocation rate, pauses and request latency.
2. Capture GC logs and correlate with traffic.
3. Use JFR to identify allocation hotspots and expensive code paths.
4. Capture a heap dump during representative pressure and inspect dominators/retained size.
5. Change one setting at a time in a representative environment.
6. Load test and compare p50, p95, p99, throughput and memory footprint.

## 7. Interview questions

**Why do young collections often happen more frequently?** Most objects are short-lived, so collecting the young population can reclaim many objects efficiently.

**Does a larger heap always improve performance?** No. It may reduce collection frequency but increase footprint or change pause behaviour; it can also mask retention.

**What is the difference between allocation rate and retained heap?** Allocation rate measures how quickly objects are created; retained heap measures memory still reachable at a point in time.

## 8. Practice

A payment API has a sudden rise in p99 latency. GC pauses increased, but average CPU is unchanged. Define the metrics and diagnostic artifacts you would inspect before changing the collector or heap size.

## Recap

GC tuning is workload-specific. Correlate collector behaviour with application latency and inspect allocation and retention evidence before adjusting flags.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.