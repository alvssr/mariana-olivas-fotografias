BEGIN;

ALTER TABLE gallery_photos
  ADD COLUMN IF NOT EXISTS included_in_package boolean NOT NULL DEFAULT false;

UPDATE gallery_photos AS photo
SET order_id = NULL, paid = false, selected = false
FROM orders AS previous
WHERE photo.order_id = previous.id AND previous.status = 'REFUNDED';

-- Preserve active legacy orders before accepting new reservations.
WITH candidates AS (
  SELECT DISTINCT ON (photo.id) photo.id AS photo_id, existing.id AS order_id,
    existing.status IN ('PAID', 'DELIVERED') AS paid
  FROM orders AS existing
  CROSS JOIN LATERAL jsonb_array_elements_text(existing.photo_ids) AS item(photo_id)
  JOIN gallery_photos AS photo
    ON photo.id = item.photo_id AND photo.gallery_id = existing.gallery_id
  WHERE photo.order_id IS NULL AND NOT photo.paid AND NOT photo.included_in_package
    AND (
      existing.status IN ('PENDING', 'AWAITING_PAYMENT', 'PAID', 'DELIVERED')
      OR (existing.status = 'FAILED' AND EXISTS (
        SELECT 1 FROM transactions WHERE order_id = existing.id
      ))
    )
  ORDER BY photo.id, (existing.status IN ('PAID', 'DELIVERED')) DESC, existing.created_at, existing.id
)
UPDATE gallery_photos AS photo SET order_id = candidates.order_id,
  paid = candidates.paid, selected = photo.selected OR candidates.paid
FROM candidates WHERE photo.id = candidates.photo_id AND photo.order_id IS NULL;

CREATE INDEX IF NOT EXISTS gallery_photos_order_idx ON gallery_photos (order_id);

COMMIT;
