BEGIN;

ALTER TABLE galleries
  RENAME COLUMN extra_photo_unit_price_cents TO photo_price_cents;

ALTER TABLE galleries
  ADD COLUMN included_videos integer NOT NULL DEFAULT 0
    CHECK (included_videos >= 0),
  ADD COLUMN discount_min_quantity integer NOT NULL DEFAULT 0
    CHECK (discount_min_quantity >= 0),
  ADD COLUMN video_price_cents bigint NOT NULL DEFAULT 0
    CHECK (video_price_cents >= 0),
  ADD COLUMN cover_photo_id text;

-- Preserve existing discounts as a one-item threshold in public event albums.
UPDATE galleries
SET discount_min_quantity = 1
WHERE discount_percent > 0;

ALTER TABLE galleries
  ADD CONSTRAINT galleries_cover_photo_id_fk
  FOREIGN KEY (cover_photo_id) REFERENCES gallery_photos(id)
  ON DELETE SET NULL;

ALTER TABLE gallery_photos
  ADD COLUMN media_type text NOT NULL DEFAULT 'PHOTO'
    CHECK (media_type IN ('PHOTO', 'VIDEO'));

COMMIT;
