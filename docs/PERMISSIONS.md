# Permissions & Access Control Matrix

## 1. Roles

- `ADMIN`: Super Administrator. Bypasses granular permission restrictions except maker-checker invariants when enforced.
- `ACCOUNTS`: Financial operations staff. Access is governed by `role === 'ACCOUNTS'` **plus** assigned granular permissions in `user.permissions`.
- `CLIENT`: External client user. Strictly scoped to `clientId === req.user.clientId`. Cannot hold staff permissions.

## 2. Granular Permission Keys (for `ACCOUNTS` users)

| Permission Key | Description |
|---|---|
| `accounts:read` | View company accounts, balances, statements, and transaction history |
| `accounts:create` | Create new company bank, cash, or financial accounts (when explicitly permitted) |
| `accounts:transfer` | Execute or submit inter-account transfers |
| `deposits:read` | View client deposit requests and deposit history |
| `deposits:verify` | Review, verify, approve, or reject deposit requests |
| `clients:read` | View client profiles, wallets, receivables, and statements |
| `clients:repayment` | Record client credit repayments |
| `clients:adjustment_request` | Request exceptional balance adjustments (requires Admin approval) |
| `clients:auto_approve_config` | Enable or disable automatic spend-request approval per client |
| `bookings:read` | View all client bookings |
| `bookings:approve` | Approve/reject normal bookings within Accounts limit |
| `payments:manage` | Record and process supplier booking payments |
| `refunds:manage` | Verify supplier refunds and process authorized client refunds |
| `expenses:create` | Create and submit company expenses |
| `expenses:approve` | Approve expenses under threshold |
| `transactions:read` | View authorized ledger transactions and entries |
| `reports:export` | Generate and export CSV/XLSX/PDF reports |
| `reconciliation:manage` | Create and complete bank reconciliation records |

### Admin-Only Operations (Never granted to Accounts or Client)
- Editing or activating/deactivating `company_accounts` (creating accounts requires explicit `accounts:create` permission)
- Managing `ACCOUNTS` users and assigning permissions
- Creating/editing clients and modifying `assignedCreditLimitMinor`
- Approving exceptional balance adjustments and high-value bookings above threshold
- Managing `system_settings`, `approvalThresholds`, `creditPolicies`
- Viewing full `audit_logs`

## 3. Maker-Checker Enforcement

Sensitive operations create or pass through `approval_requests`:
1. **Deposit Approval**: Client creates deposit (`makerId = clientUser`); Accounts/Admin (`checkerId !== makerId`) verifies & approves.
2. **High-Value Booking**: Booking with `clientChargeMinor >= approvalThresholds.highValueBookingMinor` requires `ADMIN` approval (`checkerId !== createdBy`).
3. **Exceptional Balance Adjustment**: Accounts requests (`makerId`); only `ADMIN` (`checkerId !== makerId`) can approve.
4. **Credit Limit Change**: `ADMIN` only; if maker-checker is active and multiple admins exist, tracks audit trail; self-approval blocked when `requireMakerChecker` applies to multi-step `approval_requests`.
5. **High-Value Expense / Large Account Transfer**: Requires independent approver (`checkerId !== makerId`) when `amountMinor >= threshold`.

## 4. Client Data Isolation

Every client-facing endpoint applies `resolveClientScope(req)`:
- Derives `clientId` strictly from `req.user.clientId` (loaded from DB via verified JWT `sub`).
- Any query parameter or request body `clientId` differing from `req.user.clientId` is ignored or rejected with `403 Forbidden`.
- All queries include `{ clientId: req.user.clientId }`.
