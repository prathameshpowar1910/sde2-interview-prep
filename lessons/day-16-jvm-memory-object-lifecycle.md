# JVM memory model: heap, stack, metaspace and object lifecycle

*Understand JVM runtime memory areas, object allocation, references, class metadata and common memory failure patterns.*

> **Core idea:** ## 1. JVM memory is a runtime model

## 1. JVM memory is a runtime model

The JVM specification defines runtime data areas, while the exact physical layout and optimisations are implementation-specific. For typical HotSpot discussions, distinguish:

- **Heap:** memory from which class instances and arrays are allocated; commonly shared by threads and managed by garbage collection.
- **Java stacks:** per-thread frames for method calls, local variables and partial results.
- **Metaspace:** native memory used for class metadata in HotSpot.
- **Program counter and native method stacks:** per-thread execution state and native-call support.

Do not claim every local variable always lives on the physical stack. JIT optimisations can keep values in registers or eliminate allocations through escape analysis.

## 2. Object lifecycle

A typical object is allocated, becomes reachable through references, may survive collections, and eventually becomes unreachable. Garbage collection reclaims memory when the collector determines an object is no longer reachable from GC roots.

GC roots include active thread references, static references and certain JVM/native references. A memory leak in a garbage-collected language often means objects remain reachable unintentionally—not that memory was never freed.

## 3. Common failure signals

| Symptom | Likely area / interpretation |
|---|---|
| `OutOfMemoryError: Java heap space` | Heap cannot satisfy allocation; inspect retained objects and allocation rate |
| `OutOfMemoryError: Metaspace` | Class metadata growth or class-loader retention |
| `StackOverflowError` | Thread stack exhausted, often deep or unbounded recursion |
| Native memory pressure | Direct buffers, native libraries, thread stacks or other off-heap allocations |

Increasing a memory limit can hide symptoms temporarily. First determine which memory area is growing and why.

## 4. Allocation and escape analysis

Short-lived objects are common and usually cheap on modern JVMs. HotSpot may optimise allocations when an object does not escape a method or thread. Avoid premature object pooling; pools can increase complexity and retain memory unnecessarily.

## 5. Diagnose with evidence

Useful tools and evidence include:
- Heap dump and dominator tree to identify retained object graphs.
- GC logs to inspect allocation pressure and collection behaviour.
- Java Flight Recorder (JFR) for allocation, CPU, lock and runtime events.
- Thread dumps for blocked or stuck threads.
- Native Memory Tracking when investigating native allocations.

Compare trends over time. One heap snapshot is not enough to distinguish a temporary burst from a leak.

## 6. Backend example: accidental retention

A singleton service stores every request's correlation ID in a static map and never removes entries. The map remains reachable for the life of the process, so its entries cannot be collected. Use bounded storage with expiry or a metrics system designed for cardinality control. Never use unbounded request identifiers as metric labels.

## 7. Interview questions

**Does Java guarantee objects are allocated on the heap?** The abstract runtime model describes heap allocation, but JIT optimisations may eliminate or scalar-replace allocations.

**What is the difference between stack overflow and heap exhaustion?** They concern different resource areas and commonly have different root causes.

**What is a memory leak in Java?** Unintended retention of objects that are no longer useful but remain reachable.

## 8. Practice

A service's heap usage rises steadily after each deployment and never returns to its previous baseline. Outline a diagnostic sequence using GC logs, heap dumps and JFR. State what evidence would distinguish high allocation rate from retained-object growth.

## Recap

Understand the runtime areas, but avoid assuming a simplistic physical layout. Diagnose the memory area and retained references before changing heap settings.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.