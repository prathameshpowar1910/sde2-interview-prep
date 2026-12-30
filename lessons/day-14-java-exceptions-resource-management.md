# Exceptions, resource management and modern Java features

*Design meaningful exception boundaries, manage resources safely and use modern Java language features deliberately.*

> **Core idea:** ## 1. Exceptions communicate failure

## 1. Exceptions communicate failure

Use exceptions for exceptional outcomes, not ordinary branching. Choose between checked and unchecked exceptions based on the contract: checked exceptions force callers to acknowledge a recoverable condition; unchecked exceptions are common for programming errors and application failures that are handled at a boundary.

A useful domain exception communicates meaning:

```java
final class InsufficientFundsException extends RuntimeException {
    InsufficientFundsException(String accountId) {
        super("Insufficient available funds for account " + accountId);
    }
}
```

Avoid exposing secrets, credentials or sensitive payment data in exception messages or logs.

## 2. Translate exceptions at boundaries

A controller advice can map known application exceptions to stable HTTP responses. Keep transport concerns out of the domain model.

| Failure | Typical API treatment |
|---|---|
| Invalid request | 400 with field-level details |
| Resource absent | 404 |
| Business conflict | 409 |
| Dependency unavailable | 502/503, depending on contract |
| Unexpected defect | 500 with correlation ID |

Do not return stack traces to clients. Log enough context for diagnosis, but avoid logging card data, tokens or personal information.

## 3. Preserve causes and avoid swallowing failures

```java
try {
    providerClient.submit(request);
} catch (ProviderTimeoutException ex) {
    throw new PaymentOutcomeUnknownException("Provider outcome is unknown", ex);
}
```

Preserving the cause retains diagnostic context. Do not catch an exception only to log and continue as if the operation succeeded. If you can recover, make the recovery explicit; otherwise propagate to a boundary that can respond correctly.

## 4. Resource management

Use try-with-resources for resources implementing `AutoCloseable`, such as streams, JDBC connections and file handles.

```java
try (var input = Files.newInputStream(path)) {
    return input.readAllBytes();
}
```

Resources close even when the body throws. If both the body and close operation fail, the body exception remains primary and the close failure is recorded as a suppressed exception.

For database connections, prefer framework-managed transactions and connection pools rather than manually closing a connection owned by Spring.

## 5. Modern Java features: use them with intent

- **Records:** concise value carriers with generated value semantics.
- **Pattern matching:** reduces repetitive type checks and casts.
- **Switch expressions:** make exhaustive branching clearer.
- **Text blocks:** improve readability for SQL or JSON templates.
- **Streams:** express transformations and aggregation declaratively.
- **Optional:** model a possibly absent return value; avoid using it indiscriminately for entity fields or method parameters.

```java
String label = switch (status) {
    case CREATED -> "Waiting";
    case SETTLED -> "Complete";
    case FAILED -> "Needs review";
};
```

The exact language features available depend on the project's configured Java release. Compile against the target runtime, not merely the developer machine's JDK.

## 6. Stream pitfalls

Streams are lazy until a terminal operation runs. Avoid side effects inside intermediate operations, do not reuse a consumed stream, and do not parallelise work that depends on ordering or shared mutable state without understanding the consequences.

## 7. Interview questions

**Why not catch Exception everywhere?** It erases failure meaning and can hide defects or incorrectly convert recoverable errors into success.

**What does try-with-resources guarantee?** It closes declared resources in reverse declaration order, including on exceptional exit.

**When is Optional useful?** Commonly as a return type that explicitly represents absence; not as a universal replacement for null or every field.

## 8. Practice

Design exception handling for a payment endpoint. Separate invalid input, insufficient funds, provider timeout with unknown outcome, and unexpected defect. Define what the client sees, what is logged and what must be reconciled.

## Recap

Make failure contracts explicit, preserve causes, close resources deterministically and use modern Java features where they improve clarity.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.