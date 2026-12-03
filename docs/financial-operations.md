# Financial operations

## Payment attempts and ledger allocation

Each checkout retry creates a new immutable `PaymentAttempt`; its provider reference is never overwritten. Successful captures confirm the order and post one balanced ledger transaction from the order's persisted pricing snapshot. Restaurant proceeds remain in `RESTAURANT_SETTLEMENT_PAYABLE`, platform fees and recorded commissions go to `PLATFORM_REVENUE`, and the rider share remains pending until delivery completion. Delivery completion moves the recorded rider amount to that rider's available wallet balance in the same database transaction as the status change.

The PostgreSQL ledger triggers reject unbalanced postings and edits to posted entries. Use a compensating transaction to correct a posted entry. Amounts in the ledger and wallet API are integer minor units (kobo); persisted two-decimal amounts are parsed without floating-point arithmetic.

## Wallet API

Authenticated customers and riders can use:

- `GET /api/v1/wallet/banks`
- `GET /api/v1/wallet/bank-accounts`
- `POST /api/v1/wallet/bank-accounts` with an `Idempotency-Key`
- `GET /api/v1/wallet/summary`
- `GET /api/v1/wallet/transactions?limit=50`
- `POST /api/v1/wallet/withdrawals` with an `Idempotency-Key`

Bank account numbers and Paystack recipient codes are encrypted at rest. Responses contain only the masked account number and the verified account holder name. The owner identity comes from the authenticated session. The server resolves the bank code and account through Paystack.

Withdrawals reserve available funds in a database transaction before contacting Paystack. A timeout or other uncertain outcome stays in reconciliation and is never retried as a new transfer. Verified Paystack transfer webhooks settle, release, or restore reserved funds idempotently. Admins can reconcile a withdrawal with `POST /api/v1/admin/withdrawals/:withdrawalId/reconcile` and a required audit reason.

## Deployment and operational limits

Apply the checked-in Prisma migrations before deploying the backend. Configure `KYC_ENCRYPTION_KEY` with a unique 32-byte hexadecimal key and protect backups that contain encrypted bank data. Configure a real Paystack secret key and webhook URL before enabling bank registration or withdrawals. Mock integrations are not accepted for these operations.

The repository does not define refund-to-wallet eligibility, a bonus issuance policy, coupon entitlement rules, restaurant payout cadence, or withdrawal limits. The current refund service retains its existing Paystack refund behavior. No customer top-up or automatic restaurant payout is provided. Restaurant payable balances are recorded for reporting and require an approved settlement policy and operator workflow before any transfer is initiated.

When a provider call times out during bank-recipient creation, the bank row remains pending and the same idempotency key will not create a duplicate recipient. Reconcile the Paystack recipient before allowing a new registration attempt. Do not manually mark the row verified without matching the account and recipient at the provider.

See [deployment instructions](deployment.md) for CI, Nginx, migration, and service setup. Production migrations, external transfers, and deployment were not run as part of this code change.
