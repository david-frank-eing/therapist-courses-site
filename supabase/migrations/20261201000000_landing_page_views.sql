-- Lets the visit counter also count the two lead pages /join and /start (01/12/2026), so they can be compared.
-- Safe to run twice. Deletes no data. No Hebrew text in this file. Until it runs, visits to the two pages are
-- simply not counted; the pages and the forms work either way.

ALTER TABLE public.page_views DROP CONSTRAINT IF EXISTS page_views_page_check;
ALTER TABLE public.page_views ADD CONSTRAINT page_views_page_check CHECK (page IN ('welcome', 'assistant', 'join', 'start'));

-- the comparison (can be run again at any time): visits and leads per page in the last 30 days
SELECT p.page,
  (SELECT count(*) FROM public.page_views v WHERE v.page = p.page AND v.created_at >= now() - interval '30 days') AS visits,
  (SELECT count(*) FROM public.leads l WHERE (l.source = p.page OR l.source LIKE p.page || '-%') AND l.created_at >= now() - interval '30 days') AS leads
FROM (VALUES ('join'), ('start')) AS p(page);
