-- Leads: keep the exact consent wording each person ticked (21/12/2026).
-- The /join and /start forms now ask for consent to receive updates, content and advertising by email, SMS and
-- WhatsApp. From now on every new lead also stores which wording it was (a version id) and the wording itself, next to
-- the existing consent_at time. The function lead-submit fills both; the wording comes from the server, not from the page.
-- Adds two columns only. Existing rows are not changed: they get an empty value, and the admin screen says that the
-- wording was not stored for leads from before this change.
-- Safe to run twice. Deletes nothing. No Hebrew text in this file on purpose.

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS consent_version TEXT NOT NULL DEFAULT '';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS consent_text    TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_consent_version_len') THEN
    ALTER TABLE public.leads ADD CONSTRAINT leads_consent_version_len CHECK (char_length(consent_version) <= 40);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_consent_text_len') THEN
    ALTER TABLE public.leads ADD CONSTRAINT leads_consent_text_len CHECK (char_length(consent_text) <= 500);
  END IF;
END $$;

-- check: should return two rows, consent_text and consent_version
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'leads' AND column_name IN ('consent_version', 'consent_text')
ORDER BY column_name;
