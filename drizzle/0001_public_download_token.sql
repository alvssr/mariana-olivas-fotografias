ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "download_token_hash" text;

CREATE UNIQUE INDEX IF NOT EXISTS "orders_download_token_hash_uq"
  ON "orders" ("download_token_hash");
