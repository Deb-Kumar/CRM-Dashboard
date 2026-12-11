# System Architecture

## 1. High-Level Architecture

The system follows a clean modular monolith on the backend and a feature-based SPA on the frontend, communicating over REST JSON APIs (`/api/v1/...`).

```text
[React + Vite + Tailwind + TanStack Query SPA]
                 │  HTTPS / JSON + Bearer JWT + Refresh Cookie/Token
                 ▼
[Express.js API Gateway & Middleware Layer]
  ├── Security (helmet, cors, rate-limit, request-id)
  ├── Auth Middleware (JWT verification -> req.user from DB)
  ├── RBAC & Permission Guards (requireRole, requirePermission)
  ├── Client Isolation Guard (enforces req.user.clientId)
  └── Zod Request Validation & Centralized Error Handler
                 │
                 ▼
[Domain Service Layer (Feature Modules)]
  ├── Accounting Core: ledger, chart-of-accounts, wallets, company-accounts
  ├── Business Workflows: deposits, bookings, booking-payments, refunds, expenses
  ├── Governance: approvals, audit-logs, notifications, settings
  └── Analytics & Ops: reports, reconciliation, invoices
                 │
                 ▼
[MongoDB (Replica Set) via Mongoose]
  └── Multi-document ACID Transactions (session.withTransaction)
```

## 2. Backend Module Layout (`server/src/`)

```text
server/src/
├── config/          # env, db connection, constants
├── middleware/      # auth, rbac, permissions, validate, errorHandler, rateLimit
├── modules/
│   ├── auth/
│   ├── users/
│   ├── clients/
│   ├── company-accounts/
│   ├── chart-of-accounts/
│   ├── wallets/
│   ├── ledger/
│   ├── deposits/
│   ├── bookings/
│   ├── booking-payments/
│   ├── refunds/
│   ├── expenses/
│   ├── invoices/
│   ├── approvals/
│   ├── notifications/
│   ├── reports/
│   ├── reconciliation/
│   ├── audit-logs/
│   └── settings/
├── utils/           # money (minor units), idGenerator, pagination, asyncHandler, AppError
├── validators/      # shared zod schemas
├── types/           # Express request augmentations & shared DTOs
├── app.ts
└── server.ts
```

### Module Responsibility Boundaries
- **Routes**: Wire HTTP verbs, auth/permission middleware, and Zod validation.
- **Controllers**: Parse validated input, call service methods, format standard `{ success, data, meta }` responses. Zero accounting math in controllers.
- **Services**: Own business rules, state machine transitions, MongoDB ACID transactions, calls to `ledgerService`, `auditLogService`, and `notificationService`.
- **Models**: Mongoose schemas, indexes, and enum constraints.

## 3. Frontend Architecture (`client/src/`)

```text
client/src/
├── app/             # providers (QueryClient, Theme, Auth, Toast), App router
├── components/
│   ├── ui/          # reusable accessible primitives (Button, Card, Table, Dialog, Badge, etc.)
│   ├── common/      # PageHeader, StatCard, StatusBadge, EmptyState, ConfirmDialog, DataTable
│   ├── charts/      # Recharts wrappers
│   └── forms/       # Form fields integrated with React Hook Form + Zod
├── layouts/         # AuthLayout, DashboardLayout (Sidebar, Topbar, Breadcrumbs, ThemeToggle, Notifications)
├── pages/
│   ├── auth/        # Login
│   ├── admin/       # 15 Admin pages
│   ├── accounts/    # 11 Accounts pages
│   └── client/      # 9 Client pages
├── features/        # Feature-specific hooks, modals, drawers, API hooks
├── hooks/           # useAuth, useTheme, usePermissions, useDebounce
├── services/        # Axios instance with JWT interceptors + refresh queue, module API clients
├── schemas/         # Zod form schemas
├── utils/           # currency formatting (paise -> INR), date helpers, download helpers
├── types/           # TypeScript interfaces matching backend DTOs
└── routes/          # Role-guarded & permission-guarded route definitions
```

## 4. Key Architectural Decisions

1. **Integer Minor Units**: All monetary amounts are stored and computed in integer paise (`1 INR = 100 paise`). Display formatting converts minor units to formatted INR only in the UI/export layer.
2. **Ledger-First Balance Integrity**: `company_accounts.currentBalanceMinor` and `client_wallets` cached totals are updated atomically *only* inside the same MongoDB transaction that posts balanced `ledger_entries`. Verification queries can recompute balances directly from `ledger_entries`.
3. **Idempotency Keys**: Every financial posting accepts/derives a deterministic `idempotencyKey` (unique index on `ledger_transactions`) preventing double-posting on retries or concurrent clicks.
4. **Extensibility for Booking Types**: `bookings` stores a typed `bookingType` (`HOTEL | FLIGHT | OTHER`) and a structured `serviceDetails` payload validated per type, while all financial orchestration delegates to a type-agnostic `bookingFinancialService`.
