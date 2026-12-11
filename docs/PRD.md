# Product Requirements Document (PRD)

## 1. Product Vision

Provide a unified, auditable **Financial CRM and Booking Management System** for a travel and service intermediary that manages multiple company bank/cash accounts and serves corporate/individual clients using prepaid deposits and assigned credit limits.

## 2. User Personas & Roles

1. **ADMIN (Super Administrator)**
   - Full visibility and control over company treasury, client profiles, credit limits, Accounts staff, permissions, approval thresholds, system settings, audit logs, and all financial/booking reports.
2. **ACCOUNTS (Financial Operations)**
   - Manages day-to-day financial operations: verifying deposits, processing booking charges/supplier payouts, managing refunds, recording expenses, running bank reconciliations, and generating statements.
   - Restricted from creating/deleting company accounts, modifying client credit limits, editing permissions, or altering audit logs unless explicitly permitted.
3. **CLIENT (Service Consumer)**
   - Strictly isolated to their own workspace: views prepaid wallet, credit limit, receivables, submits deposit requests, submits hotel/flight booking requests, cancels eligible bookings, downloads statements/invoices/receipts, and manages profile/password.

## 3. Core Functional Modules

### 3.1 Authentication & Security
- Email/password login with bcrypt hashing.
- Short-lived JWT Access Token + HTTP-only / rotating Refresh Token with token family revocation on reuse/logout.
- Rate limiting, CORS, Helmet security headers, strict Zod request validation, and backend-derived identity/ownership checks.

### 3.2 Company Accounts & Treasury
- Account types: `BANK`, `CASH`, `OTHER`.
- Opening balances posted via double-entry (`DR Company Account / CR Opening Balance Equity`).
- Restricted visibility of full bank account numbers (masked for non-privileged views).
- Inter-account transfers (`DR Destination Account / CR Source Account`) with maker-checker support for large amounts.

### 3.3 Client Management & Wallets
- Unique `clientCode` (e.g., `CL-0001`), company/contact info, status (`ACTIVE`, `SUSPENDED`, `INACTIVE`), assigned credit limit, minimum balance policy.
- Real-time wallet metrics derived from ledger + active reservations:
  - Prepaid Available Balance
  - Assigned Credit Limit
  - Outstanding Client Receivables
  - Available Credit & Total Spending Power

### 3.4 Deposit Workflow
- Client submits deposit request (`REQUESTED`) with amount, payment method, and bank reference.
- Accounts/Admin moves to `UNDER_REVIEW`, verifies against receiving company account, and `APPROVED` or `REJECTED`.
- Only `APPROVED` deposits post ledger entries (`DR Company Account / CR Client Prepaid Liability`).

### 3.5 Booking, Supplier Payment & Refund Workflows
- Extensible booking types: `HOTEL`, `FLIGHT`, `OTHER`.
- Separate tracking of:
  - **Booking Status**: `REQUESTED` → `UNDER_REVIEW` → `APPROVED` → `CONFIRMED` → `COMPLETED` (or `REJECTED`, `CANCELLED`, `FAILED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`).
  - **Payment Status** (Supplier payout): `PENDING` → `APPROVED` → `PROCESSING` → `PAID` (or `FAILED`, `CANCELLED`).
- Financial events:
  - Client Charge & Supplier Cost Accrual on confirmation/charge.
  - Separate Supplier Payment posting (`DR Supplier Payable / CR Company Account`).
  - Separate Supplier Refund receipt vs Client Refund credit.

### 3.6 Expenses, Approvals, Reconciliation, Notifications & Reports
- Expenses across 6 categories (`OFFICE`, `EMPLOYEE`, `TRAVEL`, `BANK_CHARGES`, `OPERATIONAL`, `OTHER`) with approval rules.
- Maker-checker `approval_requests` queue for sensitive/high-value operations.
- Bank reconciliation comparing manually entered bank statement items against posted company account ledger entries.
- Role-aware in-app notifications and immutable audit logs.
- Dynamic financial reports exportable as CSV, XLSX, and PDF.

## 4. Non-Goals (Out of Scope for Current Version)
- External cloud file storage (S3/GCS)
- External hotel/flight GDS APIs
- External Swagger/OpenAPI documentation setup
- Cloud deployment scripts/CI pipelines
