-- TKD365 — Badges d’accès des membres, distincts des accréditations d’événement.
-- À appliquer après revue explicite dans Supabase > SQL Editor.
-- Idempotent : ajoute des tables dédiées et ne modifie pas les badges existants.

BEGIN;

-- Existing club-logo consumers rely on this nullable URL; this keeps the badge
-- flow self-contained when the earlier logo-column fix has not been applied.
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS logo_url text;

CREATE OR REPLACE FUNCTION public.ap_club_badge_current_club_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p.role::text = 'club' AND p.is_active = true THEN
      COALESCE(
        NULLIF(p.club_id, '')::uuid,
        (
          SELECT (array_agg(c.id))[1]
          FROM public.clubs c
          WHERE c.created_by = auth.uid()
          HAVING count(*) = 1
        )
      )
    ELSE NULL
  END
  FROM public.user_profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.ap_club_badge_current_club_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_club_badge_current_club_id() TO authenticated;

CREATE TABLE IF NOT EXISTS public.club_member_badge_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL UNIQUE REFERENCES public.clubs(id) ON DELETE CASCADE,
  background_color text NOT NULL DEFAULT '#FFFFFF'
    CHECK (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color text NOT NULL DEFAULT '#1e3a5f'
    CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  header_text text NOT NULL DEFAULT 'CARTE DE MEMBRE' CHECK (length(header_text) <= 80),
  footer_text text NOT NULL DEFAULT 'Membre du club' CHECK (length(footer_text) <= 160),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.club_member_access_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  qr_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT true,
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  scan_count integer NOT NULL DEFAULT 0 CHECK (scan_count >= 0),
  last_scanned_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (member_id, club_id)
);

CREATE TABLE IF NOT EXISTS public.club_member_access_badge_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  badge_id uuid REFERENCES public.club_member_access_badges(id) ON DELETE SET NULL,
  member_id uuid REFERENCES public.club_members(id) ON DELETE CASCADE,
  holder_name text NOT NULL,
  gate_name text NOT NULL DEFAULT 'Entrée du club' CHECK (length(gate_name) <= 80),
  decision text NOT NULL CHECK (decision IN ('granted', 'denied')),
  reason text,
  scanned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  scanned_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_member_access_badges_club
  ON public.club_member_access_badges (club_id, member_id);
CREATE INDEX IF NOT EXISTS idx_club_member_access_badge_scans_club_date
  ON public.club_member_access_badge_scans (club_id, scanned_at DESC);

CREATE OR REPLACE FUNCTION public.ap_guard_club_member_access_badge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member_club_id uuid;
  v_member_status text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT m.club_id, m.member_status::text
    INTO v_member_club_id, v_member_status
    FROM public.club_members m
    WHERE m.id = NEW.member_id;
  ELSIF NEW.is_active
     OR NEW.member_id IS DISTINCT FROM OLD.member_id
     OR NEW.club_id IS DISTINCT FROM OLD.club_id THEN
    SELECT m.club_id, m.member_status::text
    INTO v_member_club_id, v_member_status
    FROM public.club_members m
    WHERE m.id = NEW.member_id;
  ELSE
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NOT FOUND OR v_member_club_id IS NULL OR v_member_club_id <> NEW.club_id THEN
    RAISE EXCEPTION 'Le badge doit être rattaché au club actuel du membre'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.is_active AND v_member_status <> 'actif' THEN
    RAISE EXCEPTION 'Seul un membre actif peut recevoir un badge d’accès actif'
      USING ERRCODE = '23514';
  END IF;

  IF auth.uid() IS NOT NULL
     AND NOT public.is_staff_user()
     AND NEW.club_id IS DISTINCT FROM public.ap_club_badge_current_club_id() THEN
    RAISE EXCEPTION 'Un compte club ne peut gérer que les badges de son club'
      USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_guard_club_member_access_badge() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_club_member_access_badge ON public.club_member_access_badges;
CREATE TRIGGER trg_guard_club_member_access_badge
  BEFORE INSERT OR UPDATE ON public.club_member_access_badges
  FOR EACH ROW EXECUTE FUNCTION public.ap_guard_club_member_access_badge();

CREATE OR REPLACE FUNCTION public.ap_revoke_ineligible_club_member_badges()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.club_id IS DISTINCT FROM OLD.club_id OR NEW.member_status::text <> 'actif' THEN
    UPDATE public.club_member_access_badges
    SET is_active = false,
        revoked_at = COALESCE(revoked_at, now()),
        updated_at = now()
    WHERE member_id = NEW.id
      AND is_active
      AND (
        club_id IS DISTINCT FROM NEW.club_id
        OR NEW.member_status::text <> 'actif'
      );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_revoke_ineligible_club_member_badges() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_revoke_ineligible_club_member_badges ON public.club_members;
CREATE TRIGGER trg_revoke_ineligible_club_member_badges
  AFTER UPDATE OF club_id, member_status ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public.ap_revoke_ineligible_club_member_badges();

CREATE OR REPLACE FUNCTION public.ap_touch_club_member_badge_design()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_touch_club_member_badge_design() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_touch_club_member_badge_design ON public.club_member_badge_designs;
CREATE TRIGGER trg_touch_club_member_badge_design
  BEFORE UPDATE ON public.club_member_badge_designs
  FOR EACH ROW EXECUTE FUNCTION public.ap_touch_club_member_badge_design();

ALTER TABLE public.club_member_badge_designs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_member_access_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_member_access_badge_scans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS club_member_badge_designs_select_scoped ON public.club_member_badge_designs;
DROP POLICY IF EXISTS club_member_badge_designs_insert_scoped ON public.club_member_badge_designs;
DROP POLICY IF EXISTS club_member_badge_designs_update_scoped ON public.club_member_badge_designs;
CREATE POLICY club_member_badge_designs_select_scoped
  ON public.club_member_badge_designs FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  );
CREATE POLICY club_member_badge_designs_insert_scoped
  ON public.club_member_badge_designs FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  );
CREATE POLICY club_member_badge_designs_update_scoped
  ON public.club_member_badge_designs FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  )
  WITH CHECK (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  );

DROP POLICY IF EXISTS club_member_access_badges_select_scoped ON public.club_member_access_badges;
DROP POLICY IF EXISTS club_member_access_badges_insert_scoped ON public.club_member_access_badges;
DROP POLICY IF EXISTS club_member_access_badges_update_scoped ON public.club_member_access_badges;
CREATE POLICY club_member_access_badges_select_scoped
  ON public.club_member_access_badges FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  );
CREATE POLICY club_member_access_badges_insert_scoped
  ON public.club_member_access_badges FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  );
CREATE POLICY club_member_access_badges_update_scoped
  ON public.club_member_access_badges FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  )
  WITH CHECK (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  );

DROP POLICY IF EXISTS club_member_access_badge_scans_select_scoped ON public.club_member_access_badge_scans;
CREATE POLICY club_member_access_badge_scans_select_scoped
  ON public.club_member_access_badge_scans FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR (
      club_id = public.ap_club_badge_current_club_id()
      AND public.ap_club_badge_current_club_id() IS NOT NULL
    )
  );

REVOKE ALL ON public.club_member_badge_designs,
  public.club_member_access_badges,
  public.club_member_access_badge_scans
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.club_member_badge_designs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.club_member_access_badges TO authenticated;
GRANT SELECT ON public.club_member_access_badge_scans TO authenticated;

CREATE OR REPLACE FUNCTION public.ap_check_club_member_access_badge(
  p_qr_token text,
  p_gate_name text DEFAULT 'Entrée du club'
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_club_id uuid := public.ap_club_badge_current_club_id();
  v_badge_id uuid;
  v_badge_club_id uuid;
  v_member_id uuid;
  v_member_name text;
  v_member_status text;
  v_badge_active boolean;
  v_decision text := 'denied';
  v_reason text := 'Badge inconnu ou invalide pour ce club';
  v_gate text := COALESCE(NULLIF(left(btrim(p_gate_name), 80), ''), 'Entrée du club');
  v_scanned_at timestamptz := now();
  v_same_club boolean := false;
BEGIN
  IF v_club_id IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.user_profiles p
       WHERE p.id = auth.uid()
         AND p.is_active = true
         AND p.role::text = 'club'
     ) THEN
    RETURN jsonb_build_object(
      'decision', 'denied',
      'title', 'Accès refusé',
      'detail', 'Un compte club actif est requis pour contrôler ce badge.',
      'scanned_at', v_scanned_at
    );
  END IF;

  IF p_qr_token IS NOT NULL
     AND p_qr_token ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT b.id, b.club_id, b.member_id, b.is_active,
           m.full_name, m.member_status::text
    INTO v_badge_id, v_badge_club_id, v_member_id, v_badge_active,
         v_member_name, v_member_status
    FROM public.club_member_access_badges b
    JOIN public.club_members m
      ON m.id = b.member_id
     AND m.club_id = b.club_id
    WHERE b.qr_token = p_qr_token::uuid
    LIMIT 1;
  END IF;

  IF v_badge_id IS NOT NULL AND v_badge_club_id = v_club_id THEN
    v_same_club := true;
    IF NOT v_badge_active THEN
      v_reason := 'Badge révoqué';
    ELSIF v_member_status <> 'actif' THEN
      v_reason := 'Adhésion non active';
    ELSE
      v_decision := 'granted';
      v_reason := 'Adhésion active';
    END IF;

    UPDATE public.club_member_access_badges
    SET scan_count = scan_count + 1,
        last_scanned_at = v_scanned_at,
        updated_at = v_scanned_at
    WHERE id = v_badge_id;
  END IF;

  INSERT INTO public.club_member_access_badge_scans (
    club_id, badge_id, member_id, holder_name, gate_name,
    decision, reason, scanned_by, scanned_at
  )
  VALUES (
    v_club_id,
    CASE WHEN v_same_club THEN v_badge_id ELSE NULL END,
    CASE WHEN v_same_club THEN v_member_id ELSE NULL END,
    CASE WHEN v_same_club THEN v_member_name ELSE 'Badge non reconnu' END,
    v_gate,
    v_decision,
    v_reason,
    auth.uid(),
    v_scanned_at
  );

  RETURN jsonb_build_object(
    'decision', v_decision,
    'title', CASE WHEN v_decision = 'granted' THEN 'Accès autorisé'
                  WHEN v_same_club THEN 'Accès refusé'
                  ELSE 'Badge inconnu ou non valide' END,
    'detail', v_reason,
    'holder_name', CASE WHEN v_same_club THEN v_member_name ELSE NULL END,
    'member_status', CASE WHEN v_same_club THEN v_member_status ELSE NULL END,
    'scanned_at', v_scanned_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ap_check_club_member_access_badge(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ap_check_club_member_access_badge(text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
