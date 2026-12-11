# Financial CRM & Booking Management System

A production-quality **Financial CRM and Booking Management System** built on the MERN stack (MongoDB, Express.js, React.js, Node.js) with TypeScript, double-entry accounting, multi-account company treasury management, prepaid & credit client wallets, modular hotel/flight booking workflows, maker-checker approvals, immutable audit logging, and real-time role-based dashboards.

## Key Capabilities

- **Double-Entry Accounting Engine**: Immutable, balanced journal transactions (`debitMinor === creditMinor`), integer minor-unit (paise) arithmetic, idempotency protection, reversal-only corrections, and MongoDB ACID transactions.
- **Role-Based & Permission-Based Access Control**: Strict separation between **ADMIN**, **ACCOUNTS**, and **CLIENT** roles, with granular permissions and backend-enforced client data isolation.
- **Company Treasury Management**: Multiple Bank, Cash, and Other financial accounts with ledger-derived balances, inter-account transfers, statements, and bank reconciliation.
- **Client Wallet & Credit Engine**: Separate tracking of Client Prepaid Liability, Assigned Credit Limit, Client Receivables, and Available Spending Power with prepaid-first waterfall rules.
- **Modular Booking & Payment Lifecycle**: Hotel, Flight, and extensible `OTHER` bookings where booking confirmation, client financial charge, supplier cost accrual, supplier payout, and refunds are tracked distinctly.
- **Maker-Checker Approvals & Audit Trail**: Configurable threshold-based approvals, self-approval prevention, in-app notifications, and append-only audit logs.
- **Reporting & Exports**: Live financial dashboards and CSV, Excel (`.xlsx`), and PDF exports streamed directly without external file storage.

## Technology Stack

- **Backend**: Node.js, Express.js, TypeScript, MongoDB, Mongoose, JWT (access + rotating refresh tokens), bcrypt, Zod, ExcelJS, PDFKit
- **Frontend**: React.js, Vite, TypeScript, Tailwind CSS, shadcn/ui-style accessible primitives, Lucide React, React Router, TanStack Query, React Hook Form, Zod, Recharts, Axios
- **Testing**: Vitest, Supertest, MongoMemoryReplSet (real MongoDB replica-set transactions in tests)

## Repository Structure

```text
d:\NEED82\
├── server/                 # Express + TypeScript backend
├── client/                 # React + Vite + TypeScript frontend
├── README.md
├── PRD.md
├── ARCHITECTURE.md
├── DATABASE.md
├── FINANCIAL_RULES.md
├── PERMISSIONS.md
├── DEVELOPMENT_PHASES.md
└── PROJECT_PROGRESS.md
```

## Documentation Index

- [PRD.md](./docs/PRD.md) — Product requirements, roles, workflows, and acceptance criteria
- [ARCHITECTURE.md](./docs/ARCHITECTURE.md) — System, backend module, and frontend feature architecture
- [DATABASE.md](./docs/DATABASE.md) — MongoDB collections, schemas, relationships, and indexes
- [FINANCIAL_RULES.md](./docs/FINANCIAL_RULES.md) — Double-entry rules, chart of accounts, wallet math, and edge-case resolutions
- [PERMISSIONS.md](./docs/PERMISSIONS.md) — RBAC matrix, granular permissions, and maker-checker rules
- [DEVELOPMENT_PHASES.md](./docs/DEVELOPMENT_PHASES.md) — Phased implementation plan and verification gates
- [PROJECT_PROGRESS.md](./docs/PROJECT_PROGRESS.md) — Live phase completion log and test status

## Running Locally

1. Configure `server/.env` from [server/.env.example](./server/.env.example) pointing `MONGODB_URI` to a MongoDB Replica Set instance (required for multi-document ACID transactions).
2. Seed initial Chart of Accounts, Settings, Admin, Accounts, and sample Client records:
   ```bash
   npm run seed
   ```
3. Run development servers:
   ```bash
   npm run dev:server
   npm run dev:client
   ```
4. Run full typecheck, builds, and automated test suite:
   ```bash
   npm run typecheck
   npm run build
   npm test
   ```
