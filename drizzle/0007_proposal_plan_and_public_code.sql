BEGIN;

-- Plano comercial detalhado + código público compartilhável da proposta.
ALTER TABLE proposals
  ADD COLUMN public_code text,
  ADD COLUMN items jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN discount_cents bigint NOT NULL DEFAULT 0
    CHECK (discount_cents >= 0),
  ADD COLUMN payment_terms text NOT NULL DEFAULT '',
  ADD COLUMN deadline_days integer NOT NULL DEFAULT 0
    CHECK (deadline_days >= 0),
  ADD COLUMN counter_proposal_message text,
  ADD COLUMN counter_proposed_at timestamp with time zone;

-- Backfill determinístico para propostas legadas antes da restrição única.
UPDATE proposals
SET public_code = 'PROP-' || upper(substr(md5(id), 1, 6))
WHERE public_code IS NULL;

ALTER TABLE proposals
  ALTER COLUMN public_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS proposals_public_code_idx
  ON proposals (public_code);

COMMIT;
