-- ============================================================
-- Registration review: approve / reject / waitlist decisions
-- Federation admins decide for all clubs.
-- Club admins decide only for their own club's athletes.
-- Optional reason stored in status_reason (rejected / waitlisted).
-- ============================================================

-- 1. Columns (additive)
ALTER TABLE public.competition_athlete_registrations
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_car_reviewed_by ON public.competition_athlete_registrations(reviewed_by);

-- 2. Trigger function: club admins may now change the status of their own club rows
CREATE OR REPLACE FUNCTION public.car_enforce_club_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_is_fed BOOLEAN := public.car_is_federation_admin();
  v_is_athlete BOOLEAN := false;
  v_club_id UUID := public.get_current_user_club_id();
  v_club_name TEXT := public.get_current_user_club_name();
  v_ath public.athletes%ROWTYPE;
  v_cat public.competition_categories%ROWTYPE;
  v_comp public.competitions%ROWTYPE;
  v_range INT4RANGE;
  v_weight NUMERIC;
  v_taken INT;
  v_reasons TEXT[] := ARRAY[]::TEXT[];
  v_gender TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT v_is_fed AND v_club_id IS NULL THEN
    v_is_athlete := public.car_is_athlete_self();
  END IF;

  -- Athlete self-service branch
  IF v_is_athlete THEN
    IF TG_OP = 'INSERT' THEN
      SELECT * INTO v_ath FROM public.athletes WHERE id = public.car_current_athlete_id() LIMIT 1;

      IF v_ath.id IS NULL THEN
        RAISE EXCEPTION 'Profil athlete introuvable pour cet utilisateur';
      END IF;

      IF NEW.category_id IS NULL THEN
        RAISE EXCEPTION 'Veuillez choisir une categorie';
      END IF;

      SELECT * INTO v_cat FROM public.competition_categories WHERE id = NEW.category_id LIMIT 1;
      IF v_cat.id IS NULL OR v_cat.is_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Categorie introuvable ou inactive';
      END IF;

      SELECT * INTO v_comp FROM public.competitions WHERE id = v_cat.competition_id LIMIT 1;
      IF v_comp.id IS NULL
         OR COALESCE(v_comp.staging_status, '') NOT IN ('open', 'staged')
         OR COALESCE(v_comp.is_archived, false) = true THEN
        RAISE EXCEPTION 'Cette competition n''est pas ouverte aux inscriptions';
      END IF;

      NEW.competition_id := v_comp.id;
      NEW.athlete_id := v_ath.id;
      NEW.athlete_name := v_ath.name;
      NEW.athlete_license := v_ath.license_no;
      NEW.athlete_club := COALESCE(v_ath.club, '');
      NEW.club_id := v_ath.club_id;
      NEW.belt_level := COALESCE(v_ath.belt::text, 'blanche');
      NEW.gender := CASE WHEN upper(COALESCE(v_ath.gender, 'H')) IN ('F', 'FEMME', 'FEMALE') THEN 'F' ELSE 'H' END;
      NEW.discipline := lower(v_cat.comp_type);
      NEW.age_category := COALESCE(v_cat.age_group, '');
      NEW.weight_category := COALESCE(NULLIF(v_cat.weight_label, ''), COALESCE(v_cat.weight_class, ''));
      NEW.category_name := v_cat.name;
      NEW.self_registered := true;
      NEW.registered_by := auth.uid();
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;

      v_gender := NEW.gender;
      IF v_cat.gender IS NOT NULL AND v_cat.gender <> 'Mixte' AND v_cat.gender <> v_gender THEN
        v_reasons := array_append(v_reasons, 'Genre different de la categorie');
      END IF;

      IF lower(v_cat.comp_type) <> lower(v_comp.comp_type::text) THEN
        v_reasons := array_append(v_reasons, 'Discipline differente de la competition');
      END IF;

      v_range := public.car_age_group_range(v_cat.age_group);
      IF v_ath.age IS NULL OR v_ath.age <= 0 THEN
        v_reasons := array_append(v_reasons, 'Age du profil non renseigne');
      ELSIF v_range IS NULL THEN
        v_reasons := array_append(v_reasons, 'Groupe d''age de la categorie non reconnu');
      ELSIF NOT (v_ath.age <@ v_range) THEN
        v_reasons := array_append(v_reasons, 'Age hors du groupe ' || COALESCE(v_cat.age_group, ''));
      END IF;

      IF lower(v_cat.comp_type) = 'kyorugi' AND (COALESCE(v_cat.weight_min, 0) > 0 OR COALESCE(v_cat.weight_max, 999) < 999) THEN
        BEGIN
          v_weight := replace(regexp_replace(COALESCE(v_ath.weight, ''), '[^0-9\.,]', '', 'g'), ',', '.')::numeric;
        EXCEPTION WHEN OTHERS THEN
          v_weight := NULL;
        END;
        IF v_weight IS NULL OR v_weight <= 0 THEN
          v_reasons := array_append(v_reasons, 'Poids du profil non renseigne');
        ELSIF v_weight < COALESCE(v_cat.weight_min, 0) OR v_weight > COALESCE(v_cat.weight_max, 999) THEN
          v_reasons := array_append(v_reasons, 'Poids hors de la categorie ' || COALESCE(v_cat.weight_label, ''));
        END IF;
      END IF;

      IF v_ath.status::text IS DISTINCT FROM 'actif' THEN
        v_reasons := array_append(v_reasons, 'Profil athlete inactif ou suspendu');
      END IF;
      IF COALESCE(v_comp.require_licence, false) = true
         AND (COALESCE(v_ath.license_status, 'active') <> 'active'
              OR (v_ath.license_expiry_date IS NOT NULL AND v_ath.license_expiry_date < CURRENT_DATE)) THEN
        v_reasons := array_append(v_reasons, 'Licence non valide');
      END IF;

      IF COALESCE(array_length(v_reasons, 1), 0) > 0 THEN
        NEW.registration_status := 'pending';
        NEW.status_reason := array_to_string(v_reasons, ' ; ');
      ELSE
        SELECT COUNT(*) INTO v_taken
        FROM public.competition_athlete_registrations r
        WHERE r.category_id = v_cat.id
          AND r.registration_status = 'approved';

        IF v_cat.max_participants IS NOT NULL AND v_cat.max_participants > 0 AND v_taken >= v_cat.max_participants THEN
          NEW.registration_status := 'waitlisted';
          NEW.status_reason := 'Categorie complete : liste d''attente';
        ELSE
          NEW.registration_status := 'approved';
          NEW.status_reason := 'Profil conforme : approuvee automatiquement';
          NEW.approved_by := NULL;
          NEW.approved_at := now();
        END IF;
      END IF;

    ELSE
      -- UPDATE by athlete: nothing decision-related can change
      NEW.registration_status := OLD.registration_status;
      NEW.approved_by := OLD.approved_by;
      NEW.approved_at := OLD.approved_at;
      NEW.reviewed_by := OLD.reviewed_by;
      NEW.reviewed_at := OLD.reviewed_at;
      NEW.competition_id := OLD.competition_id;
      NEW.athlete_id := OLD.athlete_id;
      NEW.category_id := OLD.category_id;
      NEW.category_name := OLD.category_name;
      NEW.self_registered := OLD.self_registered;
      NEW.status_reason := OLD.status_reason;
      NEW.registered_by := OLD.registered_by;
    END IF;

    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- Club admin branch: own club only; may review (approve / reject / waitlist)
  IF NOT v_is_fed THEN
    IF v_club_id IS NULL THEN
      RAISE EXCEPTION 'Club introuvable pour cet utilisateur';
    END IF;
    NEW.club_id := v_club_id;
    NEW.athlete_club := v_club_name;

    IF TG_OP = 'INSERT' THEN
      NEW.registration_status := 'pending';
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    ELSE
      NEW.competition_id := OLD.competition_id;
      NEW.athlete_id := OLD.athlete_id;
      NEW.category_id := OLD.category_id;
      IF NEW.registration_status IS DISTINCT FROM OLD.registration_status THEN
        NEW.reviewed_by := auth.uid();
        NEW.reviewed_at := now();
        IF NEW.registration_status = 'approved' THEN
          NEW.approved_by := auth.uid();
          NEW.approved_at := now();
        ELSE
          NEW.approved_by := NULL;
          NEW.approved_at := NULL;
        END IF;
      ELSE
        NEW.approved_by := OLD.approved_by;
        NEW.approved_at := OLD.approved_at;
        NEW.reviewed_by := OLD.reviewed_by;
        NEW.reviewed_at := OLD.reviewed_at;
      END IF;
    END IF;
  ELSE
    IF NEW.club_id IS NULL AND NEW.athlete_club IS NOT NULL AND NEW.athlete_club <> '' THEN
      SELECT c.id INTO NEW.club_id FROM public.clubs c WHERE c.name = NEW.athlete_club LIMIT 1;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.registration_status IS DISTINCT FROM OLD.registration_status THEN
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_at := now();
    END IF;
    IF NEW.registration_status = 'approved'
       AND (TG_OP = 'INSERT' OR OLD.registration_status IS DISTINCT FROM 'approved') THEN
      NEW.approved_by := auth.uid();
      NEW.approved_at := now();
    ELSIF NEW.registration_status <> 'approved' THEN
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.registered_by := auth.uid();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_car_enforce_club_scope ON public.competition_athlete_registrations;
CREATE TRIGGER trg_car_enforce_club_scope
  BEFORE INSERT OR UPDATE ON public.competition_athlete_registrations
  FOR EACH ROW EXECUTE FUNCTION public.car_enforce_club_scope();

-- 3. Federation admins and club admins can read the athlete/competition data needed by the screen.
-- RLS on competition_athlete_registrations already scopes rows:
--   car_federation_all  -> all clubs
--   car_club_select / car_club_update -> own club only (club_id = get_current_user_club_id())
