# Double-entry ledgers: modelling money movement safely

> **Interview objective:** Explain how a financial ledger preserves value, traceability and correctness when payments are retried, reversed or processed concurrently.

## Visual map

A ledger records a movement as a balanced set of postings. The business operation and its journal entries must commit together.

```mermaid
flowchart LR
  A[Payment captured] --> B[Validate business transition]
  B --> C[Create journal transaction]
  C --> D[Debit account]
  C --> E[Credit account]
  D --> F{Debits = credits?}
  E --> F
  F -->|Yes| G[Commit journal + payment state]
  F -->|No| H[Reject transaction]
```

## 1. Why a ledger exists

A payment status answers a workflow question: *what happened to this payment?* A ledger answers an accounting question: *where did value move?*

Do not treat a mutable balance column as the financial source of truth. A ledger provides an append-oriented history of postings. A balance can be derived from postings or maintained as a carefully controlled projection.

A useful model separates:

- **Account:** a named place where value is tracked, such as customer payable, merchant payable or platform fee revenue.
- **Journal transaction:** one atomic business event, such as capture, refund or fee assessment.
- **Posting:** one debit or credit against an account, with amount and currency.
- **Payment:** the operational lifecycle record that references the journal transaction.

## 2. The balancing invariant

For each journal transaction and currency:

`sum(debits) = sum(credits)`

A simplified capture of 100.00 in one currency might debit a clearing account and credit a merchant payable account. The exact account mapping depends on the business and accounting policy; the invariant is that the journal balances.

Never mix currencies in one balancing equation without an explicit FX accounting model. A conversion normally needs separate currency legs and explicit FX gain/loss or clearing accounts.

## 3. Suggested relational model

```sql
create table ledger_transaction (
  id uuid primary key,
  business_reference text not null unique,
  transaction_type text not null,
  created_at timestamptz not null default now()
);

create table ledger_posting (
  id uuid primary key,
  transaction_id uuid not null references ledger_transaction(id),
  account_id uuid not null,
  currency char(3) not null,
  side text not null check (side in ('DEBIT', 'CREDIT')),
  amount numeric(20, 4) not null check (amount > 0),
  created_at timestamptz not null default now()
);

create index ledger_posting_account_time
  on ledger_posting(account_id, created_at);
```

The example omits account metadata, tenant boundaries and the database-specific mechanism used to enforce transaction-level balancing. Explain how you would enforce the invariant in your chosen database; a row-level CHECK constraint cannot compare sibling posting rows.

## 4. Idempotency and atomicity

A retry must not create a second journal transaction for the same business event. Use a stable business reference with a uniqueness constraint, and create the journal transaction and all postings in one database transaction.

A robust write path is:

1. Validate that the payment is in a state that permits the requested transition.
2. Insert the journal transaction using a unique business reference.
3. Insert all postings.
4. Verify the journal balances.
5. Update the payment's operational state and reference the journal transaction.
6. Commit once.

If the unique reference already exists, load the original result rather than posting again. Do not use a cache-only check as the duplicate-prevention mechanism.

## 5. Corrections: reverse, do not rewrite history

Once a journal transaction is committed, avoid editing or deleting its postings to "fix" a mistake. Create a compensating transaction with the opposite postings and a reference to the original transaction. Then record the corrected transaction separately.

This preserves an auditable history and makes the correction itself explainable.

## 6. Balance reads and performance

There are two common approaches:

- **Compute from postings:** strongest simplicity of source-of-truth semantics, but expensive for high-volume account histories.
- **Maintain a balance projection:** faster reads, but it must be updated atomically with postings or rebuilt reliably from the ledger.

For a projection, discuss locking or atomic updates on the account balance row, ordering, hot accounts, and rebuilding from a known ledger position. A projection is not permission to bypass ledger invariants.

## 7. Failure scenarios to discuss

| Failure | Expected design response |
|---|---|
| Client retries capture | Unique business reference returns the original journal result |
| Service crashes before commit | Payment state and postings roll back together |
| Service crashes after commit but before HTTP response | Retry reads the committed result |
| One posting insert fails | Entire journal transaction rolls back |
| Incorrect posting discovered later | Append a compensating transaction |
| Balance projection is behind | Rebuild or catch up from committed ledger events |

## 8. Interview questions

**Why is a ledger better than updating a balance directly?**  
A ledger records the reason and history of every value movement. It supports auditability, reconciliation, correction through compensating entries and independent balance reconstruction.

**Can a database CHECK constraint enforce total debits equal total credits?**  
A normal row-level CHECK sees the current row, not all sibling postings. Use a transaction boundary with a deferred constraint trigger, a stored procedure, or an application transaction that is the only permitted write path, backed by strict database permissions and reconciliation controls.

**Should a refund delete the original capture?**  
No. A refund is a new business event and should create a new journal transaction that compensates for the relevant original postings.

## 9. Hands-on design exercise

Design the ledger write path for a captured payment, a partial refund and a full reversal.

- Define accounts and postings for each event.
- Define the unique business reference for each journal transaction.
- Explain how the database prevents duplicate posting under concurrent retries.
- Explain how a balance projection is kept consistent.
- Explain how an auditor can trace a refund back to the original capture.

## Recap

- A payment state machine and a financial ledger solve different problems.
- Each journal transaction balances per currency.
- Postings and the related business transition must be atomic.
- Use unique business references for idempotency.
- Correct mistakes with compensating transactions, not destructive edits.
- Treat balances as derived data or controlled projections, not as an unaudited substitute for the ledger.
