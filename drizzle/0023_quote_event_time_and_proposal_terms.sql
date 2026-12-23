ALTER TABLE quote_requests
  ADD COLUMN IF NOT EXISTS event_time text;

ALTER TABLE proposals
  ADD COLUMN IF NOT EXISTS service_details jsonb,
  ADD COLUMN IF NOT EXISTS extra_hour_price_cents bigint;
