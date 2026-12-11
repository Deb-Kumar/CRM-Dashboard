# NEED82 CRM — Financial CRM & Fund Management System

<p align="left">
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Node.js-Express-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-3.x-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Google_Sheets-Live_Sync-0F9D58?style=flat-square&logo=googlesheets&logoColor=white" alt="Google Sheets Sync" />
</p>

A full-stack **Financial CRM & Client Fund Management System** built on the **MERN stack with TypeScript**. Designed for companies managing multiple treasury accounts and client credit/prepaid wallets, featuring a strict **double-entry accounting engine**, granular **role-based & permission-based access control (RBAC)**, **real-time Google Sheets synchronization**, and **PDF / CSV / Excel** financial reporting.

---

## Key Features

### Double-Entry Accounting & Ledger Integrity
- **Balanced Journal Entries**: Every financial event (`OPENING_BALANCE`, `DEPOSIT`, `BOOKING_CHARGE`, `CLIENT_REPAYMENT`, `ACCOUNT_TRANSFER`, `ADJUSTMENT`, `REVERSAL`) enforces `totalDebitMinor === totalCreditMinor`.
- **Minor-Unit Precision**: All monetary values are stored and calculated in integer minor units (paise for INR) to prevent floating-point rounding errors.
- **Immutability & Idempotency**: Posted ledger transactions cannot be deleted or silently edited; corrections use reversal entries, and duplicate requests are prevented via `idempotencyKey`.
- **ACID Transactions**: Multi-document updates (company accounts, client wallets, ledger entries, and audit logs) execute atomically inside MongoDB Replica Set sessions.

### Client Wallets, Deposits & Fund Usage
- **Prepaid + Credit Waterfall**:
  - `Available Spending Power = Prepaid Balance + (Assigned Credit Limit - Outstanding Receivable)`
  - Spend requests consume **Prepaid Balance** first, then **Available Credit** up to the assigned limit.
- **Receivable-First Deposit Settlement**: Client or staff deposits automatically settle any **Outstanding Receivable** first and credit any remaining amount to the client's **Prepaid Balance**.
- **Direct Company Account Deduction**: Approving (or auto-approving) a client's fund usage request deducts the amount directly from the selected company account and records the full ledger + audit trail.
- **Configurable Auto-Approval**: Admin (or authorized Accounts staff) can toggle per-client auto-approval for standard spend requests below high-value thresholds.

### Role-Based & Custom Permission Access Control
| Role | Capabilities |
| :--- | :--- |
| **ADMIN** | Full system control: company accounts & transfers, custom staff roles & granular permissions, client management & credit limits, spend approvals, audit logs, system settings, Google Sheets sync, and full financial reports. |
| **ACCOUNTS / Custom Staff** | Permission-scoped operations: view company accounts, record deposits, manage client financials, approve fund requests, run bank reconciliation, and export reports. |
| **CLIENT** | Strict data isolation: view personal wallet & credit limits, make direct deposits, submit fund usage requests (with mandatory remarks), view transaction history, and download personal statements. |

### Real-Time Google Sheets Synchronization
Automatically syncs every posted transaction (via Google Apps Script Web App Webhook or Google Service Account) into a single Google Spreadsheet with two synchronized tabs:
1. **`All Transactions`** — Daily summary matrix (`Client Id`, `Client Name`, date-wise `Credit` / `Debit` columns that expand automatically as new dates occur, and `Closing Balance`).
2. **`Transaction Log`** — Chronological row-by-row ledger (`Date & Time (IST)`, `Transaction #`, `Type`, `Client ID`, `Client Name`, `Company Account`, `Credit (INR)`, `Debit (INR)` as negative values, running `Closing Balance (INR)`, `Description / Remarks`, `Reference`, and `Status`).

### Dashboards, Reporting & Live Updates
- **2-Second Live Sync**: Frontend queries refresh automatically every 2 seconds across active portals.
- **Exports**: Streamed **PDF**, **CSV**, and **Excel (`.xlsx`)** downloads for transactions, client statements, account statements, and P&L reports.
- **Bank Reconciliation**: Match system ledger transactions against bank statements and track unmatched/missing items.

### Company Treasury, Security & Governance
- **Multi-Account Treasury**: Manage Bank, Cash, and Other financial accounts with opening balances, direct balance additions, inter-account transfers, and account-wise statements.
- **Dynamic Custom Staff Roles**: Create custom staff roles saved in MongoDB with granular permission toggles (including one-click Grant All / Revoke All).
- **Authentication & Security**: JWT access tokens + rotating HTTP-only refresh tokens with reuse detection, bcrypt password hashing, Zod request validation, rate limiting, and backend-enforced client isolation.
- **Maker-Checker & Audit Logs**: Configurable approval thresholds, self-approval prevention, in-app notifications, and immutable audit logs tracking sensitive actions.

---

## System Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind UI<br/>(Admin / Accounts / Client)"] -->|"REST API + JWT<br/>(2s Auto-Sync)"| API["Express.js API Gateway<br/>(Auth, RBAC, Zod Validation)"]
  API --> Services["Modular Domain Services<br/>(Deposits, Bookings, Wallets, Reports)"]
  Services -->|"Atomic Session"| Ledger["Double-Entry Ledger Engine<br/>(Balanced Debits = Credits)"]
  Ledger -->|"ACID Transactions"| DB[("MongoDB Replica Set<br/>Ledger, Wallets, Accounts, Audit Logs")]
  Ledger -->|"Post-Commit Hook"| Sheets["Google Sheets Sync Service<br/>(Apps Script Webhook / Service Account)"]
  Sheets --> GSheet["Google Spreadsheet<br/>(All Transactions Matrix + Transaction Log)"]
```

- **Presentation Layer (`client/`)**: Feature-modular React 18 SPA with TanStack Query for real-time data synchronization, role-aware layouts, and responsive tables/modals.
- **API & Security Layer (`server/src/middleware/`)**: Express middleware enforcing JWT verification, role/permission checks (`requireRole`, `requirePermission`), client ownership scoping (`resolveClientScope`), and centralized error handling.
- **Financial Core (`server/src/modules/ledger/`)**: All balance-affecting operations flow through `ledgerService.postTransaction()` inside `runInTransaction()`, guaranteeing balanced journal entries and atomic wallet/account updates.
- **External Sync (`server/src/modules/google-sheets/`)**: Registered via `registerPostCommitHook()` so Google Sheets updates only after MongoDB commits, keeping accounting operations fast and fault-tolerant.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Lucide React, React Router, TanStack Query, React Hook Form, Zod, Recharts, Axios
- **Backend**: Node.js, Express.js, TypeScript, MongoDB, Mongoose, JWT (access + rotating refresh tokens), bcryptjs, Zod, ExcelJS, PDFKit, Googleapis / Apps Script Webhook
- **Testing**: Vitest, Supertest, `mongodb-memory-server` (Replica Set integration tests)

---

## Repository Structure

```text
NEED82/
├── client/                     # React + Vite + TypeScript frontend
│   └── src/
│       ├── app/                # Router & TanStack Query configuration
│       ├── components/         # Reusable UI primitives, tables, modals
│       ├── hooks/              # Auth, theme, and toast hooks
│       ├── layouts/            # Role-aware sidebar & topbar shell
│       ├── pages/              # Admin, Accounts, Client, Auth, and Shared pages
│       ├── services/           # Axios client & typed CRM API wrappers
│       └── utils/              # Currency, date, and file download helpers
├── server/                     # Express + TypeScript backend
│   └── src/
│       ├── config/             # Environment validation, DB connection, seed script
│       ├── middleware/         # JWT auth, RBAC, validation, error handler
│       ├── modules/            # Modular domain services, models, and routes
│       │   ├── auth/           ├── clients/          ├── company-accounts/
│       │   ├── chart-of-accounts/ ├── wallets/       ├── ledger/
│       │   ├── deposits/       ├── bookings/         ├── booking-payments/
│       │   ├── approvals/      ├── audit-logs/       ├── notifications/
│       │   ├── reconciliation/ ├── reports/          ├── settings/
│       │   ├── users/          └── google-sheets/
│       ├── tests/              # Phase 1–5 integration test suites
│       └── utils/              # Transaction hooks, money math, ID generators
├── docs/                       # Architecture, PRD, database, and financial rules
├── .gitignore
└── package.json                # Root workspace scripts
```

---

## Documentation

- [PRD.md](./docs/PRD.md) — Product requirements, roles, and workflows
- [ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Backend and frontend system architecture
- [DATABASE.md](./docs/DATABASE.md) — MongoDB collections, schemas, and indexes
- [FINANCIAL_RULES.md](./docs/FINANCIAL_RULES.md) — Double-entry rules, chart of accounts, and wallet math
- [PERMISSIONS.md](./docs/PERMISSIONS.md) — RBAC matrix, granular permissions, and maker-checker rules
- [DEVELOPMENT_PHASES.md](./docs/DEVELOPMENT_PHASES.md) — Phased implementation plan
- [PROJECT_PROGRESS.md](./docs/PROJECT_PROGRESS.md) — Phase completion log and verification status

---

## Getting Started

### Prerequisites
- **Node.js** v18+ (v20+ recommended)
- **MongoDB** (Atlas or local Replica Set, required for ACID transactions)

### 1. Install Dependencies
```bash
npm --prefix server install
npm --prefix client install
```

### 2. Configure Environment
Copy [server/.env.example](./server/.env.example) to `server/.env` and update your MongoDB URI and JWT secrets:
```bash
cp server/.env.example server/.env
```

### 3. Seed Initial Data
Seeds the default Chart of Accounts, System Settings, Admin, Accounts Officer, Company Account, and sample Clients:
```bash
npm run seed
```

### 4. Run Development Servers
```bash
# Terminal 1 — Backend API (http://localhost:5000)
npm run dev:server

# Terminal 2 — Frontend App (http://localhost:5173)
npm run dev:client
```

### 5. Build, Typecheck & Test
```bash
npm run typecheck
npm run build
npm test
```
