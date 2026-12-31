-- Server-only access. Documents contain private Blob IDs, file names and sizes only.
CREATE TABLE public.hsa_expenses (
  owner_id text NOT NULL,
  id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  details jsonb NOT NULL,
  documents jsonb NOT NULL,
  PRIMARY KEY (owner_id, id)
);
ALTER TABLE public.hsa_expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hsa_expenses FROM PUBLIC, anonymous, authenticated;
