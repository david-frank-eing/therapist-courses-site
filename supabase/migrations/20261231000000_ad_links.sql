-- "What worked": a saved list of the links made for each publication (31/12/2026), so the admin can copy a link again
-- and remember what each tag means ("fb2 = the workshop post"). Run AFTER 20261215000000_workshop_page_stats.sql.
-- Safe to run twice. Deletes no data. Admins only. No Hebrew text in this file.

CREATE TABLE IF NOT EXISTS public.ad_links (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page        TEXT NOT NULL CHECK (page IN ('welcome', 'join', 'start', 'ws')),
  tag         TEXT NOT NULL CHECK (tag ~ '^[a-z0-9_-]{1,20}$'),
  note        TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 120),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (page, tag)
);

ALTER TABLE public.ad_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ad_links FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ad_links TO authenticated;

DROP POLICY IF EXISTS "admins manage ad links" ON public.ad_links;
CREATE POLICY "admins manage ad links" ON public.ad_links
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- check: the table is closed to guests, and only admins pass the policy
SELECT
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ad_links'::regclass) AS table_rls_on,
  has_table_privilege('anon', 'public.ad_links', 'SELECT') AS guest_can_read,
  (SELECT count(*) FROM pg_policies WHERE tablename = 'ad_links') AS policies;
