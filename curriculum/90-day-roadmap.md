# FORGE 90-Day SDE-2 Backend Engineering Roadmap

> This is a structured learning map, not a rigid calendar. Treat each numbered day as one focused study unit and stretch the schedule when practice requires it.

## Programme goal

Prepare for SDE-2 backend interviews through a connected progression: Java and JVM fundamentals, Spring and databases, DSA, distributed systems, messaging, fintech, LLD, HLD and interview simulations.

## Curriculum principles

- Lessons include learning objectives, mental models, diagrams where useful, practical Java/SQL examples, failure modes, trade-offs, interview questions, an exercise and a recap.
- Practice is designed for reasoning and explanation; FORGE intentionally has no online code editor or code execution.
- Prefer realistic backend and fintech examples over disconnected trivia.
- Days 1–9 map to existing published lessons. Later days are planned content, not claims that those lessons already exist.
- Lesson quality and validation take precedence over publishing all content at once.

## Programme phases

| Days | Focus |
|---|---|
| 1–9 | Existing backend reliability and fintech foundations |
| 10–15 | Java language, OOP and core APIs |
| 16–21 | JVM, memory model and concurrency |
| 22–27 | Spring Boot engineering and testing |
| 28–33 | Databases, SQL and transactional correctness |
| 34–45 | DSA patterns and timed coding |
| 46–53 | Distributed systems fundamentals |
| 54–59 | Kafka, messaging and event-driven architecture |
| 60–66 | Fintech, payments and financial correctness |
| 67–72 | Low-Level Design |
| 73–78 | High-Level Design |
| 79–84 | Cloud, security and AI engineering |
| 85–90 | Interview simulations and readiness assessment |

## Day-by-day map

| Day | Track | Study unit | Type | Expected outcome |
|---:|---|---|---|---|
| 1 | Fintech & Payments | Payment idempotency: preventing duplicate operations under retries | Existing lesson | Design stable operation identity, deduplication and unknown-outcome handling. |
| 2 | Distributed Systems | Transactional outbox: reliable event publication without dual writes | Existing lesson | Explain atomic event intent, relay delivery and idempotent consumption. |
| 3 | Fintech & Payments | Double-entry ledgers: modelling money movement safely | Existing lesson | Model balanced postings, immutable journals and compensating corrections. |
| 4 | Fintech & Payments | Payment reconciliation: resolving mismatched and unknown outcomes | Existing lesson | Design matching, exception workflows and reconciliation evidence. |
| 5 | Databases & Concurrency | Concurrency control: preventing overselling and lost updates | Existing lesson | Protect invariants with atomic updates and appropriate locking. |
| 6 | Java & Spring | Spring transaction boundaries: making business operations atomic | Existing lesson | Explain proxies, propagation, rollback and remote-call boundaries. |
| 7 | Distributed Systems | Kafka consumer reliability: duplicates, ordering and replay | Existing lesson | Design deduplication, offset handling, ordering and replay. |
| 8 | Distributed Systems | Resilience engineering: timeouts, retries and circuit breakers | Existing lesson | Build bounded failure handling and dependency isolation. |
| 9 | Distributed Systems | Distributed caching: cache-aside, invalidation and stampede control | Existing lesson | Define freshness, invalidation, stampede protection and cache failure policy. |
| 10 | Java & Core CS | Java object model: classes, records, interfaces and composition | Lesson | Explain the concept, choose the right abstraction and defend complexity or maintainability trade-offs. |
| 11 | Java & Core CS | OOP, SOLID and dependency inversion in production code | Lesson | Explain the concept, choose the right abstraction and defend complexity or maintainability trade-offs. |
| 12 | Java & Core CS | Collections framework: hash maps, sets, queues and complexity | Lesson | Explain the concept, choose the right abstraction and defend complexity or maintainability trade-offs. |
| 13 | Java & Core CS | Generics, immutability, equals and hashCode contracts | Lesson | Explain the concept, choose the right abstraction and defend complexity or maintainability trade-offs. |
| 14 | Java & Core CS | Exceptions, resource management and modern Java features | Lesson | Explain the concept, choose the right abstraction and defend complexity or maintainability trade-offs. |
| 15 | Java & Core CS | Java API design: streams, Optional and functional interfaces | Lesson | Explain the concept, choose the right abstraction and defend complexity or maintainability trade-offs. |
| 16 | JVM & Concurrency | JVM memory model: heap, stack, metaspace and object lifecycle | Lesson | Reason about runtime behaviour, memory visibility, contention and safe concurrent execution. |
| 17 | JVM & Concurrency | Garbage collection: generations, pauses and memory pressure | Lesson | Reason about runtime behaviour, memory visibility, contention and safe concurrent execution. |
| 18 | JVM & Concurrency | Java Memory Model: visibility, happens-before and safe publication | Lesson | Reason about runtime behaviour, memory visibility, contention and safe concurrent execution. |
| 19 | JVM & Concurrency | Threads, executors, futures and bounded task execution | Lesson | Reason about runtime behaviour, memory visibility, contention and safe concurrent execution. |
| 20 | JVM & Concurrency | Synchronization, locks, atomics and concurrent collections | Lesson | Reason about runtime behaviour, memory visibility, contention and safe concurrent execution. |
| 21 | JVM & Concurrency | CompletableFuture and asynchronous composition | Lesson | Reason about runtime behaviour, memory visibility, contention and safe concurrent execution. |
| 22 | Java & Spring | Spring container: beans, scopes, lifecycle and dependency injection | Lesson | Trace framework behaviour and build secure, testable service boundaries. |
| 23 | Java & Spring | Spring Boot auto-configuration and conditional beans | Lesson | Trace framework behaviour and build secure, testable service boundaries. |
| 24 | Java & Spring | Spring MVC request lifecycle, filters, interceptors and validation | Lesson | Trace framework behaviour and build secure, testable service boundaries. |
| 25 | Java & Spring | Spring Data, persistence context and Hibernate fundamentals | Lesson | Trace framework behaviour and build secure, testable service boundaries. |
| 26 | Java & Spring | Spring Security: authentication, authorization and service boundaries | Lesson | Trace framework behaviour and build secure, testable service boundaries. |
| 27 | Java & Spring | Testing Spring services: unit, slice, integration and contract tests | Lesson | Trace framework behaviour and build secure, testable service boundaries. |
| 28 | Databases | Relational modelling, keys, constraints and normalization | Lesson | Model durable data, write correct SQL and protect transactional invariants. |
| 29 | Databases | SQL joins, aggregation, subqueries and window functions | Lesson | Model durable data, write correct SQL and protect transactional invariants. |
| 30 | Databases | Indexes, query plans, selectivity and composite index design | Lesson | Model durable data, write correct SQL and protect transactional invariants. |
| 31 | Databases | Transactions, isolation levels, MVCC and anomalies | Lesson | Model durable data, write correct SQL and protect transactional invariants. |
| 32 | Databases | Locking, deadlocks, optimistic concurrency and retry safety | Lesson | Model durable data, write correct SQL and protect transactional invariants. |
| 33 | Databases | PostgreSQL operations: connection pools, vacuum and migrations | Lesson | Model durable data, write correct SQL and protect transactional invariants. |
| 34 | DSA | Arrays, strings, hashing and prefix sums | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 35 | DSA | Two pointers, sliding windows and monotonic techniques | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 36 | DSA | Stacks, queues, heaps and interval problems | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 37 | DSA | Binary search, sorting and selection | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 38 | DSA | Linked lists, recursion and backtracking | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 39 | DSA | Trees, BSTs, traversals and lowest common ancestor | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 40 | DSA | Graphs: BFS, DFS, topological sort and connected components | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 41 | DSA | Shortest paths, union-find and minimum spanning trees | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 42 | DSA | Dynamic programming: state, transitions and memoization | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 43 | DSA | Greedy algorithms, tries and bit manipulation | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 44 | DSA | Timed DSA practice: arrays, trees and heaps | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 45 | DSA | Full timed coding round and DSA checkpoint | Lesson / practice | Recognise the pattern, state the invariant and explain time and space complexity. |
| 46 | Distributed Systems | Distributed systems fundamentals: partial failure and time | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 47 | Distributed Systems | Consistency models, replication and quorum reasoning | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 48 | Distributed Systems | Partitioning, sharding, routing and rebalancing | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 49 | Distributed Systems | Service discovery, API gateways and service communication | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 50 | Distributed Systems | Distributed transactions, sagas and compensating actions | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 51 | Distributed Systems | Microservice boundaries, data ownership and API evolution | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 52 | Distributed Systems | Resilient order workflow applied design | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 53 | Distributed Systems | Distributed systems checkpoint | Lesson | Reason about partial failure, consistency, ownership and recovery. |
| 54 | Messaging | Kafka architecture: topics, partitions, brokers and replication | Lesson | Design event flows with explicit delivery, ordering, retry and replay semantics. |
| 55 | Messaging | Kafka producers: acknowledgements, idempotence and transactions | Lesson | Design event flows with explicit delivery, ordering, retry and replay semantics. |
| 56 | Messaging | Consumer groups, rebalances, offsets and delivery semantics | Lesson | Design event flows with explicit delivery, ordering, retry and replay semantics. |
| 57 | Messaging | Event schema evolution, compatibility and contract governance | Lesson | Design event flows with explicit delivery, ordering, retry and replay semantics. |
| 58 | Messaging | Retry topics, dead-letter queues, poison events and replay | Lesson | Design event flows with explicit delivery, ordering, retry and replay semantics. |
| 59 | Messaging | Outbox CDC, Debezium and event-driven integration | Lesson | Design event flows with explicit delivery, ordering, retry and replay semantics. |
| 60 | Fintech & Payments | Payment lifecycle: authorization, capture, refund and reversal | Lesson | Explain financial state transitions, auditability and money-movement invariants. |
| 61 | Fintech & Payments | Provider integration, webhooks and signature verification | Lesson | Explain financial state transitions, auditability and money-movement invariants. |
| 62 | Fintech & Payments | Ledger architecture: balances, journal entries and auditability | Lesson | Explain financial state transitions, auditability and money-movement invariants. |
| 63 | Fintech & Payments | Settlement, clearing, reconciliation and exception operations | Lesson | Explain financial state transitions, auditability and money-movement invariants. |
| 64 | Fintech & Payments | Multi-currency, precision, rounding and FX considerations | Lesson | Explain financial state transitions, auditability and money-movement invariants. |
| 65 | Fintech & Payments | Risk controls, limits, fraud signals and operational safeguards | Lesson | Explain financial state transitions, auditability and money-movement invariants. |
| 66 | Fintech & Payments | Reliable payment platform applied design | Lesson | Explain financial state transitions, auditability and money-movement invariants. |
| 67 | Low-Level Design | LLD foundations: requirements, entities, value objects and invariants | Lesson | Produce cohesive object models and justify responsibility and extension boundaries. |
| 68 | Low-Level Design | UML, class relationships and interface design | Lesson | Produce cohesive object models and justify responsibility and extension boundaries. |
| 69 | Low-Level Design | Patterns: strategy, factory, adapter, decorator and observer | Lesson | Produce cohesive object models and justify responsibility and extension boundaries. |
| 70 | Low-Level Design | LLD concurrency: thread safety and resource lifecycle | Lesson | Produce cohesive object models and justify responsibility and extension boundaries. |
| 71 | Low-Level Design | Case study: parking lot and extensible pricing | Lesson | Produce cohesive object models and justify responsibility and extension boundaries. |
| 72 | Low-Level Design | Case study: booking and double-booking prevention | Lesson | Produce cohesive object models and justify responsibility and extension boundaries. |
| 73 | High-Level Design | HLD interview framework: requirements, APIs and capacity estimates | Design case study | Translate requirements into scalable architecture and explain trade-offs. |
| 74 | High-Level Design | URL shortener: key generation, storage, caching and analytics | Design case study | Translate requirements into scalable architecture and explain trade-offs. |
| 75 | High-Level Design | Rate limiter: algorithms, distributed state and fairness | Design case study | Translate requirements into scalable architecture and explain trade-offs. |
| 76 | High-Level Design | News feed: fan-out, ranking, pagination and consistency | Design case study | Translate requirements into scalable architecture and explain trade-offs. |
| 77 | High-Level Design | Notification platform: queues, preferences and delivery guarantees | Design case study | Translate requirements into scalable architecture and explain trade-offs. |
| 78 | High-Level Design | File storage: upload, metadata, CDN and lifecycle | Design case study | Translate requirements into scalable architecture and explain trade-offs. |
| 79 | Cloud, Security & AI | Cloud fundamentals: containers, deployment and autoscaling | Lesson | Design production-ready systems with observability, security and operational controls. |
| 80 | Cloud, Security & AI | Observability: logs, metrics, traces, SLOs and alert design | Lesson | Design production-ready systems with observability, security and operational controls. |
| 81 | Cloud, Security & AI | Security foundations: secrets, encryption, least privilege and audit | Lesson | Design production-ready systems with observability, security and operational controls. |
| 82 | Cloud, Security & AI | Performance engineering: profiling, load tests and capacity planning | Lesson | Design production-ready systems with observability, security and operational controls. |
| 83 | Cloud, Security & AI | AI/LLM engineering: embeddings, retrieval and RAG architecture | Lesson | Design production-ready systems with observability, security and operational controls. |
| 84 | Cloud, Security & AI | AI system reliability: prompt injection, evaluation and observability | Lesson | Design production-ready systems with observability, security and operational controls. |
| 85 | Interview Readiness | Timed DSA and Java coding interview | Mock interview / assessment | Communicate a complete solution clearly under interview constraints. |
| 86 | Interview Readiness | Backend deep dive: Java, Spring and databases | Mock interview / assessment | Communicate a complete solution clearly under interview constraints. |
| 87 | Interview Readiness | System design interview: payments or order platform | Mock interview / assessment | Communicate a complete solution clearly under interview constraints. |
| 88 | Interview Readiness | LLD interview: domain model and concurrency | Mock interview / assessment | Communicate a complete solution clearly under interview constraints. |
| 89 | Interview Readiness | Project deep dive: architecture, incidents and measurable impact | Mock interview / assessment | Communicate a complete solution clearly under interview constraints. |
| 90 | Interview Readiness | Final readiness assessment and personalised revision plan | Mock interview / assessment | Communicate a complete solution clearly under interview constraints. |

## Publishing sequence

1. Preserve the existing nine lessons and their slugs.
2. Build the next batch around Java core, OOP, collections and JVM fundamentals.
3. Add practice exercises alongside lessons rather than postponing practice.
4. Continue with Spring and database lessons, then DSA and distributed systems.
5. Add messaging and fintech lessons with failure scenarios and operational trade-offs.
6. Build LLD and HLD case studies with explicit evaluation rubrics.
7. Finish with production engineering and interview simulations.
8. Validate every catalogue update and smoke-test the learner flow after each batch.

## Definition of done for each lesson

- Clear learning objectives and prerequisites.
- Accurate, interview-level explanation with no unexplained jargon.
- Practical Java, SQL or architecture example where relevant.
- A diagram for concepts that benefit from visual explanation.
- Failure modes, edge cases and production considerations.
- Trade-off discussion and common interviewer follow-ups.
- Hands-on exercise and concise recap.
- Consistency with adjacent lessons and the practice catalogue.

## Scope boundaries

No online code editor, code execution, paid AI API dependency or new backend schema is introduced by this roadmap. The existing static-site and progress-storage architecture remains the baseline.
