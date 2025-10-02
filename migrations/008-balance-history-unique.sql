-- Ensure idempotency for balance credits/debits per transaction
-- Adds a unique constraint on (transaction_type, transaction_id)

CREATE UNIQUE INDEX IF NOT EXISTS uniq_balance_history_tx
ON balance_history(transaction_type, transaction_id);
