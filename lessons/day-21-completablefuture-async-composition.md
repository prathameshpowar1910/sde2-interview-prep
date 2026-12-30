# CompletableFuture and asynchronous composition

*Compose asynchronous operations with CompletableFuture while controlling executors, errors, timeouts and cancellation.*

> **Core idea:** ## 1. What CompletableFuture represents

## 1. What CompletableFuture represents

`CompletableFuture<T>` represents a result that may be completed later. It supports composition: instead of blocking after every step, describe what should happen when a prior stage completes.

```java
CompletableFuture<Customer> customer =
    CompletableFuture.supplyAsync(
        () -> customerClient.fetch(customerId), ioExecutor);

CompletableFuture<Balance> balance =
    CompletableFuture.supplyAsync(
        () -> ledgerClient.fetchBalance(customerId), ioExecutor);

CompletableFuture<AccountSummary> summary =
    customer.thenCombine(balance, AccountSummary::new);
```

The example assumes both clients are safe for concurrent use and the executor has appropriate capacity. In production, set timeouts and handle partial failure according to the API contract.

## 2. thenApply versus thenCompose

- `thenApply` transforms T into U.
- `thenCompose` transforms T into another CompletionStage<U> and flattens the nested stage.

```java
CompletableFuture<Payment> payment = loadPayment(id);

CompletableFuture<Receipt> receipt =
    payment.thenCompose(p -> receiptClient.createAsync(p));
```

Using thenApply with an asynchronous method would produce a nested future, `CompletableFuture<CompletableFuture<Receipt>>`.

## 3. thenCombine and allOf

Use `thenCombine` when two independent results are needed to build one value. `allOf` waits for several futures but returns `CompletableFuture<Void>`; retrieve each result after completion.

Do not parallelise dependent operations. If step B needs step A's result, compose them with thenCompose.

## 4. Executor choice

Async methods without an explicit executor commonly use the shared ForkJoinPool. For blocking I/O, use a deliberately configured executor or a suitable virtual-thread strategy. Do not run blocking database/provider calls on a pool intended for CPU-bound work.

Keep the executor bounded and monitor active tasks, queue depth, wait time and rejections.

## 5. Errors and timeouts

Exceptions propagate through the completion chain. Use `handle`, `exceptionally` or `whenComplete` based on whether you transform the result, recover from failure or observe completion.

```java
CompletableFuture<Quote> quote =
    quoteClient.fetchAsync(request)
        .orTimeout(800, TimeUnit.MILLISECONDS)
        .exceptionally(ex -> fallbackQuote());
```

A fallback is safe only if the business contract permits it. For a payment authorization, inventing a successful fallback is not acceptable. Timeouts do not prove the remote operation did not happen; model unknown outcomes explicitly.

## 6. Cancellation and context

Cancelling a future does not guarantee the underlying remote operation stops. Propagate cancellation only when supported by the client and when doing so is safe. Tracing/security context may need explicit propagation across asynchronous boundaries.

## 7. Avoid accidental blocking

Calling `join()` or `get()` too early can turn an asynchronous pipeline back into blocking code. Blocking inside a limited executor can starve tasks that are needed to complete the blocked futures. Compose first and wait only at an intentional boundary.

## 8. Interview questions

**When use thenCompose?** When the next function itself returns an asynchronous stage and nested futures should be flattened.

**Does allOf return all results?** No. It completes when all supplied stages complete; callers retrieve individual results separately.

**Does orTimeout cancel the remote side effect?** No. It completes the future exceptionally on timeout; remote cancellation is a separate capability.

## 9. Practice

Design an account-summary endpoint that fetches customer profile and ledger balance independently. Explain executor selection, parallel composition, timeout budgets, partial failure policy and tracing context.

## Recap

Compose stages instead of blocking between them. Choose executors deliberately, distinguish timeout from cancellation, and never use fallback behaviour that violates business correctness.


## Interview checkpoint

Explain the central concept in two minutes, give one production example, name one failure mode and defend one alternative.