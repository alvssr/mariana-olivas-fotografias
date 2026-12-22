BEGIN;

ALTER TABLE site_content
  ADD COLUMN studio_whatsapp text NOT NULL DEFAULT '';

COMMIT;
