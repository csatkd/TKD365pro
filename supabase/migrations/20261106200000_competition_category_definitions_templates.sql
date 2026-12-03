-- Competition category definitions + reusable weight/age templates
-- Admins define each category's discipline, weight group, age group and gender.
-- Registration, approvals and bracket generation read competition_categories.

-- 1. Reusable template sets ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.category_template_sets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_official BOOLEAN NOT NULL DEFAULT false,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_by  UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_category_template_sets_name
  ON public.category_template_sets (lower(name));

CREATE TABLE IF NOT EXISTS public.category_template_set_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id           UUID NOT NULL REFERENCES public.category_template_sets(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  discipline       TEXT NOT NULL DEFAULT 'Kyorugi'
                   CHECK (discipline IN ('Kyorugi', 'Poomsae', 'Casse')),
  gender           TEXT NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  age_group        TEXT NOT NULL DEFAULT 'Senior',
  weight_min       NUMERIC NOT NULL DEFAULT 0,
  weight_max       NUMERIC NOT NULL DEFAULT 999,
  weight_label     TEXT NOT NULL DEFAULT '',
  max_participants INTEGER NOT NULL DEFAULT 32 CHECK (max_participants >= 2),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_category_template_items_set_id
  ON public.category_template_set_items(set_id);

-- 2. Category provenance + integrity -----------------------------------------
ALTER TABLE public.competition_categories
  ADD COLUMN IF NOT EXISTS template_set_id UUID REFERENCES public.category_template_sets(id) ON DELETE SET NULL;

ALTER TABLE public.competition_categories
  ADD COLUMN IF NOT EXISTS template_item_id UUID REFERENCES public.category_template_set_items(id) ON DELETE SET NULL;

-- Normalize legacy discipline spellings before adding the constraint
UPDATE public.competition_categories
SET comp_type = CASE
  WHEN lower(comp_type) = 'kyorugi' THEN 'Kyorugi'
  WHEN lower(comp_type) = 'poomsae' THEN 'Poomsae'
  WHEN lower(comp_type) IN ('casse', 'cassé', 'casse (breaking)') THEN 'Casse'
  ELSE 'Kyorugi'
END
WHERE comp_type IS DISTINCT FROM CASE
  WHEN lower(comp_type) = 'kyorugi' THEN 'Kyorugi'
  WHEN lower(comp_type) = 'poomsae' THEN 'Poomsae'
  WHEN lower(comp_type) IN ('casse', 'cassé', 'casse (breaking)') THEN 'Casse'
  ELSE 'Kyorugi'
END;

ALTER TABLE public.competition_categories
  DROP CONSTRAINT IF EXISTS competition_categories_comp_type_check;
ALTER TABLE public.competition_categories
  ADD CONSTRAINT competition_categories_comp_type_check
  CHECK (comp_type IN ('Kyorugi', 'Poomsae', 'Casse'));

CREATE INDEX IF NOT EXISTS idx_competition_categories_comp_type
  ON public.competition_categories(comp_type);

-- 3. Functions (before policies) ---------------------------------------------
CREATE OR REPLACE FUNCTION public.ccd_is_category_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND (up.role::text IN ('federation', 'ligue') OR up.is_super_admin = true)
  )
$$;

CREATE OR REPLACE FUNCTION public.ccd_normalize_discipline(p_value TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN lower(btrim(COALESCE(p_value, ''))) = 'poomsae' THEN 'Poomsae'
    WHEN lower(btrim(COALESCE(p_value, ''))) IN ('casse', 'cassé') THEN 'Casse'
    ELSE 'Kyorugi'
  END
$$;

-- Copies a template set into a competition (skips categories that already exist)
CREATE OR REPLACE FUNCTION public.apply_category_template_set(
  p_competition_id UUID,
  p_set_id UUID,
  p_discipline TEXT DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inserted INTEGER := 0;
  v_base_order INTEGER := 0;
  v_discipline TEXT := NULL;
BEGIN
  IF auth.uid() IS NULL OR NOT public.ccd_is_category_admin() THEN
    RAISE EXCEPTION 'Acces reserve aux administrateurs';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.competitions WHERE id = p_competition_id) THEN
    RAISE EXCEPTION 'Competition introuvable';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.category_template_sets WHERE id = p_set_id AND is_active = true) THEN
    RAISE EXCEPTION 'Modele introuvable ou inactif';
  END IF;

  IF p_discipline IS NOT NULL AND btrim(p_discipline) <> '' THEN
    v_discipline := public.ccd_normalize_discipline(p_discipline);
  END IF;

  SELECT COALESCE(MAX(sort_order), -1) + 1 INTO v_base_order
  FROM public.competition_categories
  WHERE competition_id = p_competition_id;

  WITH src AS (
    SELECT i.*, ROW_NUMBER() OVER (ORDER BY i.sort_order, i.name) AS rn
    FROM public.category_template_set_items i
    WHERE i.set_id = p_set_id
      AND (v_discipline IS NULL OR i.discipline = v_discipline)
      AND NOT EXISTS (
        SELECT 1 FROM public.competition_categories c
        WHERE c.competition_id = p_competition_id
          AND c.comp_type = i.discipline
          AND c.gender = i.gender
          AND lower(c.age_group) = lower(i.age_group)
          AND c.weight_min = i.weight_min
          AND c.weight_max = i.weight_max
      )
  ), ins AS (
    INSERT INTO public.competition_categories (
      competition_id, name, comp_type, gender, age_group,
      weight_min, weight_max, weight_label, weight_class,
      max_participants, bracket_type, is_active, sort_order,
      created_by, template_set_id, template_item_id
    )
    SELECT
      p_competition_id, s.name, s.discipline, s.gender, s.age_group,
      s.weight_min, s.weight_max, s.weight_label, NULLIF(s.weight_label, ''),
      s.max_participants, 'single_elimination', true, v_base_order + (s.rn - 1)::INTEGER,
      auth.uid(), p_set_id, s.id
    FROM src s
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_inserted FROM ins;

  RETURN v_inserted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.apply_category_template_set(UUID, UUID, TEXT) TO authenticated;

-- Saves the current categories of a competition as a new reusable template set
CREATE OR REPLACE FUNCTION public.save_categories_as_template_set(
  p_competition_id UUID,
  p_name TEXT,
  p_description TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_set_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.ccd_is_category_admin() THEN
    RAISE EXCEPTION 'Acces reserve aux administrateurs';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'Le nom du modele est requis';
  END IF;

  IF EXISTS (SELECT 1 FROM public.category_template_sets WHERE lower(name) = lower(btrim(p_name))) THEN
    RAISE EXCEPTION 'Un modele portant ce nom existe deja';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.competition_categories WHERE competition_id = p_competition_id) THEN
    RAISE EXCEPTION 'Aucune categorie a enregistrer';
  END IF;

  INSERT INTO public.category_template_sets (name, description, is_official, created_by)
  VALUES (btrim(p_name), COALESCE(p_description, ''), false, auth.uid())
  RETURNING id INTO v_set_id;

  INSERT INTO public.category_template_set_items (
    set_id, name, discipline, gender, age_group,
    weight_min, weight_max, weight_label, max_participants, sort_order
  )
  SELECT
    v_set_id, c.name, public.ccd_normalize_discipline(c.comp_type), c.gender, c.age_group,
    c.weight_min, c.weight_max, COALESCE(c.weight_label, ''), GREATEST(COALESCE(c.max_participants, 32), 2),
    c.sort_order
  FROM public.competition_categories c
  WHERE c.competition_id = p_competition_id;

  RETURN v_set_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_categories_as_template_set(UUID, TEXT, TEXT) TO authenticated;

-- 4. RLS ----------------------------------------------------------------------
ALTER TABLE public.category_template_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_template_set_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_category_template_sets" ON public.category_template_sets;
CREATE POLICY "authenticated_read_category_template_sets"
ON public.category_template_sets
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "admin_insert_category_template_sets" ON public.category_template_sets;
CREATE POLICY "admin_insert_category_template_sets"
ON public.category_template_sets
FOR INSERT
TO authenticated
WITH CHECK (public.ccd_is_category_admin());

DROP POLICY IF EXISTS "admin_update_category_template_sets" ON public.category_template_sets;
CREATE POLICY "admin_update_category_template_sets"
ON public.category_template_sets
FOR UPDATE
TO authenticated
USING (public.ccd_is_category_admin() AND is_official = false)
WITH CHECK (public.ccd_is_category_admin() AND is_official = false);

DROP POLICY IF EXISTS "admin_delete_category_template_sets" ON public.category_template_sets;
CREATE POLICY "admin_delete_category_template_sets"
ON public.category_template_sets
FOR DELETE
TO authenticated
USING (public.ccd_is_category_admin() AND is_official = false);

DROP POLICY IF EXISTS "authenticated_read_category_template_items" ON public.category_template_set_items;
CREATE POLICY "authenticated_read_category_template_items"
ON public.category_template_set_items
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "admin_manage_category_template_items" ON public.category_template_set_items;
CREATE POLICY "admin_manage_category_template_items"
ON public.category_template_set_items
FOR ALL
TO authenticated
USING (public.ccd_is_category_admin())
WITH CHECK (public.ccd_is_category_admin());

-- Replace the open write policy on categories with an admin-only one
DROP POLICY IF EXISTS "staff_manage_competition_categories" ON public.competition_categories;
DROP POLICY IF EXISTS "admin_manage_competition_categories" ON public.competition_categories;
CREATE POLICY "admin_manage_competition_categories"
ON public.competition_categories
FOR ALL
TO authenticated
USING (public.ccd_is_category_admin())
WITH CHECK (public.ccd_is_category_admin());

-- Keep a read policy for every signed-in user (athletes, referees, clubs)
DROP POLICY IF EXISTS "authenticated_read_competition_categories" ON public.competition_categories;
CREATE POLICY "authenticated_read_competition_categories"
ON public.competition_categories
FOR SELECT
TO authenticated
USING (true);

-- 5. Seed standard templates from the existing discipline reference tables ----
DO $$
DECLARE
  v_kyo UUID;
  v_all UUID;
  v_cnt INTEGER;
BEGIN
  -- Standard Kyorugi weight and age groups
  INSERT INTO public.category_template_sets (name, description, is_official)
  VALUES ('Kyorugi - Groupes standards poids et ages', 'Categories de combat officielles par age, genre et poids', true)
  ON CONFLICT DO NOTHING;
  SELECT id INTO v_kyo FROM public.category_template_sets
  WHERE lower(name) = lower('Kyorugi - Groupes standards poids et ages') LIMIT 1;

  IF v_kyo IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.category_template_set_items WHERE set_id = v_kyo)
     AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'kyorugi_age_weight_templates') THEN
    INSERT INTO public.category_template_set_items (
      set_id, name, discipline, gender, age_group, weight_min, weight_max, weight_label, max_participants, sort_order
    )
    SELECT
      v_kyo, t.name, 'Kyorugi', t.gender, t.age_group, t.weight_min, t.weight_max,
      CASE
        WHEN t.weight_min <= 0 AND t.weight_max < 999 THEN '-' || trim(trailing '.' FROM trim(trailing '0' FROM t.weight_max::TEXT)) || ' kg'
        WHEN t.weight_max >= 999 THEN '+' || trim(trailing '.' FROM trim(trailing '0' FROM t.weight_min::TEXT)) || ' kg'
        ELSE trim(trailing '.' FROM trim(trailing '0' FROM t.weight_min::TEXT)) || '-' || trim(trailing '.' FROM trim(trailing '0' FROM t.weight_max::TEXT)) || ' kg'
      END,
      32, COALESCE(t.sort_order, 0)
    FROM public.kyorugi_age_weight_templates t
    WHERE COALESCE(t.is_active, true) = true;
  END IF;

  -- Federation full programme: Kyorugi + Poomsae + Casse
  INSERT INTO public.category_template_sets (name, description, is_official)
  VALUES ('Programme federal complet - Kyorugi, Poomsae, Casse', 'Toutes les disciplines avec leurs groupes standards', true)
  ON CONFLICT DO NOTHING;
  SELECT id INTO v_all FROM public.category_template_sets
  WHERE lower(name) = lower('Programme federal complet - Kyorugi, Poomsae, Casse') LIMIT 1;

  IF v_all IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.category_template_set_items WHERE set_id = v_all) THEN
    IF v_kyo IS NOT NULL THEN
      INSERT INTO public.category_template_set_items (
        set_id, name, discipline, gender, age_group, weight_min, weight_max, weight_label, max_participants, sort_order
      )
      SELECT v_all, i.name, i.discipline, i.gender, i.age_group, i.weight_min, i.weight_max, i.weight_label, i.max_participants, i.sort_order
      FROM public.category_template_set_items i
      WHERE i.set_id = v_kyo;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'poomsae_age_weight_templates') THEN
      INSERT INTO public.category_template_set_items (
        set_id, name, discipline, gender, age_group, weight_min, weight_max, weight_label, max_participants, sort_order
      )
      SELECT v_all, t.name, 'Poomsae', t.gender, t.age_group, 0, 999, '', 32, 1000 + COALESCE(t.sort_order, 0)
      FROM public.poomsae_age_weight_templates t
      WHERE COALESCE(t.is_active, true) = true;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'casse_age_weight_templates') THEN
      INSERT INTO public.category_template_set_items (
        set_id, name, discipline, gender, age_group, weight_min, weight_max, weight_label, max_participants, sort_order
      )
      SELECT v_all, t.name, 'Casse', t.gender, t.age_group, 0, 999, '', 32, 2000 + COALESCE(t.sort_order, 0)
      FROM public.casse_age_weight_templates t
      WHERE COALESCE(t.is_active, true) = true;
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.category_template_set_items;
  RAISE NOTICE 'category_template_set_items rows: %', v_cnt;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Template seeding skipped: %', SQLERRM;
END $$;

-- 6. Auto-approval now validates against the CATEGORY's own discipline ---------
-- (competitions may mix Kyorugi, Poomsae and Casse categories)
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

      -- Gender
      v_gender := NEW.gender;
      IF v_cat.gender IS NOT NULL AND v_cat.gender <> 'Mixte' AND v_cat.gender <> v_gender THEN
        v_reasons := array_append(v_reasons, 'Genre different de la categorie');
      END IF;

      -- Discipline: the category defines its own discipline; the registration takes it as is.

      -- Age
      v_range := public.car_age_group_range(v_cat.age_group);
      IF v_ath.age IS NULL OR v_ath.age <= 0 THEN
        v_reasons := array_append(v_reasons, 'Age du profil non renseigne');
      ELSIF v_range IS NULL THEN
        v_reasons := array_append(v_reasons, 'Groupe d''age de la categorie non reconnu');
      ELSIF NOT (v_ath.age <@ v_range) THEN
        v_reasons := array_append(v_reasons, 'Age hors du groupe ' || COALESCE(v_cat.age_group, ''));
      END IF;

      -- Weight (only enforced for weight-classed Kyorugi categories)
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
      NEW.registration_status := OLD.registration_status;
      NEW.approved_by := OLD.approved_by;
      NEW.approved_at := OLD.approved_at;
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

  -- Club admin / federation branches (unchanged behavior)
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
    ELSE
      NEW.registration_status := OLD.registration_status;
      NEW.approved_by := OLD.approved_by;
      NEW.approved_at := OLD.approved_at;
      NEW.competition_id := OLD.competition_id;
    END IF;
  ELSE
    IF NEW.club_id IS NULL AND NEW.athlete_club IS NOT NULL AND NEW.athlete_club <> '' THEN
      SELECT c.id INTO NEW.club_id FROM public.clubs c WHERE c.name = NEW.athlete_club LIMIT 1;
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
