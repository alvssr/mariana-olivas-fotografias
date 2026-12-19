ALTER TABLE "proposals"
  ADD COLUMN IF NOT EXISTS "service_type" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "duration_minutes" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "included_photos" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "extra_photo_price_cents" bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "travel_fee_cents" bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "scope_notes" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "payment_condition" text NOT NULL DEFAULT '';
