# Payment reconciliation: resolving mismatched and unknown outcomes

> **Interview objective:** Design a reliable process that compares internal payment records with provider or bank records and resolves differences without duplicating money movement.

## Visual map

Reconciliation is a controlled comparison and exception-resolution workflow. It is not simply a scheduled SQL join.

```mermaid
flowchart TD
  A[Internal payment records] --> C[Normalize identifiers and amounts]
  B[Provider or bank statement] --> C
  C --> D[Match by stable references]
  D --> E{Match outcome}
  E -->|Matched| F[Mark reconciled]
  E -->|Missing or different| G[Create exception case]
  G --> H[Investigate evidence]
  H --> I[Apply approved correction]
  I --> J[Audit trail and closure]
```

## 1. Why reconciliation is necessary

Distributed payment workflows can have ambiguous outcomes. Your service may time out after a provider accepted a request. A webhook may be delayed, duplicated or delivered out of order. A settlement file may arrive hours later.

A local status such as `PENDING` or `UNKNOWN` does not prove whether money moved externally. Reconciliation provides an independent source of evidence and a process for closing gaps.

Typical comparisons include:

- Internal payment intent versus provider transaction.
- Captured payments versus settlement records.
- Refund requests versus provider refund records.
- Provider settlement totals versus bank credits.
- Ledger postings versus operational payment records.

## 2. Matching strategy

Prefer stable identifiers in this order, depending on the integration:

1. Provider transaction ID.
2. Merchant reference or idempotency reference.
3. Original transaction reference for refunds and reversals.
4. A carefully scoped composite of merchant, amount, currency and business date.

Do not use amount and timestamp alone as a unique identity. Multiple legitimate payments can share both.

Normalize before comparing: currency representation, decimal precision, time zones, sign conventions, provider status vocabulary and fee treatment.

## 3. Model the reconciliation run

A practical model contains:

- **Reconciliation run:** source, business date, file or API snapshot, start/end time and status.
- **Source record:** normalized representation of one provider or bank row.
- **Match result:** matched, missing internally, missing externally, amount mismatch, currency mismatch or duplicate source record.
- **Exception case:** owner, severity, evidence, investigation notes, resolution and timestamps.
- **Adjustment:** an approved ledger or operational correction with a traceable reason.

Keep raw source data immutable or retain a verifiable source artifact. Store normalized fields separately so that mapping logic can evolve without losing evidence.

## 4. Matching must be repeatable

A reconciliation job may be retried after a crash. Make ingestion idempotent using a source identifier such as provider + statement ID + record ID, or a stable file checksum plus row identity where the provider has no record ID.

A rerun should not create duplicate exception cases or duplicate financial adjustments. Give each match and adjustment a stable key and enforce uniqueness in the database.

Separate *detecting a difference* from *applying a correction*. The first can be automated broadly; the second may require business rules, approvals or human investigation.

## 5. Handling UNKNOWN payment outcomes

Consider this timeline:

1. Your service submits a capture request.
2. The provider accepts it.
3. The response is lost.
4. Your service records an ambiguous outcome.

Do not blindly submit a new capture with a new identity. Query the provider using the original reference where supported, consume its webhook, and reconcile against its transaction report or settlement data. Keep the payment in an explicit uncertain state until evidence resolves it.

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> SUCCEEDED: confirmed response or webhook
  PENDING --> FAILED: definitive rejection
  PENDING --> UNKNOWN: timeout / ambiguous response
  UNKNOWN --> SUCCEEDED: provider evidence
  UNKNOWN --> FAILED: definitive provider evidence
  UNKNOWN --> MANUAL_REVIEW: evidence conflict
  MANUAL_REVIEW --> SUCCEEDED: approved resolution
  MANUAL_REVIEW --> FAILED: approved resolution
```

## 6. Exception lifecycle

A useful exception lifecycle is:

- **OPEN:** discrepancy detected.
- **INVESTIGATING:** evidence gathered and ownership assigned.
- **ACTION_REQUIRED:** waiting for provider, bank or internal approval.
- **RESOLVED:** correction or explanation recorded.
- **CLOSED:** resolution verified and included in the audit trail.

Do not silently discard exceptions after a retry. Track age, owner, amount at risk and the next action.

## 7. Operational controls and metrics

Useful metrics include:

- Unmatched record count and total value.
- Oldest unresolved exception age.
- Unknown payment count and value.
- Duplicate source record count.
- Reconciliation run duration and records processed.
- Settlement amount variance.
- Exception reopen rate.
- Time from discrepancy detection to resolution.

Alert on value and age, not just count. One high-value unresolved item can matter more than many low-value timing differences.

## 8. Interview questions

**Why not mark a timed-out payment as failed?**  
A timeout says the caller did not receive a timely response. It does not prove the provider rejected the operation. Preserve an UNKNOWN state and resolve it using provider queries, webhooks and reconciliation evidence.

**Should reconciliation automatically create ledger adjustments?**  
Only when the discrepancy maps to a deterministic, approved rule. Ambiguous or high-risk cases should become owned exceptions. Detection and correction should be separate auditable steps.

**How do you prevent duplicate adjustments on reruns?**  
Use stable discrepancy and adjustment identities, database uniqueness constraints, transactional writes and explicit adjustment references to the original evidence.

## 9. Hands-on design exercise

Design a daily settlement reconciliation service for a payment platform.

- Ingest a provider settlement file and retain its original identity.
- Normalize transaction IDs, amount, currency, fee and settlement date.
- Match each row to internal payment and ledger records.
- Create exception cases for missing, duplicate or mismatched records.
- Make reruns idempotent.
- Define which exceptions can be auto-resolved and which require approval.
- Design metrics and alerts for unresolved value and age.

## Recap

- A timeout is not proof of failure.
- Reconciliation compares independent records and creates evidence-backed outcomes.
- Stable identifiers beat fuzzy matching.
- Reruns and exception creation must be idempotent.
- Separate discrepancy detection from financial correction.
- Preserve raw evidence and a complete audit trail.
