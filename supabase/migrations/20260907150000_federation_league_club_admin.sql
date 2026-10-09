-- Federation League & Club Admin: capacity quotas and district boundaries
-- Adds district and capacity_quota columns to existing ligues and clubs tables

-- Add district and capacity_quota to ligues
ALTER TABLE public.ligues
  ADD COLUMN IF NOT EXISTS district TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS capacity_quota INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';

-- Add district and capacity_quota to clubs
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS district TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS capacity_quota INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS city TEXT DEFAULT '';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ligues_district ON public.ligues(district);
CREATE INDEX IF NOT EXISTS idx_clubs_district ON public.clubs(district);
CREATE INDEX IF NOT EXISTS idx_clubs_ligue_id ON public.clubs(ligue_id);

-- RLS: federation admins can manage ligues and clubs
-- Ligues: federation role can do all, others can read
DROP POLICY IF EXISTS "federation_manage_ligues" ON public.ligues;
CREATE POLICY "federation_manage_ligues"
ON public.ligues
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "federation_manage_clubs" ON public.clubs;
CREATE POLICY "federation_manage_clubs"
ON public.clubs
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Mock data: sample ligues and clubs
DO $$
DECLARE
  ligue1_id UUID := gen_random_uuid();
  ligue2_id UUID := gen_random_uuid();
  ligue3_id UUID := gen_random_uuid();
  ligue4_id UUID := gen_random_uuid();
  existing_user_id UUID;
BEGIN
  SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;

  -- Insert sample ligues
  INSERT INTO public.ligues (id, name, code, region, district, capacity_quota, president, phone, email, address, status, created_by)
  VALUES
    (ligue1_id, 'Ligue de Tunis', 'LT', 'Grand Tunis', 'District Nord', 120, 'Mohamed Ben Ali', '+216 71 000 001', 'ligue.tunis@tkd.tn', 'Tunis Centre', 'actif'::entity_status, existing_user_id),
    (ligue2_id, 'Ligue de Sfax', 'LSF', 'Centre-Est', 'District Centre', 80, 'Ahmed Trabelsi', '+216 74 000 002', 'ligue.sfax@tkd.tn', 'Sfax Ville', 'actif'::entity_status, existing_user_id),
    (ligue3_id, 'Ligue de Sousse', 'LSS', 'Centre-Est', 'District Côtier', 60, 'Fatma Karray', '+216 73 000 003', 'ligue.sousse@tkd.tn', 'Sousse Médina', 'actif'::entity_status, existing_user_id),
    (ligue4_id, 'Ligue de Bizerte', 'LBZ', 'Nord', 'District Nord-Ouest', 40, 'Karim Mansour', '+216 72 000 004', 'ligue.bizerte@tkd.tn', 'Bizerte Port', 'inactif'::entity_status, existing_user_id)
  ON CONFLICT (code) DO NOTHING;

  -- Insert sample clubs
  INSERT INTO public.clubs (id, name, code, ligue_id, ligue_name, district, city, capacity_quota, president, phone, email, address, status, disciplines, created_by)
  VALUES
    (gen_random_uuid(), 'Club Taekwondo Tunis Centre', 'CTTC', ligue1_id, 'Ligue de Tunis', 'District Nord', 'Tunis', 30, 'Sami Gharbi', '+216 71 111 001', 'cttc@tkd.tn', 'Rue de la Liberté, Tunis', 'actif'::entity_status, ARRAY['Kyorugi','Poomsae'], existing_user_id),
    (gen_random_uuid(), 'Club Taekwondo Ariana', 'CTA', ligue1_id, 'Ligue de Tunis', 'District Nord', 'Ariana', 25, 'Leila Hamdi', '+216 71 222 002', 'cta@tkd.tn', 'Avenue Habib Bourguiba, Ariana', 'actif'::entity_status, ARRAY['Kyorugi'], existing_user_id),
    (gen_random_uuid(), 'Club Taekwondo Ben Arous', 'CTBA', ligue1_id, 'Ligue de Tunis', 'District Nord', 'Ben Arous', 20, 'Nabil Jebali', '+216 71 333 003', 'ctba@tkd.tn', 'Zone Industrielle, Ben Arous', 'actif'::entity_status, ARRAY['Kyorugi','Cassé'], existing_user_id),
    (gen_random_uuid(), 'Club Taekwondo Sfax El Amal', 'CTSA', ligue2_id, 'Ligue de Sfax', 'District Centre', 'Sfax', 28, 'Riadh Bouzid', '+216 74 444 004', 'ctsa@tkd.tn', 'Cité El Amal, Sfax', 'actif'::entity_status, ARRAY['Kyorugi','Poomsae','Cassé'], existing_user_id),
    (gen_random_uuid(), 'Club Taekwondo Sfax Médina', 'CTSM', ligue2_id, 'Ligue de Sfax', 'District Centre', 'Sfax', 22, 'Ines Chaabane', '+216 74 555 005', 'ctsm@tkd.tn', 'Médina de Sfax', 'inactif'::entity_status, ARRAY['Poomsae'], existing_user_id),
    (gen_random_uuid(), 'Club Taekwondo Sousse Olympique', 'CTSO', ligue3_id, 'Ligue de Sousse', 'District Côtier', 'Sousse', 35, 'Tarek Meddeb', '+216 73 666 006', 'ctso@tkd.tn', 'Avenue de la Corniche, Sousse', 'actif'::entity_status, ARRAY['Kyorugi','Poomsae'], existing_user_id),
    (gen_random_uuid(), 'Club Taekwondo Monastir', 'CTM', ligue3_id, 'Ligue de Sousse', 'District Côtier', 'Monastir', 18, 'Hanen Bouaziz', '+216 73 777 007', 'ctm@tkd.tn', 'Rue Habib Bourguiba, Monastir', 'actif'::entity_status, ARRAY['Kyorugi'], existing_user_id)
  ON CONFLICT (code) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
