BEGIN;

ALTER TABLE site_content
  ADD COLUMN studio_name text NOT NULL DEFAULT '',
  ADD COLUMN studio_location text NOT NULL DEFAULT '',
  ADD COLUMN studio_email text NOT NULL DEFAULT '',
  ADD COLUMN instagram_handle text NOT NULL DEFAULT '';

COMMIT;
