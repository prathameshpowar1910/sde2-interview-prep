# Generics, immutability, equals and hashCode contracts

*Use Java generics safely and design immutable value objects with correct equality and hashing behaviour.*

> **Core idea:** ## 1. Why generics matter

## 1. Why generics matter

Generics move type errors from runtime to compile time and remove many casts. `List<String>` expresses a stronger contract than a raw `List`.

```java
List<String> references = new ArrayList<>();
references.add("pay-101");
// references.add(42); // rejected by the compiler
```

Java generics are invariant: `List<Integer>` is not a subtype of `List<Number>`. If it were, code could insert a Double into a list that promises to contain only Integers.

## 2. Wildcards: producer extends, consumer super

Use `? extends T` when reading values as T from a producer. Use `? super T` when writing T values to a consumer.

```java
static double total(List<? extends Number> values) {
    return values.stream().mapToDouble(Number::doubleValue).sum();
}

static void addDefaults(List<? super Integer> target) {
    target.add(0);
    target.add(1);
}
```

The PECS mnemonic means Producer Extends, Consumer Super. A wildcard may be unnecessary for a method that simply accepts `List<T>`; use the simplest signature that expresses the relationship.

## 3. Type erasure

Most generic type information is erased from ordinary runtime types. This means you cannot write `new T()`, create a generic array directly, or overload methods solely by their erased generic signatures. Generic type safety is largely enforced by the compiler, with bridge methods and casts used where required.

## 4. Equality is a contract

An `equals` implementation should be reflexive, symmetric, transitive, consistent, and false for null. Equal objects must have equal hash codes. Unequal objects may have equal hash codes.

Records generate value-based equality from their components:

```java
record MerchantReference(String merchantId, String externalId) {
    MerchantReference {
        Objects.requireNonNull(merchantId);
        Objects.requireNonNull(externalId);
    }
}
```

For ordinary classes, use IDE-generated implementations carefully and decide which fields define logical identity. Do not include mutable fields that can change while the object is a key in a hash-based collection.

## 5. Immutability and defensive copies

An immutable object cannot be observed in different states after construction. Benefits include easier reasoning, safe sharing, simpler caching and fewer concurrency hazards.

```java
final class SettlementBatch {
    private final List<String> paymentIds;

    SettlementBatch(List<String> paymentIds) {
        this.paymentIds = List.copyOf(paymentIds);
    }

    List<String> paymentIds() {
        return paymentIds;
    }
}
```

`List.copyOf` creates an unmodifiable snapshot of the list structure. If the elements themselves are mutable, this is still shallow immutability. Prefer immutable elements or copy them too.

## 6. Common traps

- `==` compares primitive values or object reference identity; `equals` compares logical equality when implemented.
- Overriding `equals` without `hashCode` breaks hash-based collection expectations.
- Mutable keys can become unfindable after mutation.
- Returning an internal mutable collection leaks representation.
- A final reference does not make its target immutable.

## 7. Interview questions

**Why are generics invariant?** To prevent unsafe writes through a broader typed reference.

**What does PECS mean?** Extends for producers, super for consumers.

**Is an unmodifiable list deeply immutable?** No. Its elements may still be mutable.

## 8. Practice

Create a `Money` or `MerchantReference` value type suitable for use as a HashMap key. Define equality, hashing, null handling and immutability. Explain how the design changes if a component is mutable.

## Recap

Generics encode compile-time relationships. Equality and hashing must agree. Immutability requires protecting both the object's fields and mutable objects reachable through them.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.