BEGIN;

-- Coleções editoriais do portfólio com capa própria opcional.
CREATE TABLE IF NOT EXISTS portfolio_collections (
  id text PRIMARY KEY NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  cover_image_url text,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  published boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS portfolio_collections_published_idx
  ON portfolio_collections (published, sort_order);

-- Galeria de imagens ordenadas por ensaio (image_url permanece como capa).
ALTER TABLE portfolio_items
  ADD COLUMN images jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN collection_id text;

ALTER TABLE portfolio_items
  ADD CONSTRAINT portfolio_items_collection_id_fk
  FOREIGN KEY (collection_id) REFERENCES portfolio_collections(id)
  ON DELETE SET NULL;

UPDATE portfolio_items
SET images = jsonb_build_array(image_url)
WHERE jsonb_array_length(images) = 0;

CREATE INDEX IF NOT EXISTS portfolio_collection_idx
  ON portfolio_items (collection_id);

-- Imagem de referência opcional nos depoimentos.
ALTER TABLE testimonials
  ADD COLUMN image_url text;

COMMIT;
