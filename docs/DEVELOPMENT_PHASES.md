# Development Phases

## Phase 1: Foundation
- Initialize `server/` (Express, TypeScript, Mongoose, Zod, JWT, bcrypt) and `client/` (React, Vite, TypeScript, Tailwind CSS, TanStack Query, React Router, Recharts, Lucide).
- Configure MongoDB connection, environment loader, centralized error handling, rate limiting, CORS.
- Implement `users`, `system_settings`, `audit_logs`, `notifications` models and `auth` module (login, refresh rotation, logout, `/me`).
- Implement RBAC (`requireRole`, `requirePermission`, `requireClientScope`).
- Build frontend Auth flow, Theme toggle, Sidebar/Topbar layouts, and role-based route skeletons.
- **Verification**: Auth & RBAC integration tests pass; frontend & backend typecheck and build cleanly.

## Phase 2: Core Financial System
- Implement `chart_of_accounts` seeding + management.
- Implement `company_accounts` (create, edit, status toggle, opening balance posting, inter-account transfer, masked account number).
- Implement `clients` and `client_wallets` with real-time spending power calculation.
- Implement double-entry `ledger` (`ledger_transactions`, `ledger_entries`) with MongoDB transactions, idempotency keys, and reversal engine.
- Implement `deposits` workflow (`REQUESTED -> UNDER_REVIEW -> APPROVED/REJECTED`) + client credit repayment.
- **Verification**: Unit & integration tests for balanced debits/credits, reversal integrity, idempotency, deposit rejection/approval, and balance derivation.

## Phase 3: Booking System
- Implement modular `bookings` (`HOTEL`, `FLIGHT`, `OTHER`) with reservation locking (`reservedAmountMinor`) and lifecycle transitions.
- Implement booking charge & supplier cost accrual posting upon confirmation.
- Implement `booking_payments` (`PENDING -> APPROVED -> PROCESSING -> PAID`) separate from booking status.
- Implement `refunds` (`REQUESTED -> UNDER_REVIEW -> APPROVED -> PROCESSING -> COMPLETED`) separating supplier refund receipt from client refund credit.
- Implement `invoices` auto-generation on booking confirmation and transaction receipt retrieval.
- **Verification**: Concurrent booking tests, insufficient spending power tests, supplier payment vs booking status decoupling tests, refund separation tests.

## Phase 4: Administrative Operations
- Implement `users` management (Accounts staff CRUD, permissions assignment, activity history, secure password reset).
- Implement `clients` admin management (credit limits, adjustments via `approval_requests`).
- Implement `expenses` module across all 6 categories.
- Implement unified `approvals` queue (maker-checker enforcement).
- Implement full `audit_logs` viewer and `notifications` center.
- **Verification**: Maker-checker self-approval prevention tests, credit limit enforcement tests, permission denial tests.

## Phase 5: Reports, Exports & Reconciliation
- Implement real database-aggregated dashboards for Admin, Accounts, and Client.
- Implement all required financial reports (daily/monthly transactions, account statements, client statements, deposits, bookings, profitability, refunds, expenses, receivables, P&L).
- Implement CSV, Excel (`.xlsx`), and PDF streaming exports.
- Implement `reconciliation_records` workflow (statement upload/entry, auto-matching, discrepancy tracking).
- **Verification**: Report accuracy against ledger totals, export format verification, reconciliation matching tests.

## Phase 6: Frontend Completion & End-to-End Quality
- Connect all 35 role pages (15 Admin, 11 Accounts, 9 Client) to real backend endpoints with loading, empty, error, confirmation, and toast states.
- Run comprehensive backend test suite (unit, integration, concurrency, client isolation, ledger integrity) and frontend typecheck + production build.
- Update `PROJECT_PROGRESS.md` with final verified test counts and completion status.
