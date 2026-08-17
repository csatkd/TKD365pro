-- Staff Overdue Invoices Dashboard — Reminder Logs
-- Migration: 20260607143000_staff_overdue_invoices_reminders.sql

-- ─── Reminder channel type ────────────────────────────────────────────────────
DROP TYPE IF EXISTS public.reminder_channel CASCADE;
CREATE TYPE public.reminder_channel AS ENUM ('email', 'sms', 'notification', 'manual');

DROP TYPE IF EXISTS public.collection_status CASCADE;
CREATE TYPE public.collection_status AS ENUM ('pending', 'reminded', 'in_negotiation', 'escalated', 'resolved', 'written_off');

-- ─── Invoice reminder logs ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.invoice_reminder_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id      UUID NOT NULL REFERENCES public.club_subscription_invoices(id) ON DELETE CASCADE,
  member_id       UUID NOT NULL,
  sent_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  channel         public.reminder_channel NOT NULL DEFAULT 'email',
  message         TEXT,
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_logs_invoice_id ON public.invoice_reminder_logs(invoice_id);
CREATE INDEX IF NOT EXISTS idx_reminder_logs_member_id  ON public.invoice_reminder_logs(member_id);
CREATE INDEX IF NOT EXISTS idx_reminder_logs_sent_at    ON public.invoice_reminder_logs(sent_at DESC);

-- ─── Collection status tracking per invoice ───────────────────────────────────
ALTER TABLE public.club_subscription_invoices
  ADD COLUMN IF NOT EXISTS collection_status public.collection_status DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS collection_notes  TEXT,
  ADD COLUMN IF NOT EXISTS last_reminded_at  TIMESTAMPTZ;

-- ─── RLS ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.invoice_reminder_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_reminder_logs" ON public.invoice_reminder_logs;
CREATE POLICY "staff_manage_reminder_logs"
  ON public.invoice_reminder_logs
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── Mock demo data ───────────────────────────────────────────────────────────
DO $$
DECLARE
  v_user_id   UUID;
  v_inv1      UUID;
  v_inv2      UUID;
  v_inv3      UUID;
  v_inv4      UUID;
  v_inv5      UUID;
  v_plan_id   UUID;
  v_member1   UUID;
  v_member2   UUID;
  v_member3   UUID;
  v_member4   UUID;
  v_member5   UUID;
BEGIN
  -- Get an existing staff user
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE NOTICE 'No user found, skipping mock data';
    RETURN;
  END IF;

  -- Get or create a plan
  SELECT id INTO v_plan_id FROM public.club_subscription_plans LIMIT 1;

  IF v_plan_id IS NULL THEN
    INSERT INTO public.club_subscription_plans (id, name, amount, billing_cycle, is_active, created_by)
    VALUES (gen_random_uuid(), 'Cotisation Mensuelle', 50.00, 'mensuel', true, v_user_id)
    RETURNING id INTO v_plan_id;
  END IF;

  -- Create demo members if club_members is empty
  SELECT id INTO v_member1 FROM public.club_members LIMIT 1;

  IF v_member1 IS NULL THEN
    INSERT INTO public.club_members (id, full_name, email, belt_grade, member_status, created_by)
    VALUES
      (gen_random_uuid(), 'Ahmed Ben Salah',    'ahmed.bensalah@email.com',   'Ceinture Noire 1er Dan', 'actif',    v_user_id),
      (gen_random_uuid(), 'Fatma Trabelsi',     'fatma.trabelsi@email.com',   'Ceinture Bleue',         'actif',    v_user_id),
      (gen_random_uuid(), 'Mohamed Chaabane',   'mohamed.chaabane@email.com', 'Ceinture Rouge',         'actif',    v_user_id),
      (gen_random_uuid(), 'Sonia Mansouri',     'sonia.mansouri@email.com',   'Ceinture Verte',         'actif',    v_user_id),
      (gen_random_uuid(), 'Karim Jebali',       'karim.jebali@email.com',     'Ceinture Jaune',         'actif',    v_user_id)
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- Re-fetch member IDs
  SELECT id INTO v_member1 FROM public.club_members ORDER BY created_at LIMIT 1;
  SELECT id INTO v_member2 FROM public.club_members ORDER BY created_at LIMIT 1 OFFSET 1;
  SELECT id INTO v_member3 FROM public.club_members ORDER BY created_at LIMIT 1 OFFSET 2;
  SELECT id INTO v_member4 FROM public.club_members ORDER BY created_at LIMIT 1 OFFSET 3;
  SELECT id INTO v_member5 FROM public.club_members ORDER BY created_at LIMIT 1 OFFSET 4;

  IF v_member1 IS NULL THEN
    RAISE NOTICE 'Could not fetch members, skipping invoice mock data';
    RETURN;
  END IF;

  -- Insert overdue/pending invoices
  INSERT INTO public.club_subscription_invoices
    (id, plan_id, member_id, invoice_number, amount, due_date, payment_status, collection_status, notes, created_by)
  VALUES
    (gen_random_uuid(), v_plan_id, v_member1, 'INV-2026-001', 50.00,  (now() - interval '45 days')::date, 'en_retard',  'reminded',        'Rappel envoyé le 15/04',   v_user_id),
    (gen_random_uuid(), v_plan_id, v_member2, 'INV-2026-002', 50.00,  (now() - interval '30 days')::date, 'en_retard',  'pending',         NULL,                       v_user_id),
    (gen_random_uuid(), v_plan_id, v_member3, 'INV-2026-003', 50.00,  (now() - interval '15 days')::date, 'en_retard',  'in_negotiation',  'Accord de paiement partiel', v_user_id),
    (gen_random_uuid(), v_plan_id, v_member4, 'INV-2026-004', 50.00,  (now() - interval '5 days')::date,  'en_attente', 'pending',         NULL,                       v_user_id),
    (gen_random_uuid(), v_plan_id, v_member5, 'INV-2026-005', 100.00, (now() - interval '60 days')::date, 'en_retard',  'escalated',       'Dossier transmis au bureau', v_user_id)
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_inv1;

  -- Fetch invoice IDs for reminder logs
  SELECT id INTO v_inv1 FROM public.club_subscription_invoices WHERE invoice_number = 'INV-2026-001' LIMIT 1;
  SELECT id INTO v_inv3 FROM public.club_subscription_invoices WHERE invoice_number = 'INV-2026-003' LIMIT 1;
  SELECT id INTO v_inv5 FROM public.club_subscription_invoices WHERE invoice_number = 'INV-2026-005' LIMIT 1;

  -- Insert reminder log entries for invoices that were reminded
  IF v_inv1 IS NOT NULL THEN
    INSERT INTO public.invoice_reminder_logs (invoice_id, member_id, sent_by, channel, message, sent_at)
    VALUES
      (v_inv1, v_member1, v_user_id, 'email', 'Rappel de paiement — Facture INV-2026-001 en retard de 45 jours.', now() - interval '15 days')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF v_inv3 IS NOT NULL THEN
    INSERT INTO public.invoice_reminder_logs (invoice_id, member_id, sent_by, channel, message, sent_at)
    VALUES
      (v_inv3, v_member3, v_user_id, 'email', 'Rappel de paiement — Facture INV-2026-003 en retard de 15 jours.', now() - interval '5 days')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF v_inv5 IS NOT NULL THEN
    INSERT INTO public.invoice_reminder_logs (invoice_id, member_id, sent_by, channel, message, sent_at)
    VALUES
      (v_inv5, v_member5, v_user_id, 'email', 'Rappel urgent — Facture INV-2026-005 en retard de 60 jours. Escalade en cours.', now() - interval '20 days'),
      (v_inv5, v_member5, v_user_id, 'notification', 'Deuxième rappel envoyé.', now() - interval '10 days')
    ON CONFLICT (id) DO NOTHING;
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
