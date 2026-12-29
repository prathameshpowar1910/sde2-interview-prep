# Resilience engineering: timeouts, retries and circuit breakers

> **Interview objective:** Explain how to protect a service from slow or failing dependencies without amplifying an outage.

## 1. Start with the failure mode

A dependency can fail fast, return errors, become slow, or accept a request while its response is lost. Slow dependencies are especially dangerous because they consume threads, connections and queue capacity while callers wait.

```mermaid
flowchart TD
 A[Incoming request] --> B[Bounded concurrency]
 B --> C[Timeout budget]
 C --> D{Dependency healthy?}
 D -->|Yes| E[Return result]
 D -->|No| F[Fail fast or fallback]
 C --> G[Retry only if safe]
 G --> H[Backoff + jitter]
 H --> D
```

## 2. Timeouts are capacity controls

Set explicit connection, request and overall deadlines. A caller's timeout budget should include queueing, connection establishment and response processing. Avoid retrying beyond the caller's remaining deadline.

A timeout does not prove the remote operation did not happen. For side-effecting requests, use idempotency keys and explicit unknown-outcome handling.

## 3. Retry only when it is safe and useful

Retries are appropriate for transient failures such as selected network errors, throttling and some server errors. They are not a fix for validation errors or permanent failures.

Use bounded attempts, exponential backoff and jitter. Coordinate retry policies across layers: if three layers each retry four times, one logical request can create many downstream attempts.

Do not retry non-idempotent operations unless the downstream contract provides a reliable idempotency mechanism.

## 4. Circuit breakers

A circuit breaker typically has:

- **Closed:** calls flow; failures are measured.
- **Open:** calls fail fast after a configured failure threshold.
- **Half-open:** a limited number of probes test recovery.

A circuit breaker prevents repeatedly spending resources on a dependency that is unlikely to respond. It does not replace timeouts, bulkheads or fallback design.

## 5. Bulkheads and bounded queues

Isolate dependency pools or concurrency limits. A failing notification provider should not consume every request thread needed by payment APIs.

Queues must be bounded. An unbounded queue converts overload into growing latency and memory pressure. Decide what happens when capacity is exhausted: reject, shed load, defer or degrade.

## 6. Fallbacks need business semantics

A fallback should be correct for the business operation. Returning a cached catalogue may be acceptable; pretending a payment succeeded is not. For financial operations, preserve explicit pending/unknown states and resolve them using provider evidence.

## 7. Observability

Track latency percentiles, timeout rate, retry attempts per logical request, circuit state, pool saturation, queue depth, rejected requests and dependency error rates. Add trace and correlation IDs across service boundaries without logging sensitive payment data.

## 8. Interview questions

**Why can retries make an outage worse?**  
They multiply load on an already failing dependency, increase queueing and consume caller resources. Backoff, jitter, bounded attempts and load shedding reduce amplification.

**Does a circuit breaker guarantee recovery?**  
No. It limits calls while a dependency is unhealthy and probes recovery. The dependency, timeout policy and fallback still need to be correct.

**Should every HTTP 500 be retried?**  
No. Retry only errors that are plausibly transient and safe to repeat. Respect provider-specific guidance, idempotency semantics and the remaining deadline.

## 9. Hands-on exercise

Design the resilience policy for a payment service calling an external provider.

- Define connect, read and overall timeouts.
- Classify retryable and non-retryable outcomes.
- Design backoff, jitter and maximum attempts.
- Explain idempotency for a request whose response timed out.
- Add circuit breaker and bulkhead policies.
- Define metrics and the operator runbook for an open circuit.

## Recap

- Timeouts protect capacity and bound waiting.
- Retries must be bounded and safe.
- Backoff and jitter reduce retry synchronisation.
- Circuit breakers, bulkheads and bounded queues solve different problems.
- Never use a success-shaped fallback for an uncertain financial operation.
