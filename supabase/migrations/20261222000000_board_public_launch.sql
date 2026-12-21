-- Bulletin board opens to the public (21/12/2026, David approved the plan).
--
-- 1. Every new listing waits for the admin's approval (status: pending / approved / rejected).
-- 2. An approved listing stays on the board for 60 days (expires_at); its owner can renew it for another 60 days.
-- 3. At most 3 new listings a day per account.
-- 4. Contact details are really hidden. Before: "REVOKE SELECT (contact columns) FROM anon" had no effect, because the
--    table-level SELECT grant stays in force. Now nobody reads those three columns directly:
--      - listing_phone(id): name + phone, for anyone, only when the owner chose to show the phone (show_phone) and the
--        listing is live. The page calls it only when a visitor clicks "show number".
--      - listing_contact(id): all three, for the owner and the admin (the edit form).
--    The email is never shown on the site: messages reach it through the function /api/board/message.
-- 5. Listing images: 5 MB at most, pictures only.
--
-- Existing listings (from before this file) become approved for 60 days from now, with the phone hidden.
-- Safe to run more than once. Deletes nothing. No Hebrew text in this file on purpose.

-- ---- 1. columns --------------------------------------------------------------------------------------------------
DO $$
DECLARE
  fresh BOOLEAN := NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'listings' AND column_name = 'status');
BEGIN
  ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS status        TEXT NOT NULL DEFAULT 'pending';
  ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS reject_reason TEXT;
  ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS approved_at   TIMESTAMPTZ;
  ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS expires_at    TIMESTAMPTZ;
  ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS show_phone    BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS notified_at   TIMESTAMPTZ;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'listings_status_check') THEN
    ALTER TABLE public.listings ADD CONSTRAINT listings_status_check CHECK (status IN ('pending', 'approved', 'rejected'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'listings_reject_reason_len') THEN
    ALTER TABLE public.listings ADD CONSTRAINT listings_reject_reason_len CHECK (char_length(reject_reason) <= 300);
  END IF;

  -- only on the first run: what was already on the board stays there
  IF fresh THEN
    UPDATE public.listings
       SET status = 'approved', approved_at = now(), expires_at = now() + INTERVAL '60 days', notified_at = now();
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS listings_public_idx ON public.listings (status, expires_at);
CREATE INDEX IF NOT EXISTS listings_user_created_idx ON public.listings (user_id, created_at);

-- ---- 2. the guard: what an owner may and may not change --------------------------------------------------------------
-- The admin, the server functions (service role) and the SQL editor may change anything. An owner:
--   - a new listing always starts as pending (whatever the page sends), at most 3 a day;
--   - changing the content of a listing sends it back to pending (approved listings are checked again);
--   - status, approval and expiry dates are not theirs to set (renewing goes through renew_listing).
CREATE OR REPLACE FUNCTION public.listings_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  privileged BOOLEAN :=
       session_user <> 'authenticator'
    OR coalesce(auth.jwt() ->> 'role', '') = 'service_role'
    OR public.has_role(auth.uid(), 'admin')
    OR current_setting('app.listing_renew', true) = 'on';
  recent INT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT privileged THEN
      SELECT count(*) INTO recent FROM public.listings
       WHERE user_id = NEW.user_id AND created_at > now() - INTERVAL '24 hours';
      IF recent >= 3 THEN
        RAISE EXCEPTION 'listing_daily_limit' USING ERRCODE = 'P0001';
      END IF;
      NEW.status := 'pending';
      NEW.reject_reason := NULL;
      NEW.approved_at := NULL;
      NEW.expires_at := NULL;
      NEW.notified_at := NULL;
      NEW.created_at := now();
    END IF;
  ELSE
    IF NOT privileged THEN
      NEW.user_id := OLD.user_id;
      NEW.created_at := OLD.created_at;
      NEW.approved_at := OLD.approved_at;
      NEW.expires_at := OLD.expires_at;
      NEW.notified_at := OLD.notified_at;
      IF (NEW.title, NEW.description, NEW.category, NEW.price, NEW.city, NEW.image_path,
          NEW.contact_name, NEW.contact_phone, NEW.contact_email, NEW.show_phone)
         IS DISTINCT FROM
         (OLD.title, OLD.description, OLD.category, OLD.price, OLD.city, OLD.image_path,
          OLD.contact_name, OLD.contact_phone, OLD.contact_email, OLD.show_phone) THEN
        NEW.status := 'pending';
        NEW.reject_reason := NULL;
        NEW.approved_at := NULL;
        NEW.expires_at := NULL;
        NEW.notified_at := NULL;
      ELSE
        NEW.status := OLD.status;
        NEW.reject_reason := OLD.reject_reason;
      END IF;
    END IF;
  END IF;

  -- approving starts the 60 days
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    NEW.approved_at := now();
    NEW.expires_at := now() + INTERVAL '60 days';
    NEW.reject_reason := NULL;
  END IF;
  IF NEW.status <> 'approved' AND TG_OP = 'UPDATE' AND OLD.status = 'approved' AND privileged THEN
    NEW.expires_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS listings_guard ON public.listings;
CREATE TRIGGER listings_guard
  BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.listings_guard();

-- ---- 3. who sees which listing --------------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can view active listings" ON public.listings;
DROP POLICY IF EXISTS "Anyone can view live listings" ON public.listings;
CREATE POLICY "Anyone can view live listings"
  ON public.listings FOR SELECT
  USING (
    (is_active = true AND status = 'approved' AND expires_at > now())
    OR auth.uid() = user_id
    OR public.has_role(auth.uid(), 'admin')
  );

-- ---- 4. contact details: no direct reading at all ---------------------------------------------------------------------
REVOKE SELECT ON public.listings FROM anon, authenticated;
GRANT SELECT (id, user_id, title, description, category, price, city, image_path, is_active, created_at, updated_at,
              status, reject_reason, approved_at, expires_at, show_phone)
  ON public.listings TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.listing_phone(p_id UUID)
RETURNS TABLE (contact_name TEXT, contact_phone TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.contact_name, l.contact_phone
    FROM public.listings l
   WHERE l.id = p_id
     AND l.show_phone = true
     AND l.is_active = true
     AND l.status = 'approved'
     AND l.expires_at > now()
     AND coalesce(l.contact_phone, '') <> '';
$$;

CREATE OR REPLACE FUNCTION public.listing_contact(p_id UUID)
RETURNS TABLE (contact_name TEXT, contact_phone TEXT, contact_email TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.contact_name, l.contact_phone, l.contact_email
    FROM public.listings l
   WHERE l.id = p_id
     AND (l.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
$$;

-- renew: the owner's approved listing, when it has ended or ends within 7 days
CREATE OR REPLACE FUNCTION public.renew_listing(p_id UUID)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_until TIMESTAMPTZ;
BEGIN
  PERFORM set_config('app.listing_renew', 'on', true);
  UPDATE public.listings
     SET expires_at = now() + INTERVAL '60 days'
   WHERE id = p_id
     AND user_id = auth.uid()
     AND status = 'approved'
     AND (expires_at IS NULL OR expires_at < now() + INTERVAL '7 days')
  RETURNING expires_at INTO v_until;
  PERFORM set_config('app.listing_renew', 'off', true);
  RETURN v_until;
END;
$$;

REVOKE ALL ON FUNCTION public.listing_phone(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.listing_contact(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.renew_listing(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listing_phone(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listing_contact(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.renew_listing(UUID) TO authenticated;

-- ---- 5. images ---------------------------------------------------------------------------------------------------------
UPDATE storage.buckets
   SET file_size_limit = 5242880,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
 WHERE id = 'listing-images';

-- ---- check (one row) ---------------------------------------------------------------------------------------------------
-- expected: new_columns = 6, guard = 1, anon_reads_phone = false, functions = 3
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'listings'
      AND column_name IN ('status', 'reject_reason', 'approved_at', 'expires_at', 'show_phone', 'notified_at')) AS new_columns,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'listings_guard') AS guard,
  has_column_privilege('anon', 'public.listings', 'contact_phone', 'SELECT') AS anon_reads_phone,
  (SELECT count(*) FROM pg_proc WHERE proname IN ('listing_phone', 'listing_contact', 'renew_listing')) AS functions;
