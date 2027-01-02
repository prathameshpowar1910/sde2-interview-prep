# Day 25 — API gateways, reverse proxies and load balancing

**Duration:** 23 minutes  
**Level:** Intermediate  
**Category:** HLD · Networking · Distributed systems

## Learning objectives

By the end of this lesson, you should be able to:

- Distinguish a reverse proxy, load balancer and API gateway, including where their responsibilities overlap.
- Design a request path from a public client to multiple service instances.
- Compare Layer 4 and Layer 7 load balancing and common routing algorithms.
- Explain health checks, readiness, connection draining, sticky sessions and service discovery.
- Design safe gateway timeouts, retries, rate limits, authentication boundaries and observability.

## Visual map

A gateway is an entry point and policy boundary; a load balancer distributes traffic across healthy instances; a reverse proxy forwards requests while hiding internal topology. These can be separate components or combined in one platform.

~~~mermaid
flowchart TD
    C[Client] --> E[Edge protection / CDN]
    E --> G[API gateway]
    G --> L[Load balancer / service discovery]
    L --> A[Service instance A]
    L --> B[Service instance B]
    L --> D[Service instance C]
    A --> DB[(Database)]
    B --> DB
    D --> DB
~~~

This is a logical view, not a required deployment topology. A managed gateway may already include reverse-proxy and load-balancing functions.

## 1. Production scenario

A payment platform exposes an API to merchants. Traffic arrives at one public hostname, but payment, customer, reporting and webhook functions run in separate services, each with multiple instances.

The system must:

- Route a request to the correct service.
- Distribute load across healthy instances.
- Reject unauthorised or abusive traffic.
- Avoid sending requests to instances that are starting or shutting down.
- Preserve request identity and trace context across hops.
- Fail predictably when a downstream service is slow or unavailable.

A single application instance is not a scalable or resilient entry point. The challenge is to introduce traffic-management layers without creating an opaque bottleneck or moving all business logic into the gateway.

## 2. Reverse proxy, load balancer and API gateway

These terms describe responsibilities, not always separate products.

| Component | Primary responsibility | Typical capabilities |
|---|---|---|
| Reverse proxy | Accept a client connection and forward the request to an upstream | TLS termination, routing, buffering, header handling |
| Load balancer | Distribute traffic across multiple targets | Health checks, algorithms, failover, connection draining |
| API gateway | Provide a managed API entry point and policy enforcement | Authentication integration, quotas, rate limits, routing, request/response policies |
| Service mesh data plane | Manage service-to-service traffic | mTLS, service routing, retries, telemetry, traffic policy |

A reverse proxy can be a load balancer. An API gateway usually includes reverse-proxy functionality and may distribute traffic itself or delegate that to another layer.

Do not confuse an API gateway with a service mesh. A gateway typically governs north-south traffic entering the platform; a mesh commonly governs east-west traffic between services. Real deployments can overlap.

## 3. Layer 4 and Layer 7 load balancing

**Layer 4** routing uses transport-level information such as IP addresses and ports. It can distribute TCP or UDP connections without interpreting HTTP paths or headers.

**Layer 7** routing understands application protocols such as HTTP. It can route based on host, path, method, headers or other request metadata.

| Dimension | Layer 4 | Layer 7 |
|---|---|---|
| Routing information | IP, port, transport connection | HTTP host, path, headers, method |
| Application awareness | Low | High |
| TLS handling | May pass through TLS | Often terminates TLS, depending on design |
| Routing flexibility | Connection-level | Request-level |
| Overhead | Usually lower | More processing and policy capability |
| Example | TCP traffic to a service pool | /payments to payment service, /reports to reporting service |

Layer 7 routing is useful for API platforms. Layer 4 routing can be a better fit for generic TCP services or when the proxy should not inspect application traffic.

## 4. Request routing and load distribution

A gateway can route by host or path:

~~~mermaid
flowchart TD
    R[Incoming HTTPS request] --> H{Host and path}
    H -->|api.example /payments| P[Payment service pool]
    H -->|api.example /customers| C[Customer service pool]
    H -->|api.example /reports| Q[Reporting service pool]
    P --> PH{Healthy target?}
    C --> CH{Healthy target?}
    Q --> QH{Healthy target?}
    PH -->|Yes| PI[Payment instance]
    CH -->|Yes| CI[Customer instance]
    QH -->|Yes| QI[Reporting instance]
~~~

A route should be explicit and predictable. Avoid broad fallback routes that accidentally expose internal services.

### Common load-balancing algorithms

- **Round robin:** rotate across targets. Simple, but assumes targets have broadly similar capacity and requests have similar cost.
- **Weighted round robin:** send a larger share to higher-capacity targets.
- **Least connections:** prefer targets with fewer active connections. Useful when connection duration varies, but active connection count may not represent CPU or request cost.
- **Least response time:** use observed latency as an input. Can overreact to short-lived noise if poorly tuned.
- **Consistent hashing:** map a key, such as a session or tenant, to a target with reduced remapping when pool membership changes.
- **Random / power of two choices:** choose one or two candidates randomly; often simple and effective at scale.

No algorithm is universally best. Measure request cost, connection duration, target capacity and failure behaviour.

## 5. Health checks, readiness and connection draining

A process being alive does not mean it can serve traffic.

- **Liveness:** should the process be restarted?
- **Readiness:** should the instance receive new requests?
- **Startup:** has initialisation completed enough for health checks to be meaningful?

A readiness endpoint should reflect whether the instance can safely accept the kind of traffic routed to it. It should not necessarily fail merely because an optional downstream dependency is temporarily unavailable; otherwise one dependency outage can remove every instance from service.

### Instance lifecycle

~~~mermaid
stateDiagram-v2
    [*] --> Starting
    Starting --> Ready: Startup complete
    Ready --> Draining: Deployment / scale-in
    Draining --> Stopped: In-flight requests finish
    Ready --> Unready: Cannot serve safely
    Unready --> Ready: Recovered and rechecked
    Unready --> Stopped: Restart / replacement
    Stopped --> [*]
~~~

When an instance is draining:

1. Mark it unready so new traffic stops arriving.
2. Allow a bounded period for in-flight requests to finish.
3. Close keep-alive connections or stop accepting new streams as appropriate.
4. Terminate after the grace period.

The grace period must align with the request deadline and platform termination settings. If it is too short, valid requests are cut off; if too long, deployments and scale-in become slow.

Health checks also need hysteresis: require a suitable number of consecutive successes or failures before changing target state, so a brief blip does not cause route flapping.

## 6. Gateway policy boundaries

An API gateway is a useful place for cross-cutting edge policies:

- TLS termination and certificate management.
- Authentication integration and coarse-grained route access.
- Rate limiting and request-size limits.
- Request correlation and trace propagation.
- Routing, version selection and controlled traffic splitting.
- Consistent error mapping and basic protocol validation.

It is usually a poor place for complex domain decisions such as whether a wallet can be debited, whether a payment can be captured, or how a ledger should be posted. Those rules belong in the owning service, close to its authoritative data and transaction boundary.

### Authentication and authorisation

A common design is:

1. The gateway validates an access token or delegates validation to an identity component.
2. It rejects requests that fail the platform's edge authentication policy.
3. It forwards trusted identity context to the service over an authenticated internal channel.
4. The service still enforces resource-level authorisation and business rules.

Do not trust arbitrary client-supplied identity headers such as X-User-Id. Strip or overwrite untrusted copies at the edge. Services should only trust identity assertions from an authenticated gateway or identity mechanism.

A gateway authentication check is not a substitute for checking whether the authenticated merchant may access the specific payment or customer record.

## 7. Rate limiting and quotas

A gateway can protect downstream services by enforcing request budgets.

Common algorithms:

| Algorithm | Behaviour | Trade-off |
|---|---|---|
| Fixed window | Count requests in a fixed time interval | Simple, but permits boundary bursts |
| Sliding log | Track exact request timestamps | Accurate, higher storage/work |
| Sliding counter | Approximate a rolling window | Lower overhead, approximate |
| Token bucket | Tokens refill at a configured rate; bursts consume accumulated tokens | Controls average rate while permitting bounded bursts |
| Leaky bucket | Smooths outgoing request rate | Smooth traffic, may add queueing delay |

For a merchant API, a token bucket might allow a sustained rate of 100 requests/second with a burst capacity of 200. These are example values, not universal defaults.

Rate limits may be scoped by API key, merchant, route, user or source network. Avoid relying only on IP address: many legitimate users may share an address, and attackers may use many addresses.

A distributed gateway fleet needs a shared or carefully partitioned quota strategy. A purely local counter can allow each gateway replica to independently grant the full quota.

If the quota store is unavailable, choose an explicit policy:
- **Fail open:** preserve availability but risk exceeding limits.
- **Fail closed:** protect downstream capacity but reject legitimate traffic.
- **Degraded local limit:** use a conservative local fallback with documented approximation.

The right choice depends on whether the limit protects cost, fairness, security or a hard downstream capacity boundary.

## 8. Timeouts, retries and request identity

A gateway adds another hop. Each hop must fit within the end-to-end deadline.

~~~text
Client deadline: 2,000 ms
  Gateway budget: 1,900 ms
    Upstream connect / pool: 200 ms
    Service processing:     1,300 ms
    Response transfer:       200 ms
    Safety margin:           200 ms
~~~

These are illustrative budget allocations. The gateway should not wait longer than the caller's deadline, and the service should propagate a smaller remaining deadline downstream.

Retries require special care:

- A connection failure before a request is sent may be safe to retry.
- A timeout after a request is sent can have an ambiguous outcome.
- Retrying a payment POST without an idempotency contract can duplicate a business operation.
- Retrying at both gateway and service layers can multiply attempts.

Use the idempotency contract from Day 01 for retryable payment commands. Avoid retries by default for non-idempotent operations. Apply bounded retries with backoff and jitter only where the operation and failure phase make them safe.

The gateway should preserve the idempotency key and request correlation context. It should not generate a new key for each retry.

## 9. Spring Boot and gateway example

A Spring Cloud Gateway route can forward a payment path to a logical service destination:

~~~yaml
spring:
  cloud:
    gateway:
      routes:
        - id: payment-service
          uri: lb://payment-service
          predicates:
            - Path=/api/payments/**
          filters:
            - StripPrefix=1
~~~

The logical URI uses service discovery and a load-balancer integration to select an instance. The discovery client and load-balancer implementation must be configured for the chosen platform.

The gateway route is not a replacement for application security. The payment service should still validate the authenticated principal, merchant ownership, payment state and idempotency contract.

For services behind a trusted reverse proxy, configure forwarded-header handling deliberately. Only trust forwarded host, scheme and client-address headers from known proxies. Blindly trusting headers from the public internet can enable spoofed client IPs, incorrect redirect URLs and host-header attacks.

## 10. Failure modes and edge cases

| Failure | User-visible effect | Design response |
|---|---|---|
| Gateway instance unavailable | Requests cannot enter | Multiple replicas, health checks and resilient edge routing |
| All targets marked unhealthy | Requests fail despite running instances | Check probe design, thresholds and dependency coupling |
| Stale service discovery | Requests routed to removed instance | Bounded cache TTL, deregistration and connection draining |
| Uneven request cost | Some instances overload | Weighted or adaptive routing; capacity-aware metrics |
| Rate-limit store unavailable | Quotas become uncertain | Explicit fail-open, fail-closed or degraded policy |
| Gateway retry after ambiguous POST | Duplicate business operation | Idempotency and operation-status lookup |
| Long-lived connection to draining instance | New requests still reach old target | Protocol-aware draining and bounded connection lifetime |
| Gateway trusts spoofed identity header | Cross-account data exposure | Strip untrusted headers and authenticate internal hops |
| Gateway becomes central bottleneck | Platform-wide latency and outage | Scale horizontally, isolate routes and monitor saturation |

## 11. Security, scalability and observability

### Security

- Terminate TLS only at trusted infrastructure and secure gateway-to-service traffic as required by the threat model.
- Validate hostnames and certificates; do not disable TLS verification.
- Strip untrusted identity and forwarding headers.
- Enforce request-size, content-type and method constraints.
- Keep secrets out of logs and traces.
- Use network policy so internal services are not accidentally exposed directly.
- Apply authentication at the edge and resource-level authorisation in the owning service.

### Scalability and reliability

- Run multiple gateway replicas across failure domains.
- Keep gateway filters stateless where possible.
- Use service discovery with bounded staleness.
- Configure connection pools and concurrency limits per upstream.
- Use bulkheads so a slow reporting service cannot exhaust capacity for payment routes.
- Drain instances during deployments and scale-in.
- Avoid making the gateway a synchronous dependency for internal service-to-service calls unless that is an intentional architecture decision.

### Observability

Measure by route and upstream:

- Request rate, error rate and p50/p95/p99 latency.
- Active connections, pending requests and connection-pool wait.
- Healthy versus unhealthy target count.
- Upstream timeout and connection-reset counts.
- Rate-limit decisions and quota-store latency.
- Retry count and retry amplification.
- Gateway CPU, memory and saturation.

Propagate trace context and a correlation ID. Avoid logging access tokens, full request bodies or sensitive payment data. Track the route and upstream service in metrics without creating unbounded cardinality from raw customer IDs.

## 12. Trade-offs and alternatives

| Design choice | Benefits | Costs / risks |
|---|---|---|
| Central API gateway | Consistent policy and routing | Shared bottleneck and larger blast radius |
| Per-service ingress | Independent scaling and ownership | Policy duplication and operational overhead |
| L4 load balancing | Efficient, protocol-agnostic | Limited request-aware routing |
| L7 load balancing | Rich routing and HTTP policy | More processing and configuration complexity |
| Sticky sessions | Can simplify stateful legacy workloads | Uneven load and reduced failover flexibility |
| Stateless services | Easy horizontal scaling | State must live in shared durable systems |
| Gateway retries | Can hide transient failures | Duplicate risk and retry amplification |
| Service mesh | Consistent service-to-service policy | More moving parts and operational complexity |

Prefer stateless services and externalised session state when practical. If sticky sessions are necessary, understand what happens when the selected instance disappears.

## 13. Common mistakes

1. Treating an API gateway, reverse proxy and load balancer as completely unrelated boxes.
2. Putting domain workflows and business rules in the gateway.
3. Using liveness as the only health check for traffic routing.
4. Trusting client-supplied identity or forwarding headers.
5. Enabling automatic retries for every HTTP method.
6. Configuring a distributed rate limit using independent local counters without understanding the resulting aggregate quota.
7. Terminating instances before in-flight requests can finish.
8. Routing by path without considering versioning, request size or downstream capacity.
9. Making every internal service call traverse a central gateway without a clear reason.

## 14. Interview questions

**Q1. What is the difference between a reverse proxy and an API gateway?**

A reverse proxy forwards client requests to upstream servers and commonly provides TLS termination, routing and connection handling. An API gateway is an API-focused entry point that typically adds policy capabilities such as authentication integration, quotas, rate limits, API version routing and request governance. An API gateway commonly uses reverse-proxy behaviour internally.

**Q2. When would you choose Layer 4 over Layer 7 load balancing?**

Choose Layer 4 when transport-level distribution is sufficient, protocol inspection is unnecessary, or generic TCP/UDP handling is required. Choose Layer 7 when routing depends on HTTP host, path, headers or method and when application-aware policies are useful. The trade-off is richer routing versus additional processing and configuration.

**Q3. Why is readiness different from liveness?**

Liveness answers whether the process should be restarted. Readiness answers whether it should receive new traffic. A process can be alive but not ready because it is still starting, draining or unable to serve safely. Conflating the two can cause unnecessary restarts or route traffic to unusable instances.

**Q4. Why can gateway retries be dangerous for payment APIs?**

A timeout does not prove that the service or provider did not process the request. Retrying a non-idempotent payment operation can create a duplicate. Preserve the same idempotency key, use bounded retries only under a defined contract, and provide status lookup or reconciliation for ambiguous outcomes.

**Q5. How would you prevent a gateway from becoming a single point of failure?**

Run multiple replicas across failure domains, keep the gateway stateless where possible, use resilient upstream discovery and edge routing, configure capacity and connection limits, and monitor saturation. Test failure of an entire replica or zone, not only individual request errors.

## 15. Hands-on exercise

Design the public entry layer for a platform with payment, customer and reporting services. Each service has three instances, and payment traffic is more latency-sensitive than reporting traffic.

1. Draw the request path from DNS resolution to the selected service instance.
2. Decide which functions belong at the edge, gateway, load balancer and service.
3. Choose an L4 or L7 strategy and explain the decision.
4. Define readiness and draining behaviour during a rolling deployment.
5. Design per-merchant rate limits and specify what happens if the shared quota store is unavailable.
6. Define a 2-second end-to-end deadline and allocate budgets across hops.
7. Explain how payment POST retries preserve idempotency.
8. Choose metrics and alerts that would reveal a saturated gateway or unhealthy upstream pool.

**Stretch:** A deployment removes one payment instance while it has long-lived HTTP/2 connections and in-flight requests. Describe how the gateway, service and deployment controller coordinate a graceful drain.

## Recap

- Reverse proxies forward requests; load balancers distribute traffic; API gateways add API-level policies. One platform can perform all three roles.
- L4 routing is transport-aware; L7 routing can inspect HTTP request attributes.
- Readiness controls traffic eligibility; liveness controls restart decisions.
- Connection draining prevents deployments from cutting off in-flight requests.
- Gateway authentication does not replace service-level resource authorisation.
- Rate limits need a deliberate distributed quota and outage policy.
- Retries must respect end-to-end deadlines and idempotency, especially for payment commands.
- Keep domain logic in domain services and make the gateway observable, horizontally scalable and as stateless as possible.

## Further reading

- [Spring Cloud Gateway reference](https://docs.spring.io/spring-cloud-gateway/reference/)
- [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)
- [Kubernetes Services and load balancing](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Envoy architecture overview](https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/arch_overview)
