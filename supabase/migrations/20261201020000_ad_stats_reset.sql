-- "What worked": a reset button (01/12/2026). Run AFTER 20261201010000_ad_stats.sql. Safe to run twice.
-- A reset deletes nothing: it only remembers a moment, and the screen counts from it. It can be cancelled.
-- Admins only. No Hebrew text in this file.

CREATE TABLE IF NOT EXISTS public.ad_stats_start (
  id            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  counted_from  TIMESTAMPTZ
);
-- nobody reads or writes it directly, only through the two functions below
ALTER TABLE public.ad_stats_start ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ad_stats_start FROM anon, authenticated;

-- the moment the counting starts from (empty = from the beginning)
CREATE OR REPLACE FUNCTION public.admin_ad_stats_from()
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN (SELECT s.counted_from FROM public.ad_stats_start s WHERE s.id = 1);
END;
$$;

-- true = count from now on, false = cancel the reset and count everything again
CREATE OR REPLACE FUNCTION public.admin_ad_stats_reset(p_on BOOLEAN)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  moment TIMESTAMPTZ := CASE WHEN p_on THEN now() END;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  INSERT INTO public.ad_stats_start (id, counted_from) VALUES (1, moment)
  ON CONFLICT (id) DO UPDATE SET counted_from = EXCLUDED.counted_from;
  RETURN moment;
END;
$$;

-- the same numbers function as before, now never counting what came before the reset
CREATE OR REPLACE FUNCTION public.admin_ad_stats(p_days INTEGER DEFAULT NULL)
RETURNS TABLE (ad_page TEXT, ad_tag TEXT, visit_count BIGINT, lead_count BIGINT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- no number of days = everything
  since TIMESTAMPTZ := CASE WHEN p_days IS NULL THEN '-infinity'::TIMESTAMPTZ
                            ELSE now() - make_interval(days => LEAST(GREATEST(p_days, 1), 3650)) END;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  -- GREATEST skips an empty value, so without a reset nothing changes
  since := GREATEST(since, (SELECT s.counted_from FROM public.ad_stats_start s WHERE s.id = 1));
  RETURN QUERY
  WITH v AS (
    SELECT pv.page AS p, left(pv.src, 20) AS t, count(*) AS n
    FROM public.page_views pv
    WHERE pv.page IN ('welcome', 'join', 'start') AND pv.created_at >= since
    GROUP BY 1, 2
  ),
  -- a lead keeps "join" / "start", optionally with "-tag"; the /welcome form keeps only the tag. The workshop window
  -- has no counted page, and a lead the admin marked as not relevant (a test, spam) is not counted.
  lead_rows AS (
    SELECT CASE WHEN l.source ~ '^(join|start)(-|$)' THEN split_part(l.source, '-', 1) ELSE 'welcome' END AS p,
           COALESCE(l.source, '') AS s
    FROM public.leads l
    WHERE l.created_at >= since
      AND COALESCE(l.source, '') <> 'workshop'
      AND l.status IS DISTINCT FROM 'not_relevant'
  ),
  k AS (
    SELECT r.p, left(CASE WHEN r.p = 'welcome' THEN r.s ELSE substr(r.s, length(r.p) + 2) END, 20) AS t, count(*) AS n
    FROM lead_rows r
    GROUP BY 1, 2
  )
  SELECT COALESCE(v.p, k.p)::TEXT, COALESCE(v.t, k.t)::TEXT, COALESCE(v.n, 0)::BIGINT, COALESCE(k.n, 0)::BIGINT
  FROM v FULL OUTER JOIN k ON v.p = k.p AND v.t = k.t;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_ad_stats_from() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_ad_stats_reset(BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_ad_stats(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ad_stats_from() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_ad_stats_reset(BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_ad_stats(INTEGER) TO authenticated;

-- check: the new table is closed, a guest cannot reset
SELECT
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ad_stats_start'::regclass) AS table_rls_on,
  has_table_privilege('authenticated', 'public.ad_stats_start', 'SELECT') AS user_can_read_table,
  has_function_privilege('anon', 'public.admin_ad_stats_reset(boolean)', 'EXECUTE') AS guest_can_reset,
  has_function_privilege('authenticated', 'public.admin_ad_stats_reset(boolean)', 'EXECUTE') AS user_can_call;
