ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS client_phone text;
