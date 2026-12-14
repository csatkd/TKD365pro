-- TKD365 — Fermer les accès RLS encore ouverts sur les tables sensibles.
-- À exécuter après 20261213_enforce_role_scoped_access.sql et
-- 20261214_scope_registration_payment_access.sql.
-- Idempotent. Ne modifie ni ne supprime de données métier.
--
-- Périmètre :
--   * tables ouvertes au public : vérifications d'e-mail du personnel,
--     paiements d'inscription, certificats de stage, chronologie des
--     réclamations, journal d'avancement automatique des tableaux ;
--   * tables internes des clubs : budgets, transactions, factures et plans
--     d'abonnement, membres, affiliations, documents ;
--   * tables médicales / d'audit : incidents médicaux, décisions de validation
--     de paiement, journal Mobile Money, journaux d'audit administrateur.

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- Fonctions d'aide (SECURITY DEFINER pour éviter toute récursion RLS)
-- ─────────────────────────────────────────────────────────────────────────────

-- Compte actif ayant l'un des rôles donnés.
CREATE OR REPLACE FUNCTION public.ap_has_active_role(p_roles text[])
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
      AND p.role::text = ANY (p_roles)
  );
$$;

REVOKE ALL ON FUNCTION public.ap_has_active_role(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_has_active_role(text[]) TO authenticated;

-- Ligne interne d'un club : le personnel fédéral actif, un compte club actif
-- du même club, ou — pour les anciennes lignes sans club — le compte club qui
-- l'a créée.
CREATE OR REPLACE FUNCTION public.ap_can_manage_club_row(
  p_club_id uuid,
  p_creator_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_staff_user()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role::text = 'club'
        AND (
          (p_club_id IS NOT NULL
            AND NULLIF(p.club_id, '') IS NOT NULL
            AND p_club_id = NULLIF(p.club_id, '')::uuid)
          OR (p_club_id IS NULL AND p_creator_id = auth.uid())
        )
    );
$$;

REVOKE ALL ON FUNCTION public.ap_can_manage_club_row(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_can_manage_club_row(uuid, uuid) TO authenticated;

-- Les écrans club n'envoient pas toujours club_id : on le complète avec le
-- club du compte (ou celui du membre facturé) pour que la ligne reste dans le
-- périmètre du club qui l'a créée.
CREATE OR REPLACE FUNCTION public.ap_fill_club_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.club_id IS NULL THEN
    -- Nested IF: PL/pgSQL would otherwise resolve NEW.member_id on tables
    -- that have no such column.
    IF TG_TABLE_NAME = 'club_subscription_invoices' THEN
      IF NEW.member_id IS NOT NULL THEN
        SELECT m.club_id INTO NEW.club_id
        FROM public.club_members m WHERE m.id = NEW.member_id;
      END IF;
    END IF;
    IF NEW.club_id IS NULL AND NOT public.is_staff_user() THEN
      NEW.club_id := public.ap_current_club_id();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_fill_club_id() FROM PUBLIC, anon, authenticated;

-- Lecture des pièces d'un dossier club : propriétaire/même club (via
-- is_club_dossier_accessible) ou entraîneur actif rattaché au même club.
CREATE OR REPLACE FUNCTION public.ap_can_read_club_dossier(p_dossier_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_club_dossier_accessible(p_dossier_id)
    OR EXISTS (
      SELECT 1
      FROM public.club_competition_dossiers d
      JOIN public.user_profiles p ON p.id = auth.uid()
      WHERE d.id = p_dossier_id
        AND p.is_active = true
        AND p.role::text = 'coach'
        AND NULLIF(p.club_id, '') IS NOT NULL
        AND d.club_id = NULLIF(p.club_id, '')::uuid
    );
$$;

REVOKE ALL ON FUNCTION public.ap_can_read_club_dossier(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_can_read_club_dossier(uuid) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Tables exposées au public
-- ─────────────────────────────────────────────────────────────────────────────

-- 1a. Vérifications d'e-mail du personnel : personnel fédéral uniquement.
-- La confirmation par code (page publique) passe par une fonction dédiée qui
-- ne révèle ni le jeton ni les autres demandes.
ALTER TABLE public.staff_email_verifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_email_verif_open_access ON public.staff_email_verifications;
DROP POLICY IF EXISTS staff_email_verifications_staff_all ON public.staff_email_verifications;
CREATE POLICY staff_email_verifications_staff_all
  ON public.staff_email_verifications FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

CREATE OR REPLACE FUNCTION public.confirm_staff_email_verification(
  p_staff_id uuid,
  p_token text
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_record public.staff_email_verifications%ROWTYPE;
BEGIN
  IF p_staff_id IS NULL OR p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN 'invalid';
  END IF;

  SELECT * INTO v_record
  FROM public.staff_email_verifications v
  WHERE v.staff_id = p_staff_id
    AND v.token = p_token
    AND v.verified_at IS NULL
  ORDER BY v.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'invalid';
  END IF;
  IF v_record.expires_at < now() THEN
    RETURN 'expired';
  END IF;

  UPDATE public.staff_email_verifications
  SET verified_at = now()
  WHERE id = v_record.id;

  UPDATE public.federation_staff
  SET email_verified = true, updated_at = now()
  WHERE id = p_staff_id;

  RETURN 'verified';
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_staff_email_verification(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_staff_email_verification(uuid, text) TO anon, authenticated;

-- 1b. Paiements d'inscription aux compétitions : lecture et gestion par le
-- personnel fédéral ; les formulaires publics peuvent seulement joindre un
-- paiement à une inscription qu'ils viennent de créer.
CREATE OR REPLACE FUNCTION public.ap_can_attach_entry_payment(p_entry_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_entry_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.competition_public_entries e
      WHERE e.id = p_entry_id
        AND e.created_at >= now() - interval '2 hours'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.competition_entry_payments pay
      WHERE pay.entry_id = p_entry_id
    );
$$;

REVOKE ALL ON FUNCTION public.ap_can_attach_entry_payment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ap_can_attach_entry_payment(uuid) TO anon, authenticated;

ALTER TABLE public.competition_entry_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_insert_entry_payments ON public.competition_entry_payments;
DROP POLICY IF EXISTS public_read_entry_payments ON public.competition_entry_payments;
DROP POLICY IF EXISTS staff_manage_entry_payments ON public.competition_entry_payments;
DROP POLICY IF EXISTS entry_payments_staff_all ON public.competition_entry_payments;
DROP POLICY IF EXISTS entry_payments_submit_new_entry ON public.competition_entry_payments;

CREATE POLICY entry_payments_staff_all
  ON public.competition_entry_payments FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

CREATE POLICY entry_payments_submit_new_entry
  ON public.competition_entry_payments FOR INSERT TO anon, authenticated
  WITH CHECK (
    recorded_by IS NULL
    AND receipt_url IS NULL
    AND public.ap_can_attach_entry_payment(entry_id)
  );

-- 1c. Certificats de stage : personnel fédéral ; formateur (coach/maître) pour
-- les attestations qu'il a générées ; participant pour ses propres
-- attestations (même e-mail que son compte).
ALTER TABLE public.stage_certificates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stage_certificates_select ON public.stage_certificates;
DROP POLICY IF EXISTS stage_certificates_insert ON public.stage_certificates;
DROP POLICY IF EXISTS stage_certificates_update ON public.stage_certificates;
DROP POLICY IF EXISTS stage_certificates_delete ON public.stage_certificates;
DROP POLICY IF EXISTS stage_certificates_select_scoped ON public.stage_certificates;
DROP POLICY IF EXISTS stage_certificates_insert_scoped ON public.stage_certificates;
DROP POLICY IF EXISTS stage_certificates_update_scoped ON public.stage_certificates;
DROP POLICY IF EXISTS stage_certificates_delete_staff ON public.stage_certificates;

CREATE POLICY stage_certificates_select_scoped
  ON public.stage_certificates FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR (created_by = auth.uid() AND public.ap_has_active_role(ARRAY['coach', 'maitre']))
    OR (
      NULLIF(btrim(participant_email), '') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.user_profiles p
        WHERE p.id = auth.uid()
          AND p.is_active = true
          AND lower(btrim(p.email)) = lower(btrim(participant_email))
      )
    )
  );

CREATE POLICY stage_certificates_insert_scoped
  ON public.stage_certificates FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR (created_by = auth.uid() AND public.ap_has_active_role(ARRAY['coach', 'maitre']))
  );

CREATE POLICY stage_certificates_update_scoped
  ON public.stage_certificates FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR (created_by = auth.uid() AND public.ap_has_active_role(ARRAY['coach', 'maitre']))
  )
  WITH CHECK (
    public.is_staff_user()
    OR (created_by = auth.uid() AND public.ap_has_active_role(ARRAY['coach', 'maitre']))
  );

CREATE POLICY stage_certificates_delete_staff
  ON public.stage_certificates FOR DELETE TO authenticated
  USING (public.is_staff_user());

-- 1d. Chronologie des réclamations : personnel fédéral uniquement.
ALTER TABLE public.protest_resolution_timeline ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_all_protest_timeline ON public.protest_resolution_timeline;
DROP POLICY IF EXISTS protest_timeline_staff_all ON public.protest_resolution_timeline;
CREATE POLICY protest_timeline_staff_all
  ON public.protest_resolution_timeline FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

-- 1e. Journal d'avancement automatique : personnel fédéral et arbitres actifs.
ALTER TABLE public.bracket_advancement_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS bracket_advancement_log_select ON public.bracket_advancement_log;
DROP POLICY IF EXISTS bracket_advancement_log_insert ON public.bracket_advancement_log;
DROP POLICY IF EXISTS bracket_advancement_log_select_scoped ON public.bracket_advancement_log;
DROP POLICY IF EXISTS bracket_advancement_log_insert_scoped ON public.bracket_advancement_log;
CREATE POLICY bracket_advancement_log_select_scoped
  ON public.bracket_advancement_log FOR SELECT TO authenticated
  USING (public.is_staff_user() OR public.ap_has_active_role(ARRAY['arbitre']));
CREATE POLICY bracket_advancement_log_insert_scoped
  ON public.bracket_advancement_log FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR (
      public.ap_has_active_role(ARRAY['arbitre'])
      AND (advanced_by IS NULL OR advanced_by = auth.uid())
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Tables internes des clubs
-- ─────────────────────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS trg_fill_club_id ON public.club_budgets;
CREATE TRIGGER trg_fill_club_id BEFORE INSERT ON public.club_budgets
  FOR EACH ROW EXECUTE FUNCTION public.ap_fill_club_id();
DROP TRIGGER IF EXISTS trg_fill_club_id ON public.club_transactions;
CREATE TRIGGER trg_fill_club_id BEFORE INSERT ON public.club_transactions
  FOR EACH ROW EXECUTE FUNCTION public.ap_fill_club_id();
DROP TRIGGER IF EXISTS trg_fill_club_id ON public.club_subscription_invoices;
CREATE TRIGGER trg_fill_club_id BEFORE INSERT ON public.club_subscription_invoices
  FOR EACH ROW EXECUTE FUNCTION public.ap_fill_club_id();
DROP TRIGGER IF EXISTS trg_fill_club_id ON public.club_subscription_plans;
CREATE TRIGGER trg_fill_club_id BEFORE INSERT ON public.club_subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.ap_fill_club_id();
DROP TRIGGER IF EXISTS trg_fill_club_id ON public.club_members;
CREATE TRIGGER trg_fill_club_id BEFORE INSERT ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public.ap_fill_club_id();
DROP TRIGGER IF EXISTS trg_fill_club_id ON public.club_documents;
CREATE TRIGGER trg_fill_club_id BEFORE INSERT ON public.club_documents
  FOR EACH ROW EXECUTE FUNCTION public.ap_fill_club_id();

-- 2a. Budgets
ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS club_budgets_authenticated_all ON public.club_budgets;
DROP POLICY IF EXISTS club_budgets_scoped_all ON public.club_budgets;
CREATE POLICY club_budgets_scoped_all
  ON public.club_budgets FOR ALL TO authenticated
  USING (public.ap_can_manage_club_row(club_id, created_by))
  WITH CHECK (public.ap_can_manage_club_row(club_id, created_by));

-- 2b. Transactions
ALTER TABLE public.club_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS club_transactions_authenticated_all ON public.club_transactions;
DROP POLICY IF EXISTS club_transactions_scoped_all ON public.club_transactions;
CREATE POLICY club_transactions_scoped_all
  ON public.club_transactions FOR ALL TO authenticated
  USING (public.ap_can_manage_club_row(club_id, created_by))
  WITH CHECK (public.ap_can_manage_club_row(club_id, created_by));

-- 2c. Factures d'abonnement
ALTER TABLE public.club_subscription_invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sub_invoices_authenticated_all ON public.club_subscription_invoices;
DROP POLICY IF EXISTS sub_invoices_scoped_all ON public.club_subscription_invoices;
CREATE POLICY sub_invoices_scoped_all
  ON public.club_subscription_invoices FOR ALL TO authenticated
  USING (public.ap_can_manage_club_row(club_id, created_by))
  WITH CHECK (public.ap_can_manage_club_row(club_id, created_by));

-- 2d. Plans d'abonnement
ALTER TABLE public.club_subscription_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sub_plans_authenticated_all ON public.club_subscription_plans;
DROP POLICY IF EXISTS sub_plans_scoped_all ON public.club_subscription_plans;
CREATE POLICY sub_plans_scoped_all
  ON public.club_subscription_plans FOR ALL TO authenticated
  USING (public.ap_can_manage_club_row(club_id, created_by))
  WITH CHECK (public.ap_can_manage_club_row(club_id, created_by));

-- 2e. Membres : gestion par le club ; un membre lit sa propre fiche.
ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS club_members_select ON public.club_members;
DROP POLICY IF EXISTS club_members_insert ON public.club_members;
DROP POLICY IF EXISTS club_members_update ON public.club_members;
DROP POLICY IF EXISTS club_members_delete ON public.club_members;
DROP POLICY IF EXISTS club_members_select_scoped ON public.club_members;
DROP POLICY IF EXISTS club_members_insert_scoped ON public.club_members;
DROP POLICY IF EXISTS club_members_update_scoped ON public.club_members;
DROP POLICY IF EXISTS club_members_delete_scoped ON public.club_members;
CREATE POLICY club_members_select_scoped
  ON public.club_members FOR SELECT TO authenticated
  USING (public.ap_can_manage_club_row(club_id, NULL) OR user_id = auth.uid());
CREATE POLICY club_members_insert_scoped
  ON public.club_members FOR INSERT TO authenticated
  WITH CHECK (public.ap_can_manage_club_row(club_id, NULL));
CREATE POLICY club_members_update_scoped
  ON public.club_members FOR UPDATE TO authenticated
  USING (public.ap_can_manage_club_row(club_id, NULL))
  WITH CHECK (public.ap_can_manage_club_row(club_id, NULL));
CREATE POLICY club_members_delete_scoped
  ON public.club_members FOR DELETE TO authenticated
  USING (public.ap_can_manage_club_row(club_id, NULL));

-- 2f. Affiliations : le club lit les siennes ; seule la fédération les gère.
ALTER TABLE public.club_affiliations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS club_affiliations_select ON public.club_affiliations;
DROP POLICY IF EXISTS club_affiliations_insert ON public.club_affiliations;
DROP POLICY IF EXISTS club_affiliations_update ON public.club_affiliations;
DROP POLICY IF EXISTS club_affiliations_delete ON public.club_affiliations;
DROP POLICY IF EXISTS club_affiliations_select_scoped ON public.club_affiliations;
DROP POLICY IF EXISTS club_affiliations_staff_write ON public.club_affiliations;
CREATE POLICY club_affiliations_select_scoped
  ON public.club_affiliations FOR SELECT TO authenticated
  USING (public.ap_can_manage_club_row(club_id, NULL));
CREATE POLICY club_affiliations_staff_write
  ON public.club_affiliations FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

-- 2g. Documents du club
ALTER TABLE public.club_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS club_documents_select ON public.club_documents;
DROP POLICY IF EXISTS club_documents_insert ON public.club_documents;
DROP POLICY IF EXISTS club_documents_update ON public.club_documents;
DROP POLICY IF EXISTS club_documents_delete ON public.club_documents;
DROP POLICY IF EXISTS club_documents_scoped_all ON public.club_documents;
CREATE POLICY club_documents_scoped_all
  ON public.club_documents FOR ALL TO authenticated
  USING (public.ap_can_manage_club_row(club_id, uploaded_by))
  WITH CHECK (public.ap_can_manage_club_row(club_id, uploaded_by));

-- 2h. Pièces des dossiers d'inscription club : l'ancienne règle laissait tout
-- compte club lire les pièces de tous les clubs.
ALTER TABLE public.club_registration_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS club_manage_own_reg_docs ON public.club_registration_documents;
DROP POLICY IF EXISTS club_reg_docs_select_scoped ON public.club_registration_documents;
DROP POLICY IF EXISTS club_reg_docs_insert_scoped ON public.club_registration_documents;
DROP POLICY IF EXISTS club_reg_docs_update_scoped ON public.club_registration_documents;
DROP POLICY IF EXISTS club_reg_docs_delete_scoped ON public.club_registration_documents;
CREATE POLICY club_reg_docs_select_scoped
  ON public.club_registration_documents FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_can_read_club_dossier(dossier_id)
  );
CREATE POLICY club_reg_docs_insert_scoped
  ON public.club_registration_documents FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR (
      public.is_club_dossier_accessible(dossier_id)
      AND (uploaded_by IS NULL OR uploaded_by = auth.uid())
      AND coalesce(is_validated, false) = false
    )
  );
CREATE POLICY club_reg_docs_update_scoped
  ON public.club_registration_documents FOR UPDATE TO authenticated
  USING (public.is_staff_user() OR public.is_club_dossier_accessible(dossier_id))
  WITH CHECK (public.is_staff_user() OR public.is_club_dossier_accessible(dossier_id));
-- Seul le personnel fédéral valide les pièces. Un club ne peut ni changer
-- l'état de validation, l'obligation, l'auteur ou le dossier d'une pièce, ni
-- modifier une pièce déjà validée (hormis le marqueur de dernière version mis
-- à jour par trg_club_reg_docs_versioning lors du dépôt d'une nouvelle version).
CREATE OR REPLACE FUNCTION public.ap_guard_club_reg_doc_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_staff_user() THEN
    RETURN NEW;
  END IF;

  IF coalesce(OLD.is_validated, false) THEN
    IF (to_jsonb(NEW) - 'is_latest' - 'updated_at')
       IS DISTINCT FROM (to_jsonb(OLD) - 'is_latest' - 'updated_at') THEN
      RAISE EXCEPTION 'Une pièce validée ne peut être modifiée que par le personnel fédéral'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.is_validated IS DISTINCT FROM OLD.is_validated
     OR NEW.is_required IS DISTINCT FROM OLD.is_required
     OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by
     OR NEW.dossier_id IS DISTINCT FROM OLD.dossier_id THEN
    RAISE EXCEPTION 'La validation des pièces est réservée au personnel fédéral'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_guard_club_reg_doc_update() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_club_reg_doc_update ON public.club_registration_documents;
CREATE TRIGGER trg_guard_club_reg_doc_update
  BEFORE UPDATE ON public.club_registration_documents
  FOR EACH ROW EXECUTE FUNCTION public.ap_guard_club_reg_doc_update();

CREATE POLICY club_reg_docs_delete_scoped
  ON public.club_registration_documents FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    OR (
      public.is_club_dossier_accessible(dossier_id)
      AND coalesce(is_validated, false) = false
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Données médicales, validations de paiement et journaux d'audit
-- ─────────────────────────────────────────────────────────────────────────────

-- 3a. Incidents médicaux : personnel fédéral uniquement.
ALTER TABLE public.medical_incidents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_manage_medical_incidents ON public.medical_incidents;
DROP POLICY IF EXISTS medical_incidents_staff_all ON public.medical_incidents;
CREATE POLICY medical_incidents_staff_all
  ON public.medical_incidents FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

-- 3b. Décisions de validation de paiement : personnel fédéral uniquement.
ALTER TABLE public.payment_validation_decisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_manage_payment_validation_decisions ON public.payment_validation_decisions;
DROP POLICY IF EXISTS payment_validation_decisions_staff_all ON public.payment_validation_decisions;
CREATE POLICY payment_validation_decisions_staff_all
  ON public.payment_validation_decisions FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

-- 3c. Journal Mobile Money : personnel fédéral. Un utilisateur peut seulement
-- déclarer son propre paiement, en attente et non validé.
ALTER TABLE public.mobile_money_audit_trail ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_manage_mobile_money_audit ON public.mobile_money_audit_trail;
DROP POLICY IF EXISTS mobile_money_audit_staff_all ON public.mobile_money_audit_trail;
DROP POLICY IF EXISTS mobile_money_audit_submit_own ON public.mobile_money_audit_trail;
CREATE POLICY mobile_money_audit_staff_all
  ON public.mobile_money_audit_trail FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());
CREATE POLICY mobile_money_audit_submit_own
  ON public.mobile_money_audit_trail FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND validation_status = 'pending'
    AND validated_by IS NULL
    AND validated_at IS NULL
  );

-- 3d. Journal d'audit administrateur : lecture par le personnel fédéral ;
-- chaque compte peut seulement enregistrer ses propres actions.
ALTER TABLE public.admin_audit_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS authenticated_read_admin_audit_events ON public.admin_audit_events;
DROP POLICY IF EXISTS authenticated_insert_admin_audit_events ON public.admin_audit_events;
DROP POLICY IF EXISTS admin_audit_events_staff_read ON public.admin_audit_events;
DROP POLICY IF EXISTS admin_audit_events_insert_own ON public.admin_audit_events;
CREATE POLICY admin_audit_events_staff_read
  ON public.admin_audit_events FOR SELECT TO authenticated
  USING (public.is_staff_user());
CREATE POLICY admin_audit_events_insert_own
  ON public.admin_audit_events FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user() OR actor_id = auth.uid());

-- 3e. Journal d'activité : personnel fédéral, ou l'utilisateur pour ses
-- propres lignes.
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_read_all ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_select_staff ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_insert_authenticated ON public.audit_logs;
-- Ancienne règle fondée sur is_federation_staff(), qui ignore les comptes désactivés.
DROP POLICY IF EXISTS audit_logs_staff_insert ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_select_scoped ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_insert_own ON public.audit_logs;
CREATE POLICY audit_logs_select_scoped
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_staff_user() OR user_id = auth.uid());
CREATE POLICY audit_logs_insert_own
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user() OR user_id = auth.uid());

-- 3f. Chronologie d'audit super-admin : lecture par le personnel fédéral.
ALTER TABLE public.audit_timeline_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS authenticated_read_audit_timeline ON public.audit_timeline_events;
DROP POLICY IF EXISTS audit_timeline_staff_read ON public.audit_timeline_events;
CREATE POLICY audit_timeline_staff_read
  ON public.audit_timeline_events FOR SELECT TO authenticated
  USING (public.is_staff_user());
-- La gestion reste réservée au super-administrateur, désormais seulement s'il
-- est aussi un membre actif du personnel fédéral.
DROP POLICY IF EXISTS super_admin_manage_audit_timeline ON public.audit_timeline_events;
CREATE POLICY super_admin_manage_audit_timeline
  ON public.audit_timeline_events FOR ALL TO authenticated
  USING (public.is_super_admin_user() AND public.is_staff_user())
  WITH CHECK (public.is_super_admin_user() AND public.is_staff_user());

-- 3g. Journal des transitions de compétition (ouvert en écriture au public).
ALTER TABLE public.competition_workflow_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff can manage workflow audit log" ON public.competition_workflow_audit_log;
DROP POLICY IF EXISTS workflow_audit_staff_all ON public.competition_workflow_audit_log;
CREATE POLICY workflow_audit_staff_all
  ON public.competition_workflow_audit_log FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

COMMIT;
NOTIFY pgrst, 'reload schema';
