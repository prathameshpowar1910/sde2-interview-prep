# Java object model: classes, records, interfaces and composition

*Understand Java reference types, object identity, records, interfaces and composition when modelling production domains.*

> **Core idea:** ## 1. The mental model

## 1. The mental model

A Java variable holding an object usually holds a **reference** to an object. The object has state and behaviour; the reference is how code reaches it. Assignment copies the reference, not the object.

```java
Payment first = new Payment("p-101", 500);
Payment second = first;
second.markSubmitted();
// first observes the same object's updated state
```

This is aliasing. It is useful when collaborating on shared state, but it makes ownership and mutation harder to reason about. Prefer clear ownership and immutable value objects for data that should not change after creation.

## 2. Classes, identity and invariants

A class is appropriate when an object has lifecycle, behaviour or invariants. Keep state private and expose operations that preserve valid transitions.

```java
final class Payment {
    private final String id;
    private PaymentStatus status;

    Payment(String id) {
        this.id = Objects.requireNonNull(id);
        this.status = PaymentStatus.CREATED;
    }

    void markSubmitted() {
        if (status != PaymentStatus.CREATED) {
            throw new IllegalStateException("Payment is not ready");
        }
        status = PaymentStatus.SUBMITTED;
    }
}
```

The method makes the transition explicit. A public setter such as `setStatus(...)` would allow callers to skip business rules. In a real service, persistence and concurrent transitions also need database constraints or conditional updates; an in-memory object invariant alone does not protect multiple application instances.

## 3. Records and value-oriented modelling

Records are concise carriers for data. Their components are final, accessors are generated, and value-based `equals`, `hashCode` and `toString` are generated.

```java
public record Money(BigDecimal amount, Currency currency) {
    public Money {
        Objects.requireNonNull(amount);
        Objects.requireNonNull(currency);
        if (amount.signum() < 0) {
            throw new IllegalArgumentException("amount must be non-negative");
        }
        amount = amount.setScale(currency.getDefaultFractionDigits(),
                                 RoundingMode.UNNECESSARY);
    }
}
```

Records are shallowly immutable: a final component can still refer to a mutable list. Make defensive copies when required:

```java
public record TransferCommand(List<String> approvals) {
    public TransferCommand {
        approvals = List.copyOf(approvals);
    }
}
```

Do not use a record automatically for every JPA entity. Persistence entities often need identity, lifecycle management and framework-compatible construction patterns. Use records for DTOs and value objects where their semantics fit.

## 4. Interfaces, abstract classes and composition

An interface expresses a capability or contract. An abstract class can share implementation and state across a related hierarchy. Composition builds behaviour by delegating to collaborators.

```java
interface PaymentProvider {
    ProviderResult submit(PaymentRequest request);
}

final class PaymentService {
    private final PaymentProvider provider;

    PaymentService(PaymentProvider provider) {
        this.provider = provider;
    }
}
```

The service depends on a contract rather than a concrete provider SDK. A test can inject a deterministic fake; production can inject a provider adapter. This is composition and dependency inversion in a practical form.

## 5. Common design choices

| Need | Usually consider |
|---|---|
| Immutable request/response data | Record |
| Object with lifecycle and guarded transitions | Class |
| Shared capability across unrelated types | Interface |
| Shared implementation for a genuine family | Abstract class |
| Swap an implementation or combine behaviours | Composition |

Avoid inheritance solely to reuse a few methods. It couples subclasses to base-class assumptions and can make behaviour difficult to predict.

## 6. Interview questions

**Why are Java objects passed by reference?** Java is pass-by-value. For an object variable, the copied value is the reference, so both variables can refer to the same object.

**Are records deeply immutable?** No. Component references are final, but referenced objects can still be mutable.

**When is composition preferable to inheritance?** When behaviour varies independently, collaborators should be replaceable, or the types do not form a true substitutable hierarchy.

## 7. Practice

Design a small domain model for a payment instruction. Identify its identity, immutable values, lifecycle state, and the operations allowed to change that state. Explain which invariants belong in Java and which must be enforced by the database.

## Recap

- Object assignment copies references, not object graphs.
- Encapsulation protects local invariants; it does not replace database concurrency control.
- Records are useful for value-oriented data, but immutability is shallow unless nested values are also protected.
- Interfaces define contracts; composition makes implementations replaceable.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.