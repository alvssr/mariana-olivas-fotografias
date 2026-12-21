BEGIN;

-- Disputa/chargeback ativo suspende novas emissões de URLs de originais.
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "disputed_at" timestamp with time zone;

-- Sessões administrativas revogáveis no servidor (logout revoga antes do cookie).
CREATE TABLE IF NOT EXISTS "admin_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "subject" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "admin_sessions_subject_idx"
  ON "admin_sessions" ("subject");
CREATE INDEX IF NOT EXISTS "admin_sessions_expires_at_idx"
  ON "admin_sessions" ("expires_at");

COMMIT;
