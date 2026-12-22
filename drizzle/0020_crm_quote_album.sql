BEGIN;

ALTER TABLE quote_requests
  ADD COLUMN linked_gallery_id text REFERENCES galleries(id) ON DELETE SET NULL;

COMMIT;
