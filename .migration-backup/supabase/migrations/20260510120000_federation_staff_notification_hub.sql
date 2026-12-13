-- ─── Federation Staff Notification Hub ──────────────────────────────────────
-- Adds:
--   • federation_notification_actions table — tracks staff actions on alerts
--   • Indexes for fast federation-scoped notification queries
--   • RLS policies for federation staff access
--   • Sample federation notifications for immediate visibility

-- 1. Create federation_notification_actions table
CREATE TABLE IF NOT EXISTS public.federation_notification_actions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID REFERENCES public.notifications(id) ON DELETE CASCADE,
  staff_id        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  action_type     TEXT NOT NULL, -- 'approved', 'rejected', 'flagged', 'escalated', 'noted'
  action_note     TEXT,
  source_category TEXT NOT NULL, -- 'competition', 'payment', 'athlete_submission'
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fed_notif_actions_notif_id
  ON public.federation_notification_actions(notification_id);
CREATE INDEX IF NOT EXISTS idx_fed_notif_actions_staff_id
  ON public.federation_notification_actions(staff_id);
CREATE INDEX IF NOT EXISTS idx_fed_notif_actions_category
  ON public.federation_notification_actions(source_category);
CREATE INDEX IF NOT EXISTS idx_fed_notif_actions_created_at
  ON public.federation_notification_actions(created_at DESC);

-- 2. Indexes on notifications for federation queries
CREATE INDEX IF NOT EXISTS idx_notifications_role_target
  ON public.notifications(role_target);
CREATE INDEX IF NOT EXISTS idx_notifications_source_type
  ON public.notifications(source_type);
CREATE INDEX IF NOT EXISTS idx_notifications_priority
  ON public.notifications(priority);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at
  ON public.notifications(created_at DESC);

-- 3. Enable RLS
ALTER TABLE public.federation_notification_actions ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies

-- Federation staff can read all notification actions
DROP POLICY IF EXISTS "fed_staff_read_notif_actions" ON public.federation_notification_actions;
CREATE POLICY "fed_staff_read_notif_actions"
  ON public.federation_notification_actions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- Federation staff can insert their own actions
DROP POLICY IF EXISTS "fed_staff_insert_notif_actions" ON public.federation_notification_actions;
CREATE POLICY "fed_staff_insert_notif_actions"
  ON public.federation_notification_actions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    staff_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- 5. Sample federation notifications for immediate visibility
DO $$
DECLARE
  v_fed_user_id UUID;
BEGIN
  SELECT id INTO v_fed_user_id
  FROM public.user_profiles
  WHERE role = 'federation'
  LIMIT 1;

  IF v_fed_user_id IS NULL THEN
    SELECT id INTO v_fed_user_id
    FROM public.user_profiles
    LIMIT 1;
  END IF;

  IF v_fed_user_id IS NOT NULL THEN
    INSERT INTO public.notifications
      (user_id, type, priority, title, message, action_url, action_label,
       source_type, role_target, is_read, is_dismissed)
    VALUES
      -- Competition alerts
      (v_fed_user_id, 'competition', 'high',
       'Nouvelle inscription compétition — Championnat National 2026',
       'Le Club Taekwondo Alger a soumis 12 inscriptions pour le Championnat National 2026. Validation requise avant le 15 mai.',
       '/federation-competition-registrations', 'Valider les inscriptions',
       'competitions', 'federation', false, false),

      (v_fed_user_id, 'competition', 'medium',
       'Modification programme — Coupe de la Fédération',
       'Le calendrier de la Coupe de la Fédération a été modifié. 3 clubs affectés doivent être notifiés.',
       '/federation-competitions', 'Voir les modifications',
       'competitions', 'federation', false, false),

      (v_fed_user_id, 'competition', 'high',
       'Approbation tableau requise — Kyorugi -68kg',
       'Le tableau de la catégorie Kyorugi -68kg du Championnat National est en attente d''approbation fédérale.',
       '/bracket-approval-gate', 'Approuver le tableau',
       'bracket_approval_requests', 'federation', false, false),

      -- Payment alerts
      (v_fed_user_id, 'payment', 'high',
       'Paiement en attente de vérification — Club Oran',
       'Le Club Taekwondo Oran a soumis un virement de 45 000 DZD pour 9 inscriptions. Référence : VIR-2026-0412.',
       '/federation-payment-admin', 'Vérifier le paiement',
       'competition_entry_payments', 'federation', false, false),

      (v_fed_user_id, 'payment', 'medium',
       'Réconciliation requise — 3 paiements non confirmés',
       '3 paiements d''inscription sont en attente de réconciliation depuis plus de 48h. Action requise.',
       '/staff-payment-reconciliation', 'Réconcilier',
       'competition_entry_payments', 'federation', false, false),

      (v_fed_user_id, 'payment', 'low',
       'Paiement confirmé — Club Constantine',
       'Le paiement de 30 000 DZD du Club Constantine pour 6 inscriptions a été confirmé et validé.',
       '/federation-payment-admin', 'Voir le reçu',
       'payment_verifications', 'federation', true, false),

      -- Athlete submission alerts
      (v_fed_user_id, 'registration_confirmation', 'high',
       'Dossier athlète incomplet — Ahmed Benali',
       'Le dossier d''inscription de l''athlète Ahmed Benali (Club Alger) est incomplet. Documents manquants : certificat médical, photo d''identité.',
       '/federation-competition-registrations', 'Voir le dossier',
       'event_registrations', 'federation', false, false),

      (v_fed_user_id, 'registration_confirmation', 'medium',
       '8 nouvelles inscriptions athlètes — Coupe Régionale',
       '8 athlètes de 3 clubs différents ont soumis leurs inscriptions pour la Coupe Régionale. Validation en attente.',
       '/federation-competition-registrations', 'Valider les dossiers',
       'event_registrations', 'federation', false, false),

      (v_fed_user_id, 'grade', 'medium',
       'Demandes de passage de grade — 15 athlètes',
       '15 athlètes ont soumis leurs demandes de passage de grade pour la session de mai 2026. Examen des dossiers requis.',
       '/passage-grades', 'Examiner les dossiers',
       'grade_passages', 'federation', false, false),

      (v_fed_user_id, 'certification', 'low',
       'Certification arbitre approuvée — Karim Meziane',
       'La certification d''arbitre de niveau 2 de Karim Meziane a été approuvée et enregistrée.',
       '/judge-staff', 'Voir la certification',
       'judge_certifications', 'federation', true, false),

      -- Check-in / event alerts
      (v_fed_user_id, 'check_in_reminder', 'high',
       'Taux de présence faible — Championnat Régional',
       'Seulement 67% des athlètes inscrits ont pointé leur présence pour le Championnat Régional. 12 absences non justifiées.',
       '/event-checkin', 'Voir le pointage',
       'event_checkins', 'federation', false, false),

      (v_fed_user_id, 'event_update', 'medium',
       'Mise à jour règlement — Kyorugi 2026',
       'Le règlement technique Kyorugi 2026 a été mis à jour. Les clubs doivent être informés avant le prochain championnat.',
       '/federation-documents', 'Voir le règlement',
       'federation_documents', 'federation', false, false)
    ON CONFLICT DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample federation notifications failed: %', SQLERRM;
END $$;
