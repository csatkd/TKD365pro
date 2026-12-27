-- Données officielles FITKD (tarifs de licence, frais de grades, règlements,
-- logo, correspondance commune-région), saisies dans Paramètres Fédération.
-- Aucune valeur n'est insérée. Lecture : comptes connectés. Écriture : comptes
-- Fédération actifs et super-administrateurs (pas les ligues).
-- Peut être relancé sans risque.

BEGIN;

CREATE OR REPLACE FUNCTION public.can_manage_federation_official_data()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (
        p.is_super_admin IS TRUE
        OR (p.role::text = 'federation'
            AND COALESCE(to_jsonb(p)->>'is_independent_organizer', 'false') <> 'true')
      )
  )
$$;

CREATE TABLE IF NOT EXISTS public.federation_official_data (
  section          text PRIMARY KEY CHECK (section IN
                     ('license_fees', 'grade_fees', 'regulations', 'logo', 'commune_regions')),
  data             jsonb NOT NULL CHECK (jsonb_typeof(data) = 'array'),
  source_reference text NOT NULL CHECK (length(btrim(source_reference)) BETWEEN 1 AND 300),
  validated_on     date NOT NULL,
  updated_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.stamp_federation_official_data()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_by := auth.uid();
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS stamp_federation_official_data ON public.federation_official_data;
CREATE TRIGGER stamp_federation_official_data
  BEFORE INSERT OR UPDATE ON public.federation_official_data
  FOR EACH ROW EXECUTE FUNCTION public.stamp_federation_official_data();

ALTER TABLE public.federation_official_data ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.federation_official_data FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.federation_official_data TO authenticated;

DROP POLICY IF EXISTS federation_official_data_read ON public.federation_official_data;
CREATE POLICY federation_official_data_read ON public.federation_official_data
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS federation_official_data_insert ON public.federation_official_data;
CREATE POLICY federation_official_data_insert ON public.federation_official_data
  FOR INSERT TO authenticated WITH CHECK (public.can_manage_federation_official_data());
DROP POLICY IF EXISTS federation_official_data_update ON public.federation_official_data;
CREATE POLICY federation_official_data_update ON public.federation_official_data
  FOR UPDATE TO authenticated
  USING (public.can_manage_federation_official_data())
  WITH CHECK (public.can_manage_federation_official_data());

-- Fichiers (règlements et logo). Bucket privé, consultation par lien temporaire.
-- Pas de règle de suppression ni de remplacement : les versions déposées restent.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('federation-official', 'federation-official', false, 20971520,
        ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS federation_official_files_read ON storage.objects;
CREATE POLICY federation_official_files_read ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'federation-official');
DROP POLICY IF EXISTS federation_official_files_insert ON storage.objects;
CREATE POLICY federation_official_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'federation-official' AND public.can_manage_federation_official_data());

COMMIT;

NOTIFY pgrst, 'reload schema';
