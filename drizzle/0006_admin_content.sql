BEGIN;

-- Ordem editorial explícita para o portfólio (admin).
ALTER TABLE portfolio_items
  ADD COLUMN sort_order integer NOT NULL DEFAULT 0
    CHECK (sort_order >= 0);

-- Depoimentos curados pela fotógrafa (ADR-0010).
CREATE TABLE IF NOT EXISTS testimonials (
  id text PRIMARY KEY NOT NULL,
  client_name text NOT NULL,
  content text NOT NULL,
  rating integer CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  featured boolean DEFAULT false NOT NULL,
  published boolean DEFAULT false NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL CHECK (sort_order >= 0),
  created_at timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS testimonials_published_idx
  ON testimonials (published, sort_order);

COMMIT;
