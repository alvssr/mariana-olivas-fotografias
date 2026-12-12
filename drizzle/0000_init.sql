-- Migration inicial: persistência real (Etapa 3)
-- Valores monetários em bigint (centavos). Idempotência garantida por
-- restrições de unicidade (Kleppmann, DDIA).

CREATE TABLE IF NOT EXISTS "quote_requests" (
  "id" text PRIMARY KEY NOT NULL,
  "client_name" text NOT NULL,
  "email" text NOT NULL,
  "phone" text NOT NULL,
  "event_type" text NOT NULL,
  "event_date" timestamp with time zone NOT NULL,
  "location" text NOT NULL,
  "message" text DEFAULT '' NOT NULL,
  "status" text NOT NULL,
  "linked_proposal_id" text,
  "created_at" timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS "quote_requests_email_idx"
  ON "quote_requests" ("email");

CREATE TABLE IF NOT EXISTS "proposals" (
  "id" text PRIMARY KEY NOT NULL,
  "quote_request_id" text NOT NULL,
  "title" text NOT NULL,
  "total_cents" bigint NOT NULL,
  "deposit_cents" bigint NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "status" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "sent_at" timestamp with time zone,
  "accepted_at" timestamp with time zone,
  "declined_at" timestamp with time zone,
  CONSTRAINT "proposals_quote_request_id_fk"
    FOREIGN KEY ("quote_request_id") REFERENCES "quote_requests" ("id")
    ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS "proposals_quote_request_idx"
  ON "proposals" ("quote_request_id");

CREATE TABLE IF NOT EXISTS "galleries" (
  "id" text PRIMARY KEY NOT NULL,
  "type" text NOT NULL,
  "title" text NOT NULL,
  "status" text NOT NULL,
  "pin_hash" text,
  "included_photos" integer DEFAULT 0 NOT NULL,
  "extra_photo_unit_price_cents" bigint DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "delivered_at" timestamp with time zone,
  "expires_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "gallery_photos" (
  "id" text PRIMARY KEY NOT NULL,
  "gallery_id" text NOT NULL,
  "file_name" text NOT NULL,
  "original_key" text NOT NULL,
  "preview_key" text,
  "width" integer NOT NULL,
  "height" integer NOT NULL,
  "selected" boolean DEFAULT false NOT NULL,
  "paid" boolean DEFAULT false NOT NULL,
  "order_id" text,
  "display_order" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "gallery_photos_gallery_id_fk"
    FOREIGN KEY ("gallery_id") REFERENCES "galleries" ("id")
    ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS "gallery_photos_gallery_idx"
  ON "gallery_photos" ("gallery_id", "display_order", "id");

CREATE TABLE IF NOT EXISTS "orders" (
  "id" text PRIMARY KEY NOT NULL,
  "type" text NOT NULL,
  "status" text NOT NULL,
  "client_email" text,
  "gallery_id" text,
  "photo_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "payment_method" text,
  "created_at" timestamp with time zone NOT NULL,
  "paid_at" timestamp with time zone,
  "cancelled_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "orders_client_email_idx" ON "orders" ("client_email");
CREATE INDEX IF NOT EXISTS "orders_created_at_idx" ON "orders" ("created_at");

CREATE TABLE IF NOT EXISTS "order_items" (
  "id" text PRIMARY KEY NOT NULL,
  "order_id" text NOT NULL,
  "description" text NOT NULL,
  "unit_price_cents" bigint NOT NULL,
  "quantity" integer NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "order_items_order_id_fk"
    FOREIGN KEY ("order_id") REFERENCES "orders" ("id")
    ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS "order_items_order_idx" ON "order_items" ("order_id");

CREATE TABLE IF NOT EXISTS "transactions" (
  "id" text PRIMARY KEY NOT NULL,
  "order_id" text NOT NULL,
  "amount_cents" bigint NOT NULL,
  "method" text NOT NULL,
  "status" text NOT NULL,
  "external_id" text,
  "created_at" timestamp with time zone NOT NULL,
  "processed_at" timestamp with time zone,
  CONSTRAINT "transactions_order_id_fk"
    FOREIGN KEY ("order_id") REFERENCES "orders" ("id")
    ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX IF NOT EXISTS "transactions_external_id_uq"
  ON "transactions" ("external_id");
CREATE INDEX IF NOT EXISTS "transactions_order_idx" ON "transactions" ("order_id");

CREATE TABLE IF NOT EXISTS "webhook_events" (
  "id" text PRIMARY KEY NOT NULL,
  "gateway_event_id" text NOT NULL,
  "provider" text NOT NULL,
  "event_type" text NOT NULL,
  "received_at" timestamp with time zone NOT NULL,
  "processed_at" timestamp with time zone
);

CREATE UNIQUE INDEX IF NOT EXISTS "webhook_events_gateway_event_uq"
  ON "webhook_events" ("gateway_event_id");

CREATE TABLE IF NOT EXISTS "idempotency_records" (
  "scope" text NOT NULL,
  "key" text NOT NULL,
  "value" jsonb NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  CONSTRAINT "idempotency_records_scope_key_pk" PRIMARY KEY ("scope", "key")
);

CREATE TABLE IF NOT EXISTS "portfolio_items" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "category" text NOT NULL,
  "image_url" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "featured" boolean DEFAULT false NOT NULL,
  "published" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS "portfolio_category_idx" ON "portfolio_items" ("category");
CREATE INDEX IF NOT EXISTS "portfolio_published_idx"
  ON "portfolio_items" ("published", "created_at");
