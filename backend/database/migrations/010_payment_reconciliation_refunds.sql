-- Phase 4D payment reconciliation and refund tracking. Existing payment records are preserved.
ALTER TABLE subscription_payments
  ADD COLUMN reconciliation_status VARCHAR(32) NOT NULL DEFAULT 'normal',
  ADD COLUMN paystack_transaction_id VARCHAR(40) NULL,
  ADD COLUMN paystack_amount BIGINT UNSIGNED NULL,
  ADD COLUMN paystack_requested_amount BIGINT UNSIGNED NULL,
  ADD COLUMN paystack_fees BIGINT UNSIGNED NULL,
  ADD COLUMN refund_status VARCHAR(24) NOT NULL DEFAULT 'not_requested',
  ADD COLUMN refund_reference VARCHAR(100) NULL,
  ADD COLUMN refunded_amount BIGINT UNSIGNED NULL,
  ADD COLUMN refunded_at DATETIME NULL,
  ADD COLUMN reconciled_at DATETIME NULL,
  ADD INDEX idx_subscription_payments_reconciliation (reconciliation_status,refund_status);
