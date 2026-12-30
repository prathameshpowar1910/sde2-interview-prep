# Java API design: streams, Optional and functional interfaces

*Design expressive Java APIs with functional interfaces, streams, Optional and clear contracts around side effects.*

> **Core idea:** ## 1. API design starts with the caller

## 1. API design starts with the caller

A good API makes valid usage obvious, communicates absence and failure, and avoids surprising side effects. Prefer names that express intent, small parameter sets and return types that describe the result.

Avoid boolean parameters whose meaning is unclear:

```java
// Ambiguous
searchPayments(merchantId, true, false);

// More explicit
searchPayments(PaymentSearchCriteria.forMerchant(merchantId));
```

Use immutable request objects when parameters grow or need validation.

## 2. Functional interfaces

A functional interface has one abstract method and can be implemented with a lambda or method reference.

```java
@FunctionalInterface
interface RetryDelay {
    Duration delayForAttempt(int attempt);
}
```

The interface makes a policy replaceable and testable. Keep it deterministic where possible; inject time or randomness explicitly when needed.

Common JDK interfaces:
- `Predicate<T>`: tests a condition.
- `Function<T, R>`: transforms a value.
- `Consumer<T>`: performs an action.
- `Supplier<T>`: provides a value.
- `UnaryOperator<T>`: transforms T into T.

## 3. Streams: a pipeline, not magic

A stream pipeline has a source, zero or more intermediate operations and a terminal operation.

```java
Map<String, BigDecimal> totalsByCurrency =
    payments.stream()
        .filter(Payment::isSettled)
        .collect(Collectors.groupingBy(
            Payment::currency,
            Collectors.reducing(
                BigDecimal.ZERO,
                Payment::amount,
                BigDecimal::add)));
```

Intermediate operations are lazy. The terminal operation triggers traversal. Prefer a normal loop when it is clearer, when early exit is central, or when debugging complex control flow would otherwise be difficult.

Do not perform database calls inside a stream for each element: that can create an N+1 query pattern. Fetch data in batches and transform it in memory.

## 4. Optional: absence is part of the contract

```java
Optional<Payment> findByProviderReference(String reference);
```

Callers must consider absence. Use `orElseGet` when the fallback is expensive or has side effects; `orElse` evaluates its argument eagerly.

```java
Payment payment = repository.findById(id)
    .orElseThrow(() -> new PaymentNotFoundException(id));
```

Do not call `get()` without checking presence. Avoid Optional as a field in persistence entities and avoid wrapping every non-null return value.

For multiple meaningful outcomes—found, not found, invalid state, pending—an explicit result type may communicate more than Optional.

## 5. Side effects and parallel streams

A stream pipeline should generally transform data without mutating shared external state. Parallel streams use shared runtime resources and can be harmful for blocking I/O or small workloads. They are not a free performance switch.

For asynchronous or blocking service calls, use an explicitly managed executor with bounded capacity and clear timeout/error handling.

## 6. Interview questions

**Why are streams lazy?** They can fuse operations into a single traversal and avoid work until a terminal result is required.

**When is a loop better?** When control flow, early exits, mutation or debugging is clearer imperatively.

**Why is Optional.orElseGet different from orElse?** The supplier is invoked only if the Optional is empty; the orElse argument is evaluated before the call.

## 7. Practice

A service loads settled payments and calculates totals by currency. Describe a readable stream implementation, identify where database access should happen, and explain why parallel streams may be unsafe or slower.

## Recap

Design APIs around caller intent. Use functional interfaces for focused policies, streams for clear transformations and Optional to make simple absence explicit.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.