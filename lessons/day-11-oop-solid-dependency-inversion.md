# OOP, SOLID and dependency inversion in production code

*Apply encapsulation, polymorphism and SOLID principles to evolving backend services without over-engineering.*

> **Core idea:** ## 1. OOP is about boundaries, not class count

## 1. OOP is about boundaries, not class count

Object-oriented design groups state with behaviour and defines collaboration through contracts. The goal is to make valid behaviour easy to express and invalid states difficult to create. A design with many tiny classes is not automatically more object-oriented or maintainable.

Four familiar ideas:

- **Encapsulation:** hide representation and expose operations that preserve invariants.
- **Abstraction:** expose what a caller needs, not implementation details.
- **Polymorphism:** use a stable contract with different implementations.
- **Inheritance:** reuse or specialise behaviour only where substitutability holds.

## 2. SOLID as design heuristics

### Single Responsibility

A module should have one coherent reason to change. A `PaymentService` that validates a command, calls a provider, formats an email, exports a report and writes audit files has unrelated change pressures. Split by cohesive policy or boundary, not by every line of code.

### Open/Closed

Make likely variation points replaceable without rewriting stable orchestration. For example:

```java
interface FeePolicy {
    Money calculate(Payment payment);
}

final class StandardFeePolicy implements FeePolicy {
    public Money calculate(Payment payment) { /* policy */ return Money.zero(); }
}
```

A new fee policy can be introduced without adding another branch to every payment workflow. Do not create extension points for hypothetical variation that has no evidence.

### Liskov Substitution

An implementation must honour the expectations of its contract. If `PaymentProvider.submit` promises a definitive result but one implementation silently returns success while still processing, callers cannot safely substitute it. Document timeouts and unknown outcomes in the contract.

### Interface Segregation

Prefer small, client-focused contracts. A read-only reconciliation component should not be forced to implement unrelated refund and capture methods.

### Dependency Inversion

High-level policy should depend on abstractions; low-level details should implement those abstractions. The application service owns the use case, while an adapter translates the contract to a vendor SDK or database API.

## 3. A practical dependency direction

```mermaid
flowchart LR
    A[Payment use case] --> B[PaymentProvider port]
    C[Provider A adapter] -.implements.-> B
    D[Provider B adapter] -.implements.-> B
```

The core use case does not import vendor-specific classes. Dependency injection wires the selected adapter at runtime. This improves testing and makes provider changes local.

## 4. Avoid common SOLID misuses

- One class per method creates navigation overhead without cohesion.
- An interface with one implementation is not inherently wrong, but ask whether it protects a meaningful boundary.
- A generic `BaseService` often accumulates unrelated hooks and hidden behaviour.
- Strategy patterns are useful for real policy variation; they are not mandatory for every conditional.
- Dependency inversion does not mean every dependency must be abstracted.

## 5. Testing follows the boundary

Test business policy without a network or database by injecting fakes. Test the adapter separately against its contract and use integration tests for framework wiring. A mock-heavy test suite can merely repeat the implementation; prefer assertions about observable behaviour.

## 6. Interview questions

**Can a class violate SRP even if it is small?** Yes. Responsibility is about reasons to change, not line count.

**Does OCP mean never modifying existing code?** No. It means designing stable areas so expected variation can be added locally. Requirements can still justify changing core abstractions.

**What is the practical value of DIP?** It keeps business policy independent of vendor details and makes those details replaceable and testable.

## 7. Practice

A payment workflow contains a switch statement for three providers, and each branch handles request mapping, retries and response interpretation. Identify the stable use-case policy, define a provider contract, and describe what belongs in each adapter. State one reason not to introduce an abstraction.

## Recap

SOLID principles help manage change. Use them to clarify ownership, contracts and dependency direction—not as a checklist for maximizing abstractions.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.