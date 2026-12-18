BEGIN;

-- Preserva vínculos legados que só estavam registrados na foto.
WITH missing_links AS (
  SELECT purchase.id AS order_id, jsonb_agg(photo.id ORDER BY photo.id) AS photo_ids
  FROM gallery_photos AS photo
  JOIN galleries AS gallery ON gallery.id = photo.gallery_id
  JOIN orders AS purchase
    ON purchase.id = photo.order_id AND purchase.gallery_id = photo.gallery_id
  WHERE gallery.type = 'PUBLIC_EVENT'
    AND purchase.type = 'ALBUM'
    AND NOT (purchase.photo_ids ? photo.id)
  GROUP BY purchase.id
)
UPDATE orders AS purchase
SET photo_ids = purchase.photo_ids || missing_links.photo_ids
FROM missing_links
WHERE purchase.id = missing_links.order_id;

-- A compra pública pertence ao pedido. Reservas por foto ficam no fluxo privado.
UPDATE gallery_photos AS photo
SET order_id = NULL, paid = false, selected = false
FROM galleries AS gallery
WHERE gallery.id = photo.gallery_id AND gallery.type = 'PUBLIC_EVENT'
  AND (photo.order_id IS NOT NULL OR photo.paid OR photo.selected);

COMMIT;
