BEGIN;

-- Conteúdo editorial único da vitrine (bloco Hero e seção Sobre).
-- Linha singleton id = 'site'; campos vazios usam fallback da aplicação.
CREATE TABLE IF NOT EXISTS site_content (
  id text PRIMARY KEY NOT NULL,
  hero_image_url text,
  hero_image_alt text NOT NULL DEFAULT '',
  hero_kicker text NOT NULL DEFAULT '',
  hero_title text NOT NULL DEFAULT '',
  hero_description text NOT NULL DEFAULT '',
  hero_primary_cta_label text NOT NULL DEFAULT '',
  hero_secondary_cta_label text NOT NULL DEFAULT '',
  about_image_url text,
  about_image_alt text NOT NULL DEFAULT '',
  about_description text NOT NULL DEFAULT '',
  updated_at timestamp with time zone NOT NULL
);

COMMIT;
