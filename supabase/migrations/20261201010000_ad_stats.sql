-- "What worked" (01/12/2026): visits and leads per lead page and per ad name (the ?src= tag of the link), for the
-- admin screen. Run AFTER 20261201000000_landing_page_views.sql. Safe to run twice. Changes and deletes no data:
-- it only creates one read function. Admins only. No Hebrew text in this file.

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
REVOKE ALL ON FUNCTION public.admin_ad_stats(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ad_stats(INTEGER) TO authenticated;

-- check: the function exists, a guest cannot run it, a signed-in user can call it (and is refused unless admin)
SELECT
  EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_ad_stats') AS function_exists,
  has_function_privilege('anon', 'public.admin_ad_stats(integer)', 'EXECUTE') AS guest_can_run,
  has_function_privilege('authenticated', 'public.admin_ad_stats(integer)', 'EXECUTE') AS user_can_call;
