import { createClient } from '@/lib/supabase/client';
import { SOURCE_KEYS, type Row, type SourceKey, type Sources } from '@/lib/federalReporting';

const PAGE_SIZE = 1000;

const QUERIES: Record<SourceKey, () => any> = {
  athletes: () => createClient().from('athletes')
    .select('id, name, license_no, club, club_id, ligue, belt, gender, status, license_status, license_expiry_date'),
  clubs: () => createClient().from('clubs').select('id, name, city, ligue_id, ligue_name, status'),
  ligues: () => createClient().from('ligues').select('id, name, region, status'),
  competitions: () => createClient().from('competitions').select('id, name, comp_type, level, status, date_start'),
  workflows: () => createClient().from('competition_workflow_states').select('id, competition_id, phase'),
  entries: () => createClient().from('athlete_competition_entries')
    .select('id, competition_id, entry_status, admin_approval_status'),
  finalResults: () => createClient().from('competition_final_results')
    .select('id, competition_id, category_name, event_type, athlete_id, athlete_name, athlete_club, final_rank, medal, ranking_points_awarded, publish_status'),
  poomsaeResults: () => createClient().from('poomsae_final_results')
    .select('id, competition_id, category_name, athlete_name, athlete_club, final_rank, medal, ranking_points_awarded'),
  casseResults: () => createClient().from('casse_final_results')
    .select('id, competition_id, category_name, athlete_name, athlete_club, final_rank, medal, ranking_points_awarded'),
  gradePassages: () => createClient().from('grade_passages')
    .select('id, candidate_name, license_no, club, current_belt, target_belt, exam_date, exam_result, created_at'),
  examSessions: () => createClient().from('exam_sessions').select('id, title, exam_date, location, workflow_status'),
  participationFees: () => createClient().from('participation_fees')
    .select('id, label, amount_due, amount_paid, payment_status, due_date, created_at, payment_method, mobile_money_transaction_code, rejection_reason, renewal_type'),
  memberInvoices: () => createClient().from('member_invoices')
    .select('id, invoice_number, label, amount_due, amount_paid, payment_status, due_date, created_at'),
  competitionInvoices: () => createClient().from('competition_invoices')
    .select('id, invoice_number, total_amount, amount_paid, invoice_status, issue_date, due_date, created_at'),
  renewalPayments: () => createClient().from('athlete_renewal_payments')
    .select('id, label, renewal_type, amount_due, amount_paid, payment_status, paid_date, created_at, payment_method, mobile_money_transaction_code'),
  manualPayments: () => createClient().from('manual_payments')
    .select('id, payment_ref, description, amount, currency, status, participation_fee_id, payment_date, created_at'),
  entryPayments: () => createClient().from('competition_entry_payments')
    .select('id, amount, payment_ref, payment_date, created_at, entry:competition_public_entries(payment_status)'),
  adminAudit: () => createClient().from('admin_audit_events')
    .select('id, created_at, actor_name, actor_role, action_type, target, description'),
  timelineAudit: () => createClient().from('audit_timeline_events')
    .select('id, created_at, actor_name, actor_role, event_type, target_name, description'),
};

/** Lit toutes les lignes (l'API plafonne chaque réponse) ; `null` si la lecture échoue. */
async function readAll(key: SourceKey): Promise<Row[] | null> {
  try {
    const rows: Row[] = [];
    for (;;) {
      const { data, error } = await QUERIES[key]().order('id').range(rows.length, rows.length + PAGE_SIZE - 1);
      if (error) {
        console.warn(`Rapport fédéral : lecture « ${key} » impossible (${error.message})`);
        return null;
      }
      if (!data?.length) return rows;
      rows.push(...data);
    }
  } catch {
    return null;
  }
}

export async function loadFederalSources(keys: readonly SourceKey[] = SOURCE_KEYS): Promise<Sources> {
  const loaded = await Promise.all(keys.map(async (key) => [key, await readAll(key)] as const));
  return Object.fromEntries(loaded) as Sources;
}
