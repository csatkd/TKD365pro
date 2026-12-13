-- ============================================================
-- Migration: Admin Audit Events + Content Workflow States
-- Timestamp: 20260412020000
-- ============================================================

-- ─── 1. admin_audit_events table ─────────────────────────────────────────────
-- Dedicated table for the 4 tracked event types:
-- permission_changed, template_edited, credential_generated, content_published

CREATE TABLE IF NOT EXISTS public.admin_audit_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type     TEXT NOT NULL CHECK (action_type IN (
                    'permission_changed', 'template_edited', 'credential_generated',
                    'content_published', 'user_created', 'user_deleted',
                    'role_assigned', 'settings_changed'
                  )),
  severity        TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  actor_id        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_name      TEXT NOT NULL DEFAULT '',
  actor_email     TEXT NOT NULL DEFAULT '',
  actor_role      TEXT NOT NULL DEFAULT '',
  target          TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',
  ip_address      TEXT DEFAULT '',
  metadata        JSONB DEFAULT '{}'::JSONB,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_events_action_type ON public.admin_audit_events(action_type);
CREATE INDEX IF NOT EXISTS idx_admin_audit_events_severity ON public.admin_audit_events(severity);
CREATE INDEX IF NOT EXISTS idx_admin_audit_events_actor_id ON public.admin_audit_events(actor_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_events_created_at ON public.admin_audit_events(created_at DESC);

ALTER TABLE public.admin_audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_admin_audit_events" ON public.admin_audit_events;
CREATE POLICY "authenticated_read_admin_audit_events"
ON public.admin_audit_events FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated_insert_admin_audit_events" ON public.admin_audit_events;
CREATE POLICY "authenticated_insert_admin_audit_events"
ON public.admin_audit_events FOR INSERT TO authenticated WITH CHECK (true);

-- ─── 2. content_items table (workflow states) ─────────────────────────────────

CREATE TABLE IF NOT EXISTS public.content_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section         TEXT NOT NULL CHECK (section IN ('federation-profile', 'club-profiles', 'events', 'media')),
  title           TEXT NOT NULL,
  subtitle        TEXT,
  body            TEXT NOT NULL DEFAULT '',
  image_url       TEXT,
  image_alt       TEXT,
  tags            TEXT[] DEFAULT ARRAY[]::TEXT[],

  -- Workflow state
  workflow_status TEXT NOT NULL DEFAULT 'draft' CHECK (workflow_status IN ('draft', 'pending', 'approved', 'published', 'scheduled', 'archived', 'rejected')),

  -- Reviewer assignment
  reviewer_id     UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewer_name   TEXT,
  reviewed_at     TIMESTAMPTZ,
  review_note     TEXT,

  -- Scheduling
  scheduled_at    TIMESTAMPTZ,
  published_at    TIMESTAMPTZ,

  -- Authorship
  author_id       UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  author_name     TEXT NOT NULL DEFAULT 'Admin',

  views           INTEGER DEFAULT 0,
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_items_section ON public.content_items(section);
CREATE INDEX IF NOT EXISTS idx_content_items_workflow_status ON public.content_items(workflow_status);
CREATE INDEX IF NOT EXISTS idx_content_items_author_id ON public.content_items(author_id);
CREATE INDEX IF NOT EXISTS idx_content_items_reviewer_id ON public.content_items(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_content_items_created_at ON public.content_items(created_at DESC);

-- ─── 3. content_comments table ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.content_comments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_item_id UUID NOT NULL REFERENCES public.content_items(id) ON DELETE CASCADE,
  author_id       UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  author_name     TEXT NOT NULL DEFAULT '',
  author_role     TEXT NOT NULL DEFAULT '',
  body            TEXT NOT NULL,
  comment_type    TEXT NOT NULL DEFAULT 'comment' CHECK (comment_type IN ('comment', 'review', 'approval', 'rejection', 'system')),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_comments_item_id ON public.content_comments(content_item_id);
CREATE INDEX IF NOT EXISTS idx_content_comments_created_at ON public.content_comments(created_at DESC);

-- ─── 4. updated_at trigger for content_items ─────────────────────────────────

DROP TRIGGER IF EXISTS on_content_items_updated ON public.content_items;
CREATE TRIGGER on_content_items_updated
  BEFORE UPDATE ON public.content_items
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ─── 5. RLS for content_items ─────────────────────────────────────────────────

ALTER TABLE public.content_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_content_items" ON public.content_items;
CREATE POLICY "authenticated_read_content_items"
ON public.content_items FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated_manage_content_items" ON public.content_items;
CREATE POLICY "authenticated_manage_content_items"
ON public.content_items FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- ─── 6. RLS for content_comments ─────────────────────────────────────────────

ALTER TABLE public.content_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_content_comments" ON public.content_comments;
CREATE POLICY "authenticated_read_content_comments"
ON public.content_comments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated_manage_content_comments" ON public.content_comments;
CREATE POLICY "authenticated_manage_content_comments"
ON public.content_comments FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- ─── 7. Seed admin_audit_events with realistic sample data ───────────────────

DO $$
DECLARE
  admin_id UUID;
BEGIN
  SELECT id INTO admin_id FROM public.user_profiles LIMIT 1;

  IF admin_id IS NOT NULL THEN
    INSERT INTO public.admin_audit_events (
      action_type, severity, actor_id, actor_name, actor_email, actor_role,
      target, description, ip_address, metadata, created_at
    ) VALUES
      ('permission_changed', 'critical', admin_id, 'Dr. Kamel Hajji', 'k.hajji@ftt.tn', 'Super Admin',
       'Rôle: Arbitre',
       'Modification des permissions du rôle "Arbitre" — accès au module Compétitions activé',
       '196.203.14.22',
       '{"module": "Compétitions", "before": "Lecture seule", "after": "Lecture + Écriture"}'::JSONB,
       NOW() - INTERVAL '2 hours'),

      ('content_published', 'info', admin_id, 'Sonia Trabelsi', 's.trabelsi@ftt.tn', 'Admin Fédération',
       'Page: Profil Fédération',
       'Publication de la page "Profil Fédération" — section Présentation mise à jour',
       '196.203.14.55',
       '{"section": "Présentation", "status": "Publié"}'::JSONB,
       NOW() - INTERVAL '3 hours'),

      ('template_edited', 'info', admin_id, 'Ahmed Bensalem', 'a.bensalem@ftt.tn', 'Admin Templates',
       'Modèle: Accréditation Athlète A6',
       'Modification du modèle "Accréditation Athlète A6" — couleur d''accent changée',
       '41.228.100.12',
       '{"template_id": "tpl-001", "field": "accent_color", "before": "#1a56db", "after": "#e02424"}'::JSONB,
       NOW() - INTERVAL '5 hours'),

      ('credential_generated', 'warning', admin_id, 'Sonia Trabelsi', 's.trabelsi@ftt.tn', 'Admin Fédération',
       'Événement: Championnat National Senior 2026',
       'Génération de 45 accréditations pour le Championnat National Senior 2026',
       '196.203.14.55',
       '{"count": "45", "type": "Accréditation Athlète", "event": "Championnat National Senior 2026"}'::JSONB,
       NOW() - INTERVAL '8 hours'),

      ('role_assigned', 'critical', admin_id, 'Dr. Kamel Hajji', 'k.hajji@ftt.tn', 'Super Admin',
       'Utilisateur: Mounir Chaabane',
       'Attribution du rôle "Admin Fédération" à l''utilisateur Mounir Chaabane',
       '196.203.14.22',
       '{"role": "Admin Fédération", "user_id": "usr-0042"}'::JSONB,
       NOW() - INTERVAL '1 day'),

      ('content_published', 'info', admin_id, 'Mounir Chaabane', 'm.chaabane@ftt.tn', 'Admin Fédération',
       'Article: Résultats Open International',
       'Publication de l''article "Résultats Open International de Tunis 2026"',
       '197.0.22.88',
       '{"content_type": "Article", "status": "Publié"}'::JSONB,
       NOW() - INTERVAL '1 day 2 hours'),

      ('template_edited', 'info', admin_id, 'Ahmed Bensalem', 'a.bensalem@ftt.tn', 'Admin Templates',
       'Modèle: Certificat Participation Coach A4',
       'Création du modèle "Certificat Participation Coach A4"',
       '41.228.100.12',
       '{"template_id": "tpl-009", "action": "Création", "format": "A4"}'::JSONB,
       NOW() - INTERVAL '1 day 5 hours'),

      ('permission_changed', 'critical', admin_id, 'Dr. Kamel Hajji', 'k.hajji@ftt.tn', 'Super Admin',
       'Rôle: Club Manager',
       'Révocation de l''accès au module "Finances" pour le rôle "Club Manager"',
       '196.203.14.22',
       '{"module": "Finances", "action": "Révocation", "role": "Club Manager"}'::JSONB,
       NOW() - INTERVAL '2 days'),

      ('credential_generated', 'warning', admin_id, 'Sonia Trabelsi', 's.trabelsi@ftt.tn', 'Admin Fédération',
       'Événement: Stage National d''Arbitrage',
       'Génération de 12 certificats de participation pour le Stage d''Arbitrage',
       '196.203.14.55',
       '{"count": "12", "type": "Certificat Participation", "event": "Stage National d''Arbitrage"}'::JSONB,
       NOW() - INTERVAL '2 days 3 hours'),

      ('settings_changed', 'critical', admin_id, 'Dr. Kamel Hajji', 'k.hajji@ftt.tn', 'Super Admin',
       'Paramètres: Sécurité',
       'Modification des paramètres de sécurité — durée de session réduite à 4h',
       '196.203.14.22',
       '{"setting": "session_duration", "before": "8h", "after": "4h"}'::JSONB,
       NOW() - INTERVAL '3 days')
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Seed admin_audit_events failed: %', SQLERRM;
END $$;

-- ─── 8. Seed content_items with workflow states ───────────────────────────────

DO $$
DECLARE
  admin_id UUID;
BEGIN
  SELECT id INTO admin_id FROM public.user_profiles LIMIT 1;

  INSERT INTO public.content_items (
    section, title, subtitle, body, image_url, image_alt, tags,
    workflow_status, author_id, author_name, views, published_at, updated_at, created_at
  ) VALUES
    ('federation-profile',
     'Présentation de la Fédération Tunisienne de Taekwondo',
     'Excellence, Discipline, Dépassement de soi',
     'La Fédération Tunisienne de Taekwondo (FTT) est l''organe directeur du Taekwondo en Tunisie, affiliée à World Taekwondo et au Comité Olympique Tunisien. Fondée en 1976, elle supervise le développement de la discipline à travers tout le territoire national.',
     'https://images.unsplash.com/photo-1689707635807-506186640079',
     'Athlètes de Taekwondo en compétition nationale',
     ARRAY['fédération', 'présentation', 'officiel'],
     'published', admin_id, 'Admin Fédération', 1240,
     NOW() - INTERVAL '11 days', NOW() - INTERVAL '2 days', NOW() - INTERVAL '11 days'),

    ('federation-profile',
     'Mission et Valeurs',
     NULL,
     'Notre mission est de promouvoir le Taekwondo comme sport olympique et art martial, en développant les compétences techniques et les valeurs humaines chez nos athlètes.',
     NULL, NULL,
     ARRAY['mission', 'valeurs'],
     'published', admin_id, 'Admin Fédération', 890,
     NOW() - INTERVAL '11 days', NOW() - INTERVAL '4 days', NOW() - INTERVAL '11 days'),

    ('events',
     'Championnat National Senior 2026',
     '15-17 Mai 2026 — Salle Omnisports de Rades',
     'Le Championnat National Senior 2026 réunira les meilleurs athlètes tunisiens dans toutes les catégories de poids.',
     'https://img.rocket.new/generatedImages/rocket_gen_img_1e5bcb74b-1771094355370.png',
     'Compétition de Taekwondo en salle omnisports',
     ARRAY['championnat', 'senior', '2026'],
     'approved', admin_id, 'Admin Événements', 2100,
     NOW() - INTERVAL '7 days', NOW() - INTERVAL '1 day', NOW() - INTERVAL '7 days'),

    ('events',
     'Stage National de Poomsae — Juin 2026',
     'Formation intensive pour compétiteurs élite',
     'Un stage intensif de 5 jours dédié aux compétiteurs de Poomsae de haut niveau. Encadré par des maîtres internationaux.',
     NULL, NULL,
     ARRAY['poomsae', 'stage', 'formation'],
     'pending', admin_id, 'Admin Événements', 0,
     NULL, NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day'),

    ('club-profiles',
     'Club TKD Tunis — Profil Officiel',
     'Champion National 2024 & 2025',
     'Le Club TKD Tunis est l''un des clubs les plus titrés de Tunisie avec plus de 200 membres actifs.',
     'https://img.rocket.new/generatedImages/rocket_gen_img_1fe6ef855-1775944627108.png',
     'Dojo du Club TKD Tunis avec athlètes à l''entraînement',
     ARRAY['club', 'tunis', 'champion'],
     'published', admin_id, 'Gestionnaire Club', 560,
     NOW() - INTERVAL '28 days', NOW() - INTERVAL '5 days', NOW() - INTERVAL '28 days'),

    ('media',
     'Galerie — Championnat National 2025',
     NULL,
     'Revivez les meilleurs moments du Championnat National 2025 à travers notre galerie photo officielle.',
     'https://img.rocket.new/generatedImages/rocket_gen_img_10a5e3e71-1775944627498.png',
     'Galerie photos du Championnat National 2025',
     ARRAY['galerie', 'photos', '2025'],
     'draft', admin_id, 'Admin Média', 0,
     NULL, NOW(), NOW())
  ON CONFLICT (id) DO NOTHING;

  -- Add sample comments for the pending item
  INSERT INTO public.content_comments (
    content_item_id, author_id, author_name, author_role, body, comment_type, created_at
  )
  SELECT
    ci.id,
    admin_id,
    'Admin Fédération',
    'Admin Fédération',
    'Contenu soumis pour révision. Veuillez vérifier les dates et les informations du stage.',
    'system',
    NOW() - INTERVAL '1 day'
  FROM public.content_items ci
  WHERE ci.title = 'Stage National de Poomsae — Juin 2026'
  LIMIT 1
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Seed content_items failed: %', SQLERRM;
END $$;
