# Day 24 — DNS, TCP, TLS and HTTP: what really happens during a backend request

## Learning objectives

By the end of this lesson, you should be able to:

- Trace an outbound HTTP request from hostname resolution through TCP, TLS and HTTP.
- Distinguish DNS, connection, TLS-handshake, request and response latency.
- Explain keep-alive, connection pooling, HTTP/2 multiplexing and why connection reuse matters.
- Diagnose common production failures such as DNS errors, connection timeouts, TLS failures, connection resets and slow responses.
- Configure a bounded outbound HTTP client in a Java/Spring service without confusing a timeout with an end-to-end deadline.

## Visual map

1. **Request path:** DNS → TCP → TLS → HTTP request/response.
2. **Connection reuse:** a pool avoids repeating expensive setup for every request.
3. **Failure diagnosis:** classify the failing phase before changing timeouts or retry policies.

A useful mental model: HTTP describes the application conversation; TCP (or QUIC for HTTP/3) transports bytes; TLS protects the connection; DNS helps find the destination.

## 1. Production scenario: a slow payment-provider call

Your payment API receives a capture request. The application validates it, updates its own state, and calls an external payment provider. A normal call takes 180 ms. Suddenly, p99 latency rises to 4 seconds and some requests fail.

The first instinct might be to increase the HTTP read timeout. That can make the symptom less visible while making resource exhaustion worse. Instead, ask where the time is being spent:

- Did hostname resolution stall or fail?
- Did the client establish a new TCP connection?
- Did the TLS handshake complete?
- Was the request sent, but the provider took a long time to respond?
- Was a response received but the application was waiting for a connection from its own pool?

Those are different failure modes and require different fixes.

## 2. The complete request path

When a client calls `https://api.provider.example/v1/captures`, it needs an IP address, a transport connection, a secure session and then an HTTP exchange.

### Visual 1 — one new HTTPS connection

```mermaid
sequenceDiagram
    participant App as Payment service
    participant DNS as DNS resolver
    participant Server as Provider endpoint

    App->>DNS: Resolve api.provider.example
    DNS-->>App: IP address(es)
    App->>Server: TCP SYN
    Server-->>App: SYN-ACK
    App->>Server: ACK
    Note over App,Server: TCP connection established
    App->>Server: TLS ClientHello
    Server-->>App: TLS ServerHello + certificate
    App->>Server: Verify certificate; finish handshake
    Note over App,Server: Encrypted channel established
    App->>Server: HTTP request
    Server-->>App: HTTP response
```

The diagram is deliberately simplified: TLS 1.3 can complete its handshake in one round trip after TCP, and implementations may combine or optimise messages. The important point is that DNS, transport setup, TLS and HTTP are separate phases.

### 2.1 DNS: turning a name into an address

Applications usually connect to a hostname, not a hard-coded IP. DNS resolution can involve:

1. A local cache or operating-system resolver.
2. A configured recursive resolver.
3. Cached records or queries to authoritative DNS servers.
4. One or more A (IPv4) or AAAA (IPv6) records returned to the client.

DNS answers have a TTL, which tells caches how long the answer may be retained. A TTL is not a promise that every client will refresh at precisely the same instant. JVM and operating-system caching behaviour also matters.

**Production implications**

- A DNS failure can prevent a connection before TCP begins.
- A hostname may resolve to multiple addresses; client behaviour when one address is unhealthy depends on the resolver and HTTP client.
- A deployment or provider failover may change DNS answers. Long-lived connections can continue using an already established route even after DNS changes.
- Do not put IP addresses into application configuration as a casual workaround: this can bypass provider routing, load balancing or failover.

For Java services, understand the DNS caching behaviour of the runtime and the HTTP client in use. If an endpoint changes IPs, investigate resolver caching and connection lifetime together—not DNS TTL in isolation.

### 2.2 TCP: reliable, ordered byte delivery

TCP establishes a connection using a handshake and provides a reliable, ordered byte stream. It does not understand HTTP requests, JSON or payment IDs.

The handshake is commonly described as:

```text
Client                         Server
  | -------- SYN ------------> |
  | <------ SYN + ACK -------- |
  | -------- ACK ------------> |
  |                             |
  |       TCP established      |
```

TCP handles retransmission, sequencing, flow control and congestion control. These mechanisms are valuable, but they have costs:

- Packet loss can delay delivery while TCP recovers.
- Congestion can reduce throughput.
- A connection can be reset or closed by either side or by an intermediary.
- A successful TCP connection does not prove that the application is healthy.

**Connection timeout** usually bounds how long the client waits to establish a connection. It does not bound the complete HTTP operation.

### 2.3 TLS: confidentiality, integrity and peer authentication

HTTPS is HTTP carried over TLS. TLS protects data in transit and authenticates the server through certificate validation.

During a TLS handshake, the peers negotiate protocol parameters and cryptographic keys. The client validates the server certificate chain, hostname and validity according to its trust configuration.

Common TLS failures include:

- Certificate expired or not yet valid.
- Hostname does not match the certificate.
- Missing or untrusted certificate authority.
- Unsupported protocol or cipher configuration.
- Mutual TLS is required but the client certificate is missing or invalid.
- A proxy or TLS-inspection device changes the trust path.

**Never “fix” a certificate error by disabling certificate or hostname verification in production.** Diagnose the trust chain, hostname, certificate rotation and mutual-TLS configuration instead.

TLS session resumption can reduce the cost of establishing later secure connections. It is not the same thing as reusing an existing TCP connection.

### 2.4 HTTP: the application request

Once the secure channel is ready, the client sends an HTTP request containing a method, path, headers and possibly a body. The server returns a status code, headers and possibly a body.

For example:

```http
POST /v1/captures HTTP/1.1
Host: api.provider.example
Content-Type: application/json
Authorization: Bearer <token>
Idempotency-Key: capture-8f2d...

{"paymentReference":"pay_123","amountMinor":2500,"currency":"INR"}
```

The status code is not the entire business outcome. A timeout after sending a capture request can leave the caller uncertain whether the provider processed it. The caller must use the provider's idempotency contract, status lookup and reconciliation process rather than blindly creating a new capture.

## 3. Keep-alive and connection pooling

Creating a new connection for every request repeats DNS lookup (unless cached), TCP setup and TLS setup. Under load, this adds latency and consumes sockets and CPU.

HTTP/1.1 supports persistent connections by default unless closed by either side. A client connection pool can reuse established connections for later requests to the same origin.

### Visual 2 — without and with a pool

```text
No reuse:
Request 1: DNS → TCP → TLS → HTTP → close
Request 2: DNS → TCP → TLS → HTTP → close
Request 3: DNS → TCP → TLS → HTTP → close

With a pool:
Pool:      DNS → TCP → TLS
Request 1:                 HTTP
Request 2:                 HTTP
Request 3:                 HTTP
```

A pool is a capacity-control mechanism, not merely a speed optimisation.

Important settings and concepts:

| Setting | What it controls | Risk if misconfigured |
|---|---|---|
| Maximum connections | Concurrent connections available to an origin or pool | Too low: queueing; too high: excess sockets and provider pressure |
| Pending-acquire timeout | How long a request waits for a pool connection | Requests can pile up behind a saturated pool |
| Connection idle time | How long an unused connection may remain reusable | Stale connections may be handed out |
| Connection maximum lifetime | Maximum age before a connection is retired | Very long-lived connections may outlast DNS or infrastructure changes |
| Connect timeout | Time allowed to establish a connection | Slow or unreachable endpoints consume request time |
| Response/read timeout | Bounds a particular response/read wait, depending on client semantics | Does not necessarily bound the entire business operation |

The exact names and semantics differ between Java HTTP clients. Read the documentation for the client actually used; do not assume a setting called “read timeout” means the same thing everywhere.

### HTTP/2 and HTTP/3

- **HTTP/1.1:** persistent connections can be reused, but concurrent requests often need multiple connections to avoid request-level blocking.
- **HTTP/2:** multiplexes multiple streams over one TCP connection. This reduces connection count and improves utilisation, but packet loss on the TCP connection can still delay all streams on it.
- **HTTP/3:** uses QUIC over UDP and supports independent stream delivery, reducing TCP-level head-of-line blocking between streams. It still needs careful connection and timeout management.

Protocol support is negotiated and depends on both client and server. Do not assume that enabling HTTP/2 in a client means every request will use it.

## 4. Timeouts: use a budget, not one magic number

A production outbound call can spend time in several places:

```text
Total operation budget
  ├── pool acquisition
  ├── DNS resolution
  ├── TCP connection
  ├── TLS handshake
  ├── request write
  ├── provider processing / response wait
  └── response read + application processing
```

Some clients do not expose every phase as an independent timeout. Some timeout values apply only to one stage. Your service should still enforce an overall deadline for the business operation.

Example budget (illustrative, not a universal recommendation):

| Phase | Example allocation |
|---|---:|
| Pool acquisition | 40 ms |
| Connect (including relevant setup) | 300 ms |
| Provider response | 900 ms |
| Parsing and local handling | 100 ms |
| Safety margin | 160 ms |
| **Total** | **1,500 ms** |

The allocations must be derived from the endpoint's SLO, dependency latency distribution, caller deadline and retry policy. If the upstream caller has only 1 second remaining, a downstream call should not start with a fresh 1.5-second budget.

### Deadline propagation

Pass the remaining time budget through the call chain. Before starting a new attempt, calculate the remaining deadline. Stop when there is insufficient time to complete useful work.

A retry is not free. It consumes more time and may increase load on an unhealthy dependency. For a state-changing payment operation, retry only when the operation is safe under the provider's idempotency contract and the failure classification permits it.

### Visual 3 — classify before acting

```mermaid
flowchart TD
    A[Outbound request is slow or failing] --> B{Where did it fail?}
    B -->|Pool wait| C[Inspect pool capacity and pending queue]
    B -->|DNS| D[Inspect resolver, cache and hostname]
    B -->|TCP connect| E[Inspect routing, firewall and endpoint health]
    B -->|TLS handshake| F[Inspect certificates, trust and protocol]
    B -->|Response wait| G[Inspect provider latency and request outcome]
    B -->|Read/reset after send| H[Determine whether the operation may have completed]
    H --> I[Use idempotency, status lookup and reconciliation]
```

This is the operational habit interviewers want: locate the phase, gather evidence, then choose a fix.

## 5. Java examples

### 5.1 Java HttpClient with explicit connection and request timeouts

The JDK HTTP client supports connection timeout on the client and request timeout on an individual request. The following is a small illustrative example:

```java
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

public final class ProviderClient {
    private final HttpClient client;

    public ProviderClient() {
        this.client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(300))
                .version(HttpClient.Version.HTTP_2)
                .build();
    }

    public String fetchPayment(String paymentId) throws Exception {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(
                        "https://api.provider.example/v1/payments/" + paymentId))
                .timeout(Duration.ofMillis(900))
                .header("Accept", "application/json")
                .GET()
                .build();

        HttpResponse<String> response = client.send(
                request, HttpResponse.BodyHandlers.ofString());

        if (response.statusCode() / 100 != 2) {
            throw new IllegalStateException(
                    "Provider returned HTTP " + response.statusCode());
        }
        return response.body();
    }
}
```

Notes:

- Reuse the `HttpClient`; do not construct one for every request.
- The request timeout is not a complete application deadline covering every action performed before and after this call.
- Production code should use a typed response, bounded response-body handling, safe error mapping and structured telemetry.
- Never log bearer tokens, payment credentials or sensitive response bodies.
- Use a URI builder or safe path encoding for variable path segments; do not concatenate untrusted input into URLs.

### 5.2 Spring service boundary

Keep transport concerns in an adapter/client and business decisions in the service layer:

```java
public interface PaymentProvider {
    ProviderPaymentStatus getStatus(String providerReference);
}

@Service
public class PaymentStatusService {
    private final PaymentProvider provider;

    public PaymentStatusService(PaymentProvider provider) {
        this.provider = provider;
    }

    public PaymentStatus refresh(String providerReference) {
        ProviderPaymentStatus result = provider.getStatus(providerReference);
        return mapToDomainStatus(result);
    }

    private PaymentStatus mapToDomainStatus(ProviderPaymentStatus result) {
        // Map provider-specific values into a stable domain model.
        return PaymentStatus.fromProviderCode(result.statusCode());
    }
}
```

The adapter owns the HTTP client, pool, TLS configuration, timeout policy and provider-specific error mapping. This makes it possible to test the service without a network and to replace a provider without spreading HTTP details throughout the domain.

In Spring, choose one HTTP client stack deliberately (for example, RestClient backed by an appropriate request factory, or WebClient for reactive/non-blocking flows). Configure its underlying connection provider and timeouts explicitly. Do not mix blocking calls into a reactive event loop.

## 6. Failure modes and safe handling

| Symptom | Likely phase | Useful evidence | Safer response |
|---|---|---|---|
| Unknown host / name resolution error | DNS | Resolver errors, DNS latency, returned records | Check resolver and hostname; do not hard-code an IP as a permanent fix |
| Connect timeout | TCP / route | Connect latency, destination health, network path | Check routing, firewall, endpoint availability and connection capacity |
| TLS handshake exception | TLS | Certificate chain, hostname, expiry, protocol negotiation | Repair trust/certificate configuration |
| Connection reset | Transport or intermediary | Reset counts, proxy/load-balancer logs, timing | Determine whether request bytes were sent and whether the operation may have completed |
| Pool-acquire timeout | Local client pool | Active/idle/pending counts, lease duration | Investigate leaks, slow downstream calls and pool sizing |
| HTTP 429 | Application / rate limit | Provider response headers and rate-limit metrics | Respect provider policy; bounded backoff with jitter where allowed |
| HTTP 5xx | Provider application | Provider latency/error rate and request correlation ID | Retry only if safe and within deadline |
| Client timeout after request send | Ambiguous outcome | Provider status lookup, idempotency key, webhook/reconciliation | Treat outcome as unknown until resolved; do not blindly submit a new operation |

### The ambiguous-outcome rule

Suppose the client sends a capture request. The provider processes it, but the response is lost. The client times out.

The timeout tells you that the client did not receive a response within its deadline. It does **not** tell you that the provider did not process the request.

For a payment operation:

1. Reuse the same idempotency key for a retry if the provider contract supports it.
2. Query the provider using a stable reference when possible.
3. Process provider webhooks idempotently.
4. Reconcile unresolved outcomes.
5. Keep an explicit UNKNOWN/PENDING state rather than inventing success or failure.

This connects networking fundamentals directly to payment correctness.

## 7. Observability: measure each boundary

Instrument outbound calls with low-cardinality dimensions such as dependency name, operation, HTTP method, status class and error category. Avoid putting raw URLs with identifiers, customer data or payment references into metric labels.

Useful measurements:

- Request count and error rate by dependency and operation.
- End-to-end client duration, including p50, p95 and p99.
- Pool acquisition wait and pending-acquire count.
- Connection establishment and TLS handshake duration where available.
- DNS resolution failures and latency where observable.
- Response status classes and timeout/reset categories.
- Active, idle and maximum connections.
- Retry count and remaining deadline at each attempt.

Use distributed tracing to separate local queueing, DNS/connection setup, remote service time and local response processing. Propagate trace context only to trusted destinations and follow data-minimisation rules.

A useful alert is based on user impact and sustained symptoms—for example, provider-call error rate or p99 latency breaching its SLO—not on one isolated timeout.

## 8. Security and reliability checklist

- Validate TLS certificates and hostnames; never disable verification to suppress errors.
- Store credentials in a secrets manager and rotate them safely.
- Use least-privilege provider credentials and mutual TLS only where required.
- Redact authorisation headers, secrets and sensitive payloads from logs.
- Bound connection pools, pending queues, response sizes and total deadlines.
- Reuse clients and connections; close resources owned by the application at shutdown.
- Use retries only for classified transient failures and safe operations.
- Add jitter and a retry budget to avoid synchronised retry storms.
- Apply circuit breakers and bulkheads where they protect the wider service.
- Keep provider idempotency, webhooks and reconciliation in the business correctness design.

## 9. Trade-offs and alternatives

| Choice | Benefits | Costs / caveats |
|---|---|---|
| New connection per request | Simple lifecycle | More latency, handshakes, sockets and CPU |
| Persistent pooled connections | Lower setup overhead and better throughput | Requires pool sizing, idle/lifetime policy and stale-connection handling |
| HTTP/2 multiplexing | Better concurrent use of fewer connections | TCP packet loss can affect multiple streams; server/client support required |
| Blocking client | Straightforward control flow and debugging | Threads are occupied while waiting; bound concurrency carefully |
| Non-blocking client | Handles many concurrent waits with fewer threads | More complex cancellation, backpressure and context propagation |
| Longer timeout | May tolerate slow dependencies | Occupies resources longer and can amplify queueing |
| Aggressive retries | May recover transient failures | Can overload dependencies and duplicate side effects |

There is no universally best client or protocol. Choose based on concurrency, latency targets, dependency behaviour, operational maturity and the semantics of the operation.

## 10. Common interview mistakes

1. Saying “HTTPS is a protocol on top of TCP” without explaining TLS's role.
2. Treating a connect timeout, read timeout and total deadline as interchangeable.
3. Assuming a timeout means the remote operation failed.
4. Assuming HTTP/2 eliminates all head-of-line blocking.
5. Increasing connection-pool size without measuring pool wait, downstream capacity or concurrency.
6. Retrying every 5xx, timeout or connection reset without considering idempotency.
7. Disabling certificate verification to get past a TLS error.
8. Logging full request/response payloads while debugging a payment integration.

## 11. SDE-2 interview questions with answer outlines

### Q1. Walk me through what happens when a Java service calls an HTTPS endpoint.

**Strong answer:** The client resolves the hostname, selects an address, establishes a transport connection, negotiates TLS and validates the server identity, then sends the HTTP request and reads the response. Mention caching, connection reuse and that the exact sequence differs with HTTP/2, TLS resumption and HTTP/3.

### Q2. Why use a connection pool if TCP is reliable?

**Strong answer:** Reliability is not the same as low setup cost. Reusing connections avoids repeated TCP/TLS setup, reduces latency and resource churn, and bounds concurrent connections. Discuss max connections, pending acquisition, idle timeout, max lifetime and pool saturation metrics.

### Q3. A provider call times out. Can you safely retry?

**Strong answer:** First classify the phase and whether the request may have reached the provider. For a state-changing operation, reuse the same provider-supported idempotency key, query status where possible, and reconcile ambiguous outcomes. A timeout is lack of a timely response, not proof of non-execution.

### Q4. HTTP/2 uses one connection for multiple requests. Does that mean one slow stream blocks all others?

**Strong answer:** HTTP/2 multiplexes streams, so application-level requests can progress concurrently. However, streams share one TCP connection; packet loss can delay delivery of later bytes for multiple streams because TCP provides ordered delivery. HTTP/3 uses QUIC streams to reduce this cross-stream transport blocking.

### Q5. p99 latency increased, but provider processing time is unchanged. What would you investigate?

**Strong answer:** Break down client-side time: pool acquisition, DNS, connect, TLS, request write, response wait and local parsing. Inspect pool saturation, connection churn, DNS changes, stale connections, TLS handshakes, thread/queue pressure and recent network/proxy changes. Avoid changing timeouts before locating the delay.

## 12. Hands-on exercise

You own a Spring Boot service that calls a provider to retrieve payment status and to submit captures.

1. Draw the phases from hostname resolution to HTTP response.
2. Define a total 1.5-second deadline and allocate budgets to pool wait, connection setup, provider response and local processing. Explain your assumptions.
3. Design pool limits and connection retirement policy. Identify the metrics needed to tune them.
4. A capture request times out after being sent. Write the state transitions and recovery steps that prevent a duplicate capture.
5. Propose a dashboard that distinguishes pool saturation, DNS errors, TLS failures, provider 5xx responses and ambiguous timeouts.

**Stretch:** Explain how your design changes if the provider supports HTTP/2, mutual TLS and a documented idempotency-key contract.

## 13. Recap

- DNS locates the destination; TCP provides reliable ordered transport; TLS secures and authenticates the channel; HTTP carries the application request.
- Connection reuse avoids repeated setup, while a pool also limits concurrency and creates a queue that must be observed.
- HTTP/2 multiplexes streams over TCP; HTTP/3 uses QUIC to reduce transport-level cross-stream blocking.
- A timeout applies to a particular phase unless the client explicitly enforces a broader deadline.
- Diagnose the failing phase before tuning. For state-changing payment calls, a timeout can mean UNKNOWN—not failed—so idempotency and reconciliation remain essential.

## Further reading

- [RFC 9110 — HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
- [RFC 9113 — HTTP/2](https://www.rfc-editor.org/rfc/rfc9113)
- [RFC 9114 — HTTP/3](https://www.rfc-editor.org/rfc/rfc9114)
- [RFC 9293 — Transmission Control Protocol (TCP)](https://www.rfc-editor.org/rfc/rfc9293)
- [RFC 8446 — TLS 1.3](https://www.rfc-editor.org/rfc/rfc8446)
- [Java 21 HttpClient API](https://docs.oracle.com/en/java/javase/21/docs/api/java.net.http/java/net/http/HttpClient.html)
- [Spring Framework — REST Clients](https://docs.spring.io/spring-framework/reference/integration/rest-clients.html)
