BEGIN;

-- Pending storage removals must survive deletion of the album.
CREATE TABLE IF NOT EXISTS gallery_media_cleanup (
  gallery_id text NOT NULL,
  object_key text NOT NULL,
  PRIMARY KEY (gallery_id, object_key)
);

COMMIT;
