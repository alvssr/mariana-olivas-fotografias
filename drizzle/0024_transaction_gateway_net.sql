ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS gateway_net_cents bigint
  CHECK (gateway_net_cents BETWEEN 0 AND amount_cents);
