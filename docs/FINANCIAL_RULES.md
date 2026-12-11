# Financial & Accounting Rules

This document resolves all accounting rules, edge cases, and invariants enforced by the backend ledger and wallet engine.

## 1. Core Monetary & Ledger Invariants

1. **Minor Units Only**: All money is stored as integer **paise** (`INR`, `1 INR = 100 paise`). No floating-point arithmetic is permitted in financial calculations.
2. **Balanced Double-Entry**: Every `ledger_transaction` must satisfy `sum(entries.debitMinor) === sum(entries.creditMinor)` and have at least 2 entries.
3. **Immutability**: Posted `ledger_transactions` and `ledger_entries` can **never** be deleted or edited. Any correction creates a new `REVERSAL` transaction swapping debits and credits and linking `reversesTransactionId` / `reversedByTransactionId`.
4. **ACID Transactions & Idempotency**: Every financial state change runs inside a MongoDB `ClientSession` transaction (`session.withTransaction`) with a unique `idempotencyKey`.
5. **Derived Balances**: `company_accounts.currentBalanceMinor` and `client_wallets` fields are updated atomically within the posting transaction and can be audited/recomputed from `ledger_entries` at any time.

## 2. Standard Chart of Accounts

| Code | Name | Category | Normal Balance | Purpose |
|---|---|---|---|---|
| `1010` | Company Bank Accounts | ASSET | DEBIT | Control account for all `BANK` company accounts |
| `1020` | Company Cash Accounts | ASSET | DEBIT | Control account for all `CASH` company accounts |
| `1030` | Other Financial Accounts | ASSET | DEBIT | Control account for `OTHER` company accounts |
| `1200` | Client Receivables | ASSET | DEBIT | Amounts owed by clients on credit |
| `2100` | Client Prepaid Liability | LIABILITY | CREDIT | Unconsumed client prepaid deposits |
| `2200` | Supplier Payables | LIABILITY | CREDIT | Accrued supplier costs awaiting payment |
| `3000` | Opening Balance Equity | EQUITY | CREDIT | Counterpart for initial account opening balances |
| `4100` | Booking Service Revenue | REVENUE | CREDIT | Gross client charges on confirmed/charged bookings |
| `4200` | Sales Refunds & Allowances | REVENUE | DEBIT | Contra-revenue for client booking refunds |
| `5100` | Booking Cost of Sales | EXPENSE | DEBIT | Supplier cost of confirmed bookings |
| `5210` | Office Expenses | EXPENSE | DEBIT | Category `OFFICE` |
| `5220` | Employee Expenses | EXPENSE | DEBIT | Category `EMPLOYEE` |
| `5230` | Travel Expenses | EXPENSE | DEBIT | Category `TRAVEL` |
| `5240` | Bank Charges | EXPENSE | DEBIT | Category `BANK_CHARGES` |
| `5250` | Operational Expenses | EXPENSE | DEBIT | Category `OPERATIONAL` |
| `5260` | Other Expenses | EXPENSE | DEBIT | Category `OTHER` |
| `5900` | Exceptional Adjustments | EXPENSE | DEBIT | Exceptional manual write-offs/adjustments (or credit offset) |

*Note: Entries against `1010/1020/1030` always include `companyAccountId`. Entries against `1200` or `2100` always include `clientId`.*

## 3. Journal Entry Templates

1. **Company Account Opening Balance** (amount `A > 0`):
   - `DR` Company Account (`1010/1020/1030`, `companyAccountId`) `A`
   - `CR` Opening Balance Equity (`3000`) `A`

2. **Client Deposit Approved** (amount `D`):
   - `DR` Company Account (`companyAccountId`) `D`
   - `CR` Client Prepaid Liability (`2100`, `clientId`) `D`
   - *(Unverified/rejected deposits create ZERO ledger entries.)*

3. **Booking Confirmed & Charged to Client** (`clientChargeMinor = C`, `supplierCostMinor = S`, funded by `prepaidUsed = P` + `creditUsed = R` where `P + R = C`):
   - Client Charge entry:
     - `DR` Client Prepaid Liability (`2100`, `clientId`) `P` *(if P > 0)*
     - `DR` Client Receivables (`1200`, `clientId`) `R` *(if R > 0)*
     - `CR` Booking Service Revenue (`4100`) `C`
   - Supplier Cost Accrual entry (only if `S > 0`):
     - `DR` Booking Cost of Sales (`5100`) `S`
     - `CR` Supplier Payables (`2200`) `S`
   - *(Company profit/markup = `C - S` is naturally reflected in P&L as `4100 - 5100`. Company Bank is untouched until supplier payout occurs!)*

4. **Supplier Payment Executed** (`PAID` for amount `P_sup` from `companyAccountId`):
   - `DR` Supplier Payables (`2200`) `P_sup`
   - `CR` Company Account (`companyAccountId`) `P_sup`

5. **Client Credit Repayment** (client pays receivable `X` into `companyAccountId`):
   - `DR` Company Account (`companyAccountId`) `X`
   - `CR` Client Receivables (`1200`, `clientId`) `min(X, outstandingReceivable)`
   - `CR` Client Prepaid Liability (`2100`, `clientId`) `max(0, X - outstandingReceivable)` *(any excess becomes prepaid)*

6. **Inter-Account Transfer** (amount `T` from `srcAccount` to `dstAccount`):
   - `DR` Destination Company Account (`dstAccount`) `T`
   - `CR` Source Company Account (`srcAccount`) `T`

7. **Company Expense Paid** (amount `E` in category `cat` from `companyAccountId`):
   - `DR` Expense COA (`5210..5260`) `E`
   - `CR` Company Account (`companyAccountId`) `E`

8. **Refund Workflow (Separated Supplier vs Client)**:
   - **Supplier Refund Received** (`S_ref` into `companyAccountId`):
     - `DR` Company Account (`companyAccountId`) `S_ref`
     - `CR` Booking Cost of Sales (`5100`) `S_ref` *(or reduces Supplier Payable if unpaid)*
   - **Client Refund Completed** (`C_ref`):
     - `DR` Sales Refunds & Allowances (`4200`) `C_ref`
     - `CR` Client Receivables (`1200`, `clientId`) `min(C_ref, outstandingReceivable)` *(reduces debt first)*
     - `CR` Client Prepaid Liability (`2100`, `clientId`) `remainder` *(if `PREPAID_CREDIT`)* OR `CR` Company Account `remainder` *(if `BANK_PAYOUT`)*

9. **Exceptional Balance Adjustment** (Admin approved with mandatory `reason`):
   - Increases/decreases `2100 Client Prepaid Liability` or `1200 Client Receivables` balanced against `5900 Exceptional Adjustments` (or `4100`/`3000` depending on adjustment type).

## 4. Wallet & Spending Power Rules

- `Prepaid Available Balance` = `sum(CR 2100) - sum(DR 2100)` for `clientId`
- `Outstanding Receivables` = `sum(DR 1200) - sum(CR 1200)` for `clientId`
- `Available Credit` = `max(0, assignedCreditLimitMinor - Outstanding Receivables)`
- `Reserved Amount` = sum of `clientChargeMinor` for uncharged active bookings (`REQUESTED`, `UNDER_REVIEW`, `APPROVED`)
- `Effective Available Spending Power` = `Prepaid Available Balance + Available Credit - Reserved Amount`
- **Prepaid-First Waterfall**: When charging a booking of `C`, the engine allocates `min(C, Prepaid Available Balance)` from prepaid, and the remaining `C - prepaidUsed` from `Available Credit`.
- **Policy Enforcement**:
  - Client `status !== 'ACTIVE'` cannot create or confirm new bookings.
  - If `Effective Available Spending Power < C` (or violates `minBalanceMinor`), booking request/confirmation is rejected with a clear insufficient-funds error.
  - Concurrency safety: Booking submission/approval locks/updates `client_wallets` inside the MongoDB transaction so parallel requests cannot double-spend the same balance.

## 5. Resolving Ambiguities / Edge Cases

- **Unpaid Supplier vs Confirmed Booking**: Confirming a booking charges the client and accrues `Supplier Payables` (`2200`), keeping `booking.paymentStatus = 'PENDING'` until Accounts records the supplier payment in `booking_payments`.
- **Cancellation Before vs After Charge**: Cancelling an uncharged booking (`REQUESTED | UNDER_REVIEW | APPROVED`) releases `reservedAmountMinor` without touching the ledger. Cancelling a charged booking transitions it to `REFUND_PENDING` and requires the formal Refund workflow.
- **Reconciliation Differences**: Bank statement entries are compared by amount, direction, and reference/date tolerance; unmatched items do not auto-mutate posted ledger entries—Accounts resolves missing items by recording proper transactions (e.g., bank charges or deposits).
