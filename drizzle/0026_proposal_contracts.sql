CREATE TABLE proposal_contracts (
  proposal_id text PRIMARY KEY REFERENCES proposals(id) ON DELETE CASCADE,
  clauses text NOT NULL
);
