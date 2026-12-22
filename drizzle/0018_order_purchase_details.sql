ALTER TABLE "orders"
  ADD COLUMN "discount_cents" bigint,
  ADD COLUMN "refunded_at" timestamp with time zone;
