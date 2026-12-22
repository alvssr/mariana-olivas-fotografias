BEGIN;

CREATE TABLE admin_credentials (
  id text PRIMARY KEY,
  password_hash text,
  version integer NOT NULL DEFAULT 0
);

INSERT INTO admin_credentials (id) VALUES ('studio');

ALTER TABLE admin_sessions
  ADD COLUMN credential_version integer NOT NULL DEFAULT 0;

COMMIT;
