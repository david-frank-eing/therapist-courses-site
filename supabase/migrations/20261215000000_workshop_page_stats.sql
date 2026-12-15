-- The workshop page /workshop (15/12/2026): lets the visit counter and the "what worked" numbers include it, under the name 'ws'.
-- Run AFTER 20261201000000_landing_page_views.sql and 20261201010000_ad_stats.sql. Safe to run twice. Deletes no data.
-- It only widens one allowed-values list and replaces one read function (admins only). No Hebrew text in this file.
-- Until it runs, visits to /workshop are simply not counted (and its leads show under the /welcome line); the page and its form work either way.

ALTER TABLE public.page_views DROP CONSTRAINT IF EXISTS page_views_page_check;
ALTER TABLE public.page_views ADD CONSTRAINT page_views_page_check CHECK (page IN ('welcome', 'assistant', 'join', 'start', 'ws'));

CREATE OR REPLACE FUNCTION public.admin_ad_stats(p_days INTEGER DEFAULT NULL)
RETURNS TABLE (ad_page TEXT, ad_tag TEXT, visit_count BIGINT, lead_count BIGINT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  since TIMESTAMPTZ := CASE WHEN p_days IS NULL THEN '-infinity'::TIMESTAMPTZ
                            ELSE now() - make_interval(days => LEAST(GREATEST(p_days, 1), 3650)) END;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
  WITH v AS (
    SELECT pv.page AS p, left(pv.src, 20) AS t, count(*) AS n
    FROM public.page_views pv
    WHERE pv.page IN ('welcome', 'join', 'start', 'ws') AND pv.created_at >= since
    GROUP BY 1, 2
  ),
  -- a lead keeps "join" / "start" / "ws", optionally with "-tag"; the /welcome form keeps only the tag. The workshop window
  -- has no counted page, and a lead the admin marked as not relevant (a test, spam) is not counted.
  lead_rows AS (
    SELECT CASE WHEN l.source ~ '^(join|start|ws)(-|$)' THEN split_part(l.source, '-', 1) ELSE 'welcome' END AS p,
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
REVOKE ALL ON FUNCTION public.admin_ad_stats(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ad_stats(INTEGER) TO authenticated;

-- check: a guest cannot run it, a signed-in user can call it (and is refused unless admin)
SELECT
  has_function_privilege('anon', 'public.admin_ad_stats(integer)', 'EXECUTE') AS guest_can_run,
  has_function_privilege('authenticated', 'public.admin_ad_stats(integer)', 'EXECUTE') AS user_can_call;
