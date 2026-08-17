-- ─── Club Portal Phase 1: Agenda, Documents, Dashboard ───────────────────────
-- Tables: club_events, club_room_reservations, club_documents

-- ─── ENUMS ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.club_event_type CASCADE;
CREATE TYPE public.club_event_type AS ENUM (
  'entrainement', 'competition', 'reunion', 'stage', 'examen_grade', 'autre'
);

DROP TYPE IF EXISTS public.club_event_status CASCADE;
CREATE TYPE public.club_event_status AS ENUM (
  'planifie', 'confirme', 'annule', 'termine'
);

DROP TYPE IF EXISTS public.club_doc_category CASCADE;
CREATE TYPE public.club_doc_category AS ENUM (
  'contrat_membre', 'certificat_medical', 'reglement_interne', 'assurance', 'autre'
);

DROP TYPE IF EXISTS public.club_doc_status CASCADE;
CREATE TYPE public.club_doc_status AS ENUM (
  'actif', 'archive', 'expire'
);

-- ─── TABLES ───────────────────────────────────────────────────────────────────

-- Club events (trainings, reservations, club events)
CREATE TABLE IF NOT EXISTS public.club_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  event_type public.club_event_type DEFAULT 'entrainement'::public.club_event_type,
  event_status public.club_event_status DEFAULT 'planifie'::public.club_event_status,
  start_datetime TIMESTAMPTZ NOT NULL,
  end_datetime TIMESTAMPTZ NOT NULL,
  location TEXT,
  room TEXT,
  max_participants INTEGER DEFAULT 0,
  registered_count INTEGER DEFAULT 0,
  is_recurring BOOLEAN DEFAULT false,
  recurrence_rule TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Club room reservations
CREATE TABLE IF NOT EXISTS public.club_room_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.club_events(id) ON DELETE SET NULL,
  reserved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  room_name TEXT NOT NULL,
  reservation_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  purpose TEXT,
  status TEXT DEFAULT 'confirme',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Club documents (contracts, medical certs, regulations)
CREATE TABLE IF NOT EXISTS public.club_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id UUID REFERENCES public.club_members(id) ON DELETE SET NULL,
  uploaded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  category public.club_doc_category DEFAULT 'autre'::public.club_doc_category,
  doc_status public.club_doc_status DEFAULT 'actif'::public.club_doc_status,
  file_name TEXT,
  file_url TEXT,
  file_size_bytes INTEGER,
  mime_type TEXT,
  expiry_date DATE,
  tags TEXT[],
  version INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ─── INDEXES ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_club_events_club_id ON public.club_events(club_id);
CREATE INDEX IF NOT EXISTS idx_club_events_start ON public.club_events(start_datetime);
CREATE INDEX IF NOT EXISTS idx_club_events_type ON public.club_events(event_type);
CREATE INDEX IF NOT EXISTS idx_club_room_reservations_club_id ON public.club_room_reservations(club_id);
CREATE INDEX IF NOT EXISTS idx_club_room_reservations_date ON public.club_room_reservations(reservation_date);
CREATE INDEX IF NOT EXISTS idx_club_documents_club_id ON public.club_documents(club_id);
CREATE INDEX IF NOT EXISTS idx_club_documents_category ON public.club_documents(category);
CREATE INDEX IF NOT EXISTS idx_club_documents_member_id ON public.club_documents(member_id);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.club_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_room_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_documents ENABLE ROW LEVEL SECURITY;

-- club_events policies
DROP POLICY IF EXISTS "club_events_select" ON public.club_events;
CREATE POLICY "club_events_select" ON public.club_events
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_events_insert" ON public.club_events;
CREATE POLICY "club_events_insert" ON public.club_events
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "club_events_update" ON public.club_events;
CREATE POLICY "club_events_update" ON public.club_events
  FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "club_events_delete" ON public.club_events;
CREATE POLICY "club_events_delete" ON public.club_events
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- club_room_reservations policies
DROP POLICY IF EXISTS "club_room_reservations_all" ON public.club_room_reservations;
CREATE POLICY "club_room_reservations_all" ON public.club_room_reservations
  FOR ALL TO authenticated USING (reserved_by = auth.uid()) WITH CHECK (reserved_by = auth.uid());

DROP POLICY IF EXISTS "club_room_reservations_select" ON public.club_room_reservations;
CREATE POLICY "club_room_reservations_select" ON public.club_room_reservations
  FOR SELECT TO authenticated USING (true);

-- club_documents policies
DROP POLICY IF EXISTS "club_documents_select" ON public.club_documents;
CREATE POLICY "club_documents_select" ON public.club_documents
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_documents_insert" ON public.club_documents;
CREATE POLICY "club_documents_insert" ON public.club_documents
  FOR INSERT TO authenticated WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "club_documents_update" ON public.club_documents;
CREATE POLICY "club_documents_update" ON public.club_documents
  FOR UPDATE TO authenticated USING (uploaded_by = auth.uid()) WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "club_documents_delete" ON public.club_documents;
CREATE POLICY "club_documents_delete" ON public.club_documents
  FOR DELETE TO authenticated USING (uploaded_by = auth.uid());

-- ─── MOCK DATA ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_club_id UUID;
  v_user_id UUID;
  v_member_id UUID;
  v_event1_id UUID := gen_random_uuid();
  v_event2_id UUID := gen_random_uuid();
  v_event3_id UUID := gen_random_uuid();
  v_event4_id UUID := gen_random_uuid();
  v_event5_id UUID := gen_random_uuid();
BEGIN
  SELECT id INTO v_club_id FROM public.clubs LIMIT 1;
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  SELECT id INTO v_member_id FROM public.club_members LIMIT 1;

  IF v_user_id IS NOT NULL THEN
    -- Events
    INSERT INTO public.club_events (id, club_id, created_by, title, event_type, event_status, start_datetime, end_datetime, location, room, max_participants, registered_count)
    VALUES
      (v_event1_id, v_club_id, v_user_id, 'Entrainement Kyorugi — Lundi', 'entrainement', 'confirme', now() + interval '1 day 18:00:00', now() + interval '1 day 20:00:00', 'Dojo Principal', 'Salle A', 20, 14),
      (v_event2_id, v_club_id, v_user_id, 'Entrainement Poomsae — Mercredi', 'entrainement', 'confirme', now() + interval '3 days 17:00:00', now() + interval '3 days 19:00:00', 'Dojo Principal', 'Salle B', 15, 10),
      (v_event3_id, v_club_id, v_user_id, 'Réunion Mensuelle Responsables', 'reunion', 'planifie', now() + interval '5 days 19:00:00', now() + interval '5 days 20:30:00', 'Salle de Réunion', 'Bureau', 10, 6),
      (v_event4_id, v_club_id, v_user_id, 'Stage Technique — Week-end', 'stage', 'confirme', now() + interval '8 days 09:00:00', now() + interval '9 days 17:00:00', 'Gymnase Municipal', 'Grand Dojo', 40, 32),
      (v_event5_id, v_club_id, v_user_id, 'Examen de Grade — Ceintures Jaunes/Oranges', 'examen_grade', 'planifie', now() + interval '14 days 10:00:00', now() + interval '14 days 13:00:00', 'Dojo Principal', 'Salle A', 25, 18)
    ON CONFLICT (id) DO NOTHING;

    -- Room reservations
    INSERT INTO public.club_room_reservations (club_id, event_id, reserved_by, room_name, reservation_date, start_time, end_time, purpose, status)
    VALUES
      (v_club_id, v_event1_id, v_user_id, 'Salle A', (now() + interval '1 day')::date, '18:00', '20:00', 'Entrainement Kyorugi', 'confirme'),
      (v_club_id, v_event2_id, v_user_id, 'Salle B', (now() + interval '3 days')::date, '17:00', '19:00', 'Entrainement Poomsae', 'confirme'),
      (v_club_id, v_event4_id, v_user_id, 'Grand Dojo', (now() + interval '8 days')::date, '09:00', '17:00', 'Stage Technique', 'confirme')
    ON CONFLICT (id) DO NOTHING;

    -- Documents
    INSERT INTO public.club_documents (club_id, member_id, uploaded_by, title, category, doc_status, file_name, mime_type, expiry_date)
    VALUES
      (v_club_id, v_member_id, v_user_id, 'Règlement Intérieur du Club 2025-2026', 'reglement_interne', 'actif', 'reglement_interieur_2025.pdf', 'application/pdf', '2026-08-31'),
      (v_club_id, v_member_id, v_user_id, 'Certificat Médical — Ahmed Benali', 'certificat_medical', 'actif', 'cert_medical_benali.pdf', 'application/pdf', '2026-09-15'),
      (v_club_id, v_member_id, v_user_id, 'Contrat Adhésion — Saison 2025-2026', 'contrat_membre', 'actif', 'contrat_adhesion_2025.pdf', 'application/pdf', '2026-06-30'),
      (v_club_id, v_member_id, v_user_id, 'Attestation Assurance Responsabilité Civile', 'assurance', 'actif', 'assurance_rc_2025.pdf', 'application/pdf', '2026-12-31'),
      (v_club_id, v_member_id, v_user_id, 'Certificat Médical — Fatima Ouali', 'certificat_medical', 'expire', 'cert_medical_ouali.pdf', 'application/pdf', '2025-12-31'),
      (v_club_id, v_member_id, v_user_id, 'Contrat Adhésion — Saison 2024-2025', 'contrat_membre', 'archive', 'contrat_adhesion_2024.pdf', 'application/pdf', '2025-06-30')
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
