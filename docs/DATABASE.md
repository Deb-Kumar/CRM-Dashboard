# Database Architecture (MongoDB & Mongoose)

All monetary fields end in `Minor` (integer minor units, e.g. paise for `INR`). All collections use `timestamps: true` (`createdAt`, `updatedAt`).

## Collections Overview (18 Core Collections)

### 1. `users`
- `_id`, `name`, `email` (unique, lowercase), `passwordHash` (select: false), `role` (`ADMIN | ACCOUNTS | CLIENT`), `permissions` (`string[]`), `clientId` (ref `Client`, nullable), `status` (`ACTIVE | INACTIVE | LOCKED`), `refreshTokenHashes` (`{ tokenHash, familyId, expiresAt }[]`, select: false), `lastLoginAt`, `passwordChangedAt`.
- Indexes: `{ email: 1 }` unique, `{ role: 1, status: 1 }`, `{ clientId: 1 }`.

### 2. `clients`
- `_id`, `clientCode` (unique, e.g. `CL-0001`), `clientName`, `companyName`, `email` (unique), `phone`, `address`, `status` (`ACTIVE | SUSPENDED | INACTIVE`), `assignedCreditLimitMinor`, `minBalanceMinor`, `allowCreditBooking` (boolean), `createdBy` (ref `User`).
- Indexes: `{ clientCode: 1 }` unique, `{ email: 1 }` unique, `{ status: 1 }`.

### 3. `company_accounts`
- `_id`, `accountCode` (unique, e.g. `ACC-0001`), `accountName`, `accountType` (`BANK | CASH | OTHER`), `bankName`, `accountNumber` (masked on read unless privileged), `currency` (`INR`), `openingBalanceMinor`, `currentBalanceMinor`, `coaAccountId` (ref `ChartOfAccount`), `status` (`ACTIVE | INACTIVE`), `createdBy`.
- Indexes: `{ accountCode: 1 }` unique, `{ accountType: 1, status: 1 }`.

### 4. `chart_of_accounts`
- `_id`, `code` (unique, e.g. `1010`, `2100`), `name`, `category` (`ASSET | LIABILITY | EQUITY | REVENUE | EXPENSE`), `normalBalance` (`DEBIT | CREDIT`), `isSystem` (boolean), `isActive` (boolean), `description`.
- Indexes: `{ code: 1 }` unique, `{ category: 1 }`.

### 5. `client_wallets`
- `_id`, `clientId` (unique ref `Client`), `currency` (`INR`), `prepaidBalanceMinor` (derived/cached), `outstandingReceivableMinor` (derived/cached), `reservedAmountMinor` (active uncharged booking holds), `totalDepositsMinor`, `totalPrepaidUsedMinor`, `totalCreditUsedMinor`, `totalRefundCreditedMinor`, `lastTransactionAt`.
- Indexes: `{ clientId: 1 }` unique.

### 6. `ledger_transactions`
- `_id`, `transactionNumber` (unique, e.g. `TXN-2026-000001`), `idempotencyKey` (unique), `transactionDate`, `transactionType` (`OPENING_BALANCE | DEPOSIT | BOOKING_CHARGE | SUPPLIER_PAYMENT | CLIENT_REPAYMENT | SUPPLIER_REFUND | CLIENT_REFUND | EXPENSE | ACCOUNT_TRANSFER | ADJUSTMENT | REVERSAL`), `referenceType`, `referenceId`, `description`, `currency`, `totalDebitMinor`, `totalCreditMinor`, `status` (`POSTED | REVERSED`), `reversedByTransactionId` (ref `LedgerTransaction`), `reversesTransactionId` (ref `LedgerTransaction`), `createdBy` (ref `User`), `approvedBy` (ref `User`).
- Indexes: `{ transactionNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique, `{ transactionDate: -1 }`, `{ referenceType: 1, referenceId: 1 }`, `{ transactionType: 1, status: 1 }`.

### 7. `ledger_entries`
- `_id`, `entryNumber` (unique, e.g. `ENT-000001`), `transactionId` (ref `LedgerTransaction`), `coaAccountId` (ref `ChartOfAccount`), `companyAccountId` (ref `CompanyAccount`, nullable), `clientId` (ref `Client`, nullable), `debitMinor` (>= 0), `creditMinor` (>= 0), `currency`, `transactionDate`, `referenceType`, `referenceId`, `description`, `createdBy` (ref `User`).
- Constraint: Each entry must have either `debitMinor > 0 && creditMinor === 0` or `creditMinor > 0 && debitMinor === 0`.
- Indexes: `{ entryNumber: 1 }` unique, `{ transactionId: 1 }`, `{ coaAccountId: 1, transactionDate: -1 }`, `{ companyAccountId: 1, transactionDate: -1 }`, `{ clientId: 1, transactionDate: -1 }`, `{ referenceType: 1, referenceId: 1 }`.

### 8. `deposits`
- `_id`, `depositCode` (unique, e.g. `DEP-000001`), `clientId` (ref `Client`), `amountMinor`, `currency`, `paymentMethod` (`BANK_TRANSFER | UPI | NEFT | RTGS | IMPS | CHEQUE | CASH | CARD | OTHER`), `paymentReference`, `companyAccountId` (ref `CompanyAccount`, set at verification/submission), `status` (`REQUESTED | UNDER_REVIEW | APPROVED | REJECTED`), `notes`, `rejectionReason`, `ledgerTransactionId` (ref `LedgerTransaction`), `statusHistory` (`{ status, changedBy, changedAt, note }[]`), `createdBy`, `verifiedBy`, `approvedBy`, `approvedAt`.
- Indexes: `{ depositCode: 1 }` unique, `{ clientId: 1, status: 1 }`, `{ status: 1, createdAt: -1 }`, `{ companyAccountId: 1 }`.

### 9. `bookings`
- `_id`, `bookingCode` (unique, e.g. `BK-000001`), `clientId` (ref `Client`), `bookingType` (`HOTEL | FLIGHT | OTHER`), `serviceDetails` (typed subdocument for hotel/flight/other), `supplierDetails` (`{ supplierName, supplierRef, contact }`), `bookingAmountMinor`, `clientChargeMinor`, `supplierCostMinor`, `profitMarkupMinor`, `currency`, `fundingBreakdown` (`{ prepaidUsedMinor, creditUsedMinor }`), `paymentStatus` (`PENDING | APPROVED | PROCESSING | PAID | FAILED | CANCELLED`), `bookingStatus` (`REQUESTED | UNDER_REVIEW | APPROVED | CONFIRMED | COMPLETED | REJECTED | CANCELLED | FAILED | REFUND_PENDING | PARTIALLY_REFUNDED | REFUNDED`), `isChargedToClient` (boolean), `chargeTransactionId`, `statusHistory`, `cancellationReason`, `rejectionReason`, `createdBy`, `approvedBy`, `confirmedBy`.
- Indexes: `{ bookingCode: 1 }` unique, `{ clientId: 1, bookingStatus: 1 }`, `{ bookingType: 1, bookingStatus: 1 }`, `{ paymentStatus: 1 }`, `{ createdAt: -1 }`.

### 10. `booking_payments`
- `_id`, `paymentCode` (unique, e.g. `PAY-000001`), `bookingId` (ref `Booking`), `clientId` (ref `Client`), `companyAccountId` (ref `CompanyAccount`), `amountMinor`, `currency`, `paymentMethod`, `supplierReference`, `status` (`PENDING | APPROVED | PROCESSING | PAID | FAILED | CANCELLED`), `paidAt`, `ledgerTransactionId`, `statusHistory`, `notes`, `createdBy`, `approvedBy`.
- Indexes: `{ paymentCode: 1 }` unique, `{ bookingId: 1 }`, `{ clientId: 1 }`, `{ companyAccountId: 1 }`, `{ status: 1 }`.

### 11. `refunds`
- `_id`, `refundCode` (unique, e.g. `REF-000001`), `bookingId` (ref `Booking`), `clientId` (ref `Client`), `requestedAmountMinor`, `supplierRefundAmountMinor`, `clientRefundAmountMinor`, `supplierRefundReceived` (boolean), `supplierCompanyAccountId` (ref `CompanyAccount`), `supplierRefundReference`, `supplierRefundTxnId`, `clientRefundMode` (`PREPAID_CREDIT | RECEIVABLE_OFFSET | BANK_PAYOUT`), `clientCompanyAccountId` (if payout), `clientRefundTxnId`, `status` (`REQUESTED | UNDER_REVIEW | APPROVED | PROCESSING | COMPLETED | REJECTED | FAILED | PARTIALLY_REFUNDED`), `reason`, `rejectionReason`, `statusHistory`, `createdBy`, `approvedBy`, `processedBy`.
- Indexes: `{ refundCode: 1 }` unique, `{ bookingId: 1 }`, `{ clientId: 1, status: 1 }`, `{ status: 1 }`.

### 12. `expenses`
- `_id`, `expenseCode` (unique, e.g. `EXP-000001`), `category` (`OFFICE | EMPLOYEE | TRAVEL | BANK_CHARGES | OPERATIONAL | OTHER`), `companyAccountId` (ref `CompanyAccount`), `amountMinor`, `currency`, `expenseDate`, `vendorName`, `referenceNumber`, `description`, `status` (`PENDING | APPROVED | REJECTED | PAID`), `ledgerTransactionId`, `statusHistory`, `createdBy`, `approvedBy`.
- Indexes: `{ expenseCode: 1 }` unique, `{ category: 1, expenseDate: -1 }`, `{ companyAccountId: 1 }`, `{ status: 1 }`.

### 13. `invoices`
- `_id`, `invoiceNumber` (unique, e.g. `INV-2026-000001`), `clientId` (ref `Client`), `bookingId` (ref `Booking`, nullable), `invoiceType` (`BOOKING_INVOICE | RECEIPT | CREDIT_NOTE`), `lineItems` (`{ description, quantity, unitMinor, totalMinor }[]`), `totalMinor`, `currency`, `status` (`ISSUED | PAID | PARTIALLY_PAID | VOID`), `issuedAt`, `dueDate`, `createdBy`.
- Indexes: `{ invoiceNumber: 1 }` unique, `{ clientId: 1, issuedAt: -1 }`, `{ bookingId: 1 }`.

### 14. `approval_requests`
- `_id`, `requestCode` (unique, e.g. `APR-000001`), `requestType` (`DEPOSIT | BOOKING | EXPENSE | ACCOUNT_TRANSFER | CREDIT_LIMIT_CHANGE | BALANCE_ADJUSTMENT | REFUND | BOOKING_PAYMENT`), `entityType`, `entityId`, `clientId` (nullable), `amountMinor` (nullable), `payload` (mixed snapshot), `reason`, `status` (`PENDING | APPROVED | REJECTED | CANCELLED`), `makerId` (ref `User`), `checkerId` (ref `User`), `decisionNote`, `decidedAt`.
- Indexes: `{ requestCode: 1 }` unique, `{ status: 1, requestType: 1 }`, `{ entityType: 1, entityId: 1 }`, `{ makerId: 1 }`.

### 15. `audit_logs` (append-only)
- `_id`, `userId` (ref `User`), `userRole`, `action`, `module`, `entityType`, `entityId`, `previousState`, `newState`, `reason`, `metadata` (`{ ip, userAgent, requestId }`), `createdAt`.
- Indexes: `{ createdAt: -1 }`, `{ userId: 1, createdAt: -1 }`, `{ module: 1, action: 1 }`, `{ entityType: 1, entityId: 1 }`.

### 16. `notifications`
- `_id`, `recipientUserId` (ref `User`, nullable for role broadcast), `recipientRole` (`ADMIN | ACCOUNTS | CLIENT`, nullable), `clientId` (nullable), `type`, `title`, `message`, `entityType`, `entityId`, `isRead` (boolean), `readAt`, `createdAt`.
- Indexes: `{ recipientUserId: 1, isRead: 1, createdAt: -1 }`, `{ recipientRole: 1, createdAt: -1 }`.

### 17. `reconciliation_records`
- `_id`, `reconciliationCode` (unique, e.g. `REC-000001`), `companyAccountId` (ref `CompanyAccount`), `periodStart`, `periodEnd`, `statementOpeningMinor`, `statementClosingMinor`, `systemClosingMinor`, `differenceMinor`, `status` (`IN_PROGRESS | RECONCILED | DISCREPANCY`), `items` (`{ statementDate, statementRef, description, statementAmountMinor, direction, matchStatus: 'MATCHED' | 'UNMATCHED_BANK' | 'UNMATCHED_LEDGER' | 'DIFFERENCE', matchedLedgerEntryId, notes }[]`), `createdBy`, `completedBy`, `completedAt`.
- Indexes: `{ reconciliationCode: 1 }` unique, `{ companyAccountId: 1, periodEnd: -1 }`, `{ status: 1 }`.

### 18. `system_settings`
- `_id`, `key` (unique, `'GLOBAL'`), `companyProfile` (`{ name, email, phone, address, taxId, defaultCurrency }`), `approvalThresholds` (`{ highValueBookingMinor, highValueExpenseMinor, largeTransferMinor, requireMakerChecker }`), `creditPolicies` (`{ defaultCreditLimitMinor, defaultMinBalanceMinor, blockOverdueClients, allowCreditBookingByDefault }`), `updatedBy`.
- Indexes: `{ key: 1 }` unique.
