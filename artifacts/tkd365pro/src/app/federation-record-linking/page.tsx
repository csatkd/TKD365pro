'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { AlertTriangle, Building2, Clock3, History, Link2, RefreshCw, Shield } from 'lucide-react';

type Club = { id: string; name: string };
type Athlete = { id: string; name: string; license_no: string; club: string | null; club_id: string | null; user_id: string | null };
type PublicRegistration = {
  id: string; full_name: string; email: string; phone: string | null; club_id: string | null;
  club_name_manual: string | null; registration_status: string | null;
  club_link_verified_at: string | null; club_link_verified_by: string | null; created_at: string;
};
type EventRegistration = {
  id: string; event_id: string; registrant_type: string; user_id: string | null; athlete_id: string | null; full_name: string; club_id: string | null;
  email: string; phone: string | null; club_name: string | null; license_number: string | null;
  num_athletes: number | null; athlete_names: string[] | null; registration_status: string;
  club_link_verified_at: string | null; club_link_verified_by: string | null; created_at: string;
};
type CompetitionEntry = {
  id: string; athlete_id: string; competition_name: string; discipline: string | null;
  category_name: string | null; created_at: string | null;
};
type ParticipationFee = {
  id: string; event_id: string | null; athlete_id: string | null; club_id: string | null;
  label: string; fee_type: string; amount_due: number; amount_paid: number; payment_status: string; created_at: string;
};
type LinkAuditEntry = {
  id: string; target_type: string; target_id: string;
  previous_athlete_id: string | null; previous_athlete_name: string | null;
  new_athlete_id: string | null; new_athlete_name: string | null;
  previous_club_id: string | null; previous_club_name: string | null;
  new_club_id: string | null; new_club_name: string | null;
  actor_name: string; actor_role: string; changed_at: string;
};
type OrphanBudget = {
  id: string; label: string; category: string; year: number; month: number;
  allocated_amount: number; created_at: string;
};
type OrphanTransaction = {
  id: string; label: string; type: string; amount: number;
  transaction_date: string; created_at: string;
};
type OrphanDocument = { id: string; title: string; category: string; created_at: string };
type OrphanSubscriptionPlan = {
  id: string; name: string; amount: number; billing_cycle: string; created_at: string;
};

const isDemoEntry = (id: string) => id.startsWith('5eed0000-');
const normalizeClubName = (name: string) => name.trim().toLocaleLowerCase('fr-FR');
const shortDate = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const dateTime = (value: string) =>
  new Date(value).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const auditTargetLabel: Record<string, string> = {
  public_registration: 'Demande d’inscription',
  event_registration: 'Inscription événement',
  competition_entry: 'Inscription compétition',
  participation_fee: 'Frais',
  athlete: 'Profil athlète',
};

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">{count} à vérifier</span>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function EmptySection({ children }: { children: string }) {
  return <div className="rounded-xl border border-dashed border-gray-300 bg-white px-5 py-8 text-center text-sm text-gray-500">{children}</div>;
}

function OrphanClubPicker({
  recordKey,
  clubs,
  selectedClubs,
  setSelectedClubs,
  saving,
  onLink,
}: {
  recordKey: string;
  clubs: Club[];
  selectedClubs: Record<string, string>;
  setSelectedClubs: (update: React.SetStateAction<Record<string, string>>) => void;
  saving: string | null;
  onLink: () => void;
}) {
  const counts = new Map<string, number>();
  for (const club of clubs) {
    const name = normalizeClubName(club.name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const isSaving = saving === recordKey;
  return (
    <div className="flex w-full flex-col gap-2 md:max-w-sm">
      <label className="text-xs font-medium text-gray-600" htmlFor={`${recordKey}-club`}>Club de rattachement</label>
      <select
        id={`${recordKey}-club`}
        value={selectedClubs[recordKey] ?? ''}
        onChange={(event) => setSelectedClubs((current) => ({ ...current, [recordKey]: event.target.value }))}
        className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
      >
        <option value="">Choisir un club officiel</option>
        {clubs.map((club) => (
          <option key={club.id} value={club.id}>
            {counts.get(normalizeClubName(club.name))! > 1 ? `${club.name} · ${club.id.slice(0, 8)}` : club.name}
          </option>
        ))}
      </select>
      <button onClick={onLink} disabled={saving !== null} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
        <Link2 size={15} />{isSaving ? 'Enregistrement…' : 'Rattacher au club'}
      </button>
    </div>
  );
}

export default function FederationRecordLinkingPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [clubs, setClubs] = useState<Club[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [publicRegistrations, setPublicRegistrations] = useState<PublicRegistration[]>([]);
  const [eventRegistrations, setEventRegistrations] = useState<EventRegistration[]>([]);
  const [competitionEntries, setCompetitionEntries] = useState<CompetitionEntry[]>([]);
  const [fees, setFees] = useState<ParticipationFee[]>([]);
  const [linkAudit, setLinkAudit] = useState<LinkAuditEntry[]>([]);
  const [orphanBudgets, setOrphanBudgets] = useState<OrphanBudget[]>([]);
  const [orphanTransactions, setOrphanTransactions] = useState<OrphanTransaction[]>([]);
  const [orphanDocuments, setOrphanDocuments] = useState<OrphanDocument[]>([]);
  const [orphanPlans, setOrphanPlans] = useState<OrphanSubscriptionPlan[]>([]);
  const [selectedClubs, setSelectedClubs] = useState<Record<string, string>>({});
  const [selectedAthletes, setSelectedAthletes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [partialLoadWarning, setPartialLoadWarning] = useState<string | null>(null);
  const [limited, setLimited] = useState(false);

  const clubById = useMemo(() => new Map(clubs.map((club) => [club.id, club])), [clubs]);
  const duplicateClubNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const club of clubs) {
      const name = normalizeClubName(club.name);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return new Set([...counts].filter(([, count]) => count > 1).map(([name]) => name));
  }, [clubs]);
  const clubOptionLabel = (club: Club) =>
    duplicateClubNames.has(normalizeClubName(club.name)) ? `${club.name} · ${club.id.slice(0, 8)}` : club.name;
  const athleteById = useMemo(() => new Map(athletes.map((athlete) => [athlete.id, athlete])), [athletes]);
  const fetchRecords = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setPartialLoadWarning(null);
    try {
      const [
        clubResult, athleteResult, publicResult, eventResult, feeResult, auditResult,
        budgetResult, transactionResult, documentResult, planResult,
      ] = await Promise.all([
        supabase.from('clubs').select('id, name').order('name').limit(1000),
        supabase.from('athletes').select('id, name, license_no, club, club_id, user_id').order('name').limit(1000),
        supabase.from('public_registrations')
          .select('id, full_name, email, phone, club_id, club_name_manual, registration_status, club_link_verified_at, club_link_verified_by, created_at')
          .or('club_link_verified_at.is.null,club_link_verified_by.is.null').order('created_at', { ascending: false }).limit(1000),
        supabase.from('event_registrations')
          .select('id, event_id, registrant_type, user_id, athlete_id, full_name, email, phone, club_name, club_id, license_number, num_athletes, athlete_names, registration_status, club_link_verified_at, club_link_verified_by, created_at')
          .order('created_at', { ascending: false }).limit(1000),
        supabase.from('participation_fees')
          .select('id, event_id, athlete_id, club_id, label, fee_type, amount_due, amount_paid, payment_status, created_at')
          .or('athlete_id.is.null,club_id.is.null').order('created_at', { ascending: false }).limit(1000),
        supabase.from('federation_record_link_audit')
          .select('id, target_type, target_id, previous_athlete_id, previous_athlete_name, new_athlete_id, new_athlete_name, previous_club_id, previous_club_name, new_club_id, new_club_name, actor_name, actor_role, changed_at')
          .order('changed_at', { ascending: false }).limit(100),
        supabase.from('club_budgets')
          .select('id, label, category, year, month, allocated_amount, created_at')
          .is('club_id', null).order('created_at', { ascending: false }).limit(1000),
        supabase.from('club_transactions')
          .select('id, label, type, amount, transaction_date, created_at')
          .is('club_id', null).order('created_at', { ascending: false }).limit(1000),
        supabase.from('club_documents')
          .select('id, title, category, created_at')
          .is('club_id', null).order('created_at', { ascending: false }).limit(1000),
        supabase.from('club_subscription_plans')
          .select('id, name, amount, billing_cycle, created_at')
          .is('club_id', null).order('created_at', { ascending: false }).limit(1000),
      ]);
      for (const result of [
        clubResult, athleteResult, publicResult, feeResult,
        budgetResult, transactionResult, documentResult, planResult,
      ]) {
        if (result.error) throw result.error;
      }
      if (eventResult.error || auditResult.error) {
        setPartialLoadWarning('Les finances et documents restent disponibles, mais certaines listes d’inscriptions ou leur historique ne peuvent pas être chargés pour le moment.');
      }

      const nextClubs = (clubResult.data ?? []) as Club[];
      const nextAthletes = (athleteResult.data ?? []) as Athlete[];
      const orphanAthleteIds = nextAthletes.filter((athlete) => !athlete.club_id).map((athlete) => athlete.id);
      let entries: CompetitionEntry[] = [];
      if (orphanAthleteIds.length > 0) {
        const entryResult = await supabase.from('athlete_competition_entries')
          .select('id, athlete_id, competition_name, discipline, category_name, created_at')
          .in('athlete_id', orphanAthleteIds).order('created_at', { ascending: false }).limit(1000);
        if (entryResult.error) throw entryResult.error;
        entries = (entryResult.data ?? []) as CompetitionEntry[];
      }

      setClubs(nextClubs);
      setAthletes(nextAthletes);
      setPublicRegistrations((publicResult.data ?? []) as PublicRegistration[]);
      setEventRegistrations(((eventResult.data ?? []) as EventRegistration[])
        .filter((row) => !row.club_link_verified_at || !row.club_link_verified_by || !row.club_id));
      setFees((feeResult.data ?? []) as ParticipationFee[]);
      setLinkAudit((auditResult.data ?? []) as LinkAuditEntry[]);
      setOrphanBudgets((budgetResult.data ?? []) as OrphanBudget[]);
      setOrphanTransactions((transactionResult.data ?? []) as OrphanTransaction[]);
      setOrphanDocuments((documentResult.data ?? []) as OrphanDocument[]);
      setOrphanPlans((planResult.data ?? []) as OrphanSubscriptionPlan[]);
      setCompetitionEntries(entries);
      setLimited(
        [clubResult, athleteResult, publicResult, eventResult, feeResult, budgetResult, transactionResult, documentResult, planResult]
          .some((result) => (result.data?.length ?? 0) === 1000) || entries.length === 1000,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Impossible de charger les dossiers à vérifier.';
      setLoadError(message);
      addToast({ type: 'error', message: 'Le chargement des dossiers à vérifier a échoué.' });
    } finally {
      setLoading(false);
    }
  }, [supabase, addToast]);

  useEffect(() => {
    if (isAuthorized) void fetchRecords();
  }, [isAuthorized, fetchRecords]);

  const savePublicRegistration = async (row: PublicRegistration) => {
    const clubId = selectedClubs[`public:${row.id}`];
    if (!clubId || !clubById.has(clubId)) return addToast({ type: 'error', message: 'Sélectionnez un club officiel.' });
    setSaving(`public:${row.id}`);
    try {
      const { data, error } = await supabase.from('public_registrations')
        .update({
          club_id: clubId,
        })
        .eq('id', row.id)
        .or('club_link_verified_at.is.null,club_link_verified_by.is.null,club_id.is.null')
        .select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Ce dossier a changé depuis son chargement. Actualisez la liste.');
      addToast({ type: 'success', message: 'Club officiel rattaché à la demande.' });
      await fetchRecords();
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'Le rattachement a échoué.' });
    } finally {
      setSaving(null);
    }
  };

  const saveEventRegistration = async (row: EventRegistration) => {
    const clubId = selectedClubs[`event:${row.id}`];
    const club = clubById.get(clubId ?? '');
    const athleteId = selectedAthletes[`event:${row.id}`];
    const athlete = athleteById.get(athleteId ?? '');
    if (!club) return addToast({ type: 'error', message: 'Sélectionnez le club confirmé dans la liste officielle.' });
    if (athlete && athlete.club_id !== club.id) {
      return addToast({ type: 'error', message: 'L’athlète sélectionné ne dépend pas du club choisi.' });
    }
    if (row.user_id && athlete?.user_id !== row.user_id) {
      return addToast({ type: 'error', message: 'Le compte déjà relié ne correspond pas à l’athlète sélectionné.' });
    }
    setSaving(`event:${row.id}`);
    try {
      const patch: {
        club_id: string; club_name: string; athlete_id: string | null; user_id?: string | null;
      } = {
        club_id: club.id,
        club_name: club.name,
        athlete_id: athlete?.id ?? row.athlete_id,
      };
      if (athlete) patch.user_id = athlete.user_id;
      const { data, error } = await supabase.from('event_registrations')
        .update(patch).eq('id', row.id)
        .or('club_link_verified_at.is.null,club_link_verified_by.is.null,club_id.is.null')
        .select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Ce dossier a changé depuis son chargement. Actualisez la liste.');
      addToast({ type: 'success', message: 'Inscription rattachée au club sélectionné.' });
      await fetchRecords();
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'Le rattachement a échoué.' });
    } finally {
      setSaving(null);
    }
  };

  const saveCompetitionEntry = async (row: CompetitionEntry) => {
    if (isDemoEntry(row.id)) return;
    const athlete = athleteById.get(row.athlete_id);
    const clubId = selectedClubs[`entry:${row.id}`];
    if (!athlete || athlete.club_id) return addToast({ type: 'error', message: 'L’athlète n’est plus disponible pour ce rattachement.' });
    if (!clubId || !clubById.has(clubId)) return addToast({ type: 'error', message: 'Sélectionnez le club confirmé dans la liste officielle.' });
    setSaving(`entry:${row.id}`);
    try {
      const { data, error } = await supabase.from('athletes')
        .update({ club_id: clubId }).eq('id', athlete.id).is('club_id', null).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Le profil athlète a changé depuis son chargement. Actualisez la liste.');
      addToast({ type: 'success', message: 'Club rattaché au profil de l’athlète; ses inscriptions reliées deviennent visibles à ce club.' });
      await fetchRecords();
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'Le rattachement a échoué.' });
    } finally {
      setSaving(null);
    }
  };

  const saveFee = async (row: ParticipationFee) => {
    const athleteId = selectedAthletes[`fee:${row.id}`];
    const athlete = athleteById.get(athleteId ?? '');
    if (!athlete || !athlete.club_id) return addToast({ type: 'error', message: 'Choisissez un athlète déjà relié à un club officiel.' });
    if (row.athlete_id && row.athlete_id !== athlete.id) {
      return addToast({ type: 'error', message: 'Un autre athlète est déjà associé à ces frais; vérification manuelle requise.' });
    }
    if (row.club_id && row.club_id !== athlete.club_id) {
      return addToast({ type: 'error', message: 'Le club déjà associé diffère du club de cet athlète; aucune modification effectuée.' });
    }
    setSaving(`fee:${row.id}`);
    try {
      const { data, error } = await supabase.from('participation_fees')
        .update({ athlete_id: row.athlete_id ?? athlete.id, club_id: row.club_id ?? athlete.club_id })
        .eq('id', row.id).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Ces frais ont changé depuis leur chargement. Actualisez la liste.');
      addToast({ type: 'success', message: 'Frais rattachés à l’athlète et à son club.' });
      await fetchRecords();
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'Le rattachement a échoué.' });
    } finally {
      setSaving(null);
    }
  };

  const saveOrphanClubRecord = async (
    table: 'club_budgets' | 'club_transactions' | 'club_documents' | 'club_subscription_plans',
    id: string,
  ) => {
    const key = `orphan:${table}:${id}`;
    const clubId = selectedClubs[key];
    if (!clubId || !clubById.has(clubId)) {
      return addToast({ type: 'error', message: 'Sélectionnez un club officiel.' });
    }
    setSaving(key);
    try {
      let result;
      if (table === 'club_budgets') {
        result = await supabase.from('club_budgets').update({ club_id: clubId }).eq('id', id).is('club_id', null).select('id').maybeSingle();
      } else if (table === 'club_transactions') {
        result = await supabase.from('club_transactions').update({ club_id: clubId }).eq('id', id).is('club_id', null).select('id').maybeSingle();
      } else if (table === 'club_documents') {
        result = await supabase.from('club_documents').update({ club_id: clubId }).eq('id', id).is('club_id', null).select('id').maybeSingle();
      } else {
        result = await supabase.from('club_subscription_plans').update({ club_id: clubId }).eq('id', id).is('club_id', null).select('id').maybeSingle();
      }
      if (result.error) throw result.error;
      if (!result.data) throw new Error('Cette ligne a changé depuis son chargement. Actualisez la liste.');
      addToast({ type: 'success', message: 'Ligne rattachée au club sélectionné.' });
      await fetchRecords();
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'Le rattachement a échoué.' });
    } finally {
      setSaving(null);
    }
  };

  if (guardLoading) {
    return <div className="min-h-screen bg-gray-50"><TopBar /><div className="p-12 text-center text-gray-500">Vérification de l’accès fédéral…</div></div>;
  }

  if (!isAuthorized) {
    return <div className="min-h-screen bg-gray-50"><TopBar /><div className="p-12 text-center text-gray-600">Cette revue est réservée au personnel fédéral.</div></div>;
  }

  const availableAthletesForClub = (clubId: string) =>
    athletes.filter((athlete) => athlete.club_id === clubId);

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white"><Shield size={21} /></div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Rattachement des dossiers fédéraux</h1>
              <p className="mt-1 max-w-3xl text-sm text-gray-600">
                Rattachez les inscriptions, frais, anciennes finances et documents au club officiel choisi. Aucune donnée n’est supprimée et aucune association n’est déduite d’un nom libre.
              </p>
            </div>
          </div>
          <button onClick={() => void fetchRecords()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
        </header>

        <div className="mb-7 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['Demandes', publicRegistrations.length],
            ['Inscriptions événement', eventRegistrations.length],
            ['Inscriptions compétition', competitionEntries.length],
            ['Frais', fees.length],
          ].map(([label, count]) => (
            <div key={label} className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="text-2xl font-bold text-gray-900">{count}</div><div className="text-xs text-gray-500">{label}</div>
            </div>
          ))}
        </div>

        {loadError && <div role="alert" className="mb-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertTriangle size={17} className="mt-0.5 shrink-0" />{loadError}</div>}
        {partialLoadWarning && <div role="status" className="mb-6 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle size={17} className="mt-0.5 shrink-0" />{partialLoadWarning}</div>}
        {limited && <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Au moins une liste atteint la limite de 1 000 lignes. Affichage incomplet : demandez une extraction fédérale avant de conclure l’audit.</div>}
        {loading && <div className="mb-6 rounded-xl bg-white p-6 text-center text-sm text-gray-500">Chargement des dossiers à vérifier…</div>}

        {!loading && !loadError && (
          <section aria-labelledby="link-history-title" className="mb-8 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><History size={18} /></div>
              <div>
                <h2 id="link-history-title" className="text-lg font-semibold text-gray-900">Historique des rattachements</h2>
                <p className="mt-1 text-sm text-gray-600">Les 100 dernières associations ou corrections, conservées avec leur auteur et leur date.</p>
              </div>
            </div>
            {linkAudit.length === 0 ? (
              <EmptySection>Aucun rattachement fédéral n’a encore été enregistré dans l’historique.</EmptySection>
            ) : (
              <ol className="space-y-3">
                {linkAudit.map((entry) => (
                  <li key={entry.id} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                    <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-start">
                      <div className="font-medium text-gray-900">{auditTargetLabel[entry.target_type] ?? entry.target_type} · {entry.target_id.slice(0, 8)}</div>
                      <div className="text-xs text-gray-500">{dateTime(entry.changed_at)}</div>
                    </div>
                    <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                      <div><span className="text-gray-500">Athlète : </span>{entry.previous_athlete_name ?? 'aucun'} <span className="text-gray-400">→</span> {entry.new_athlete_name ?? 'aucun'}</div>
                      <div><span className="text-gray-500">Club : </span>{entry.previous_club_name ?? 'aucun'} <span className="text-gray-400">→</span> {entry.new_club_name ?? 'aucun'}</div>
                    </div>
                    <div className="mt-2 text-xs text-gray-500">Par {entry.actor_name} · {entry.actor_role}</div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        {!loading && !loadError && (
          <>
            {duplicateClubNames.size > 0 && (
              <div role="status" className="mb-6 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertTriangle size={17} className="mt-0.5 shrink-0" />
                <span>Certains clubs partagent un nom officiel. Leur identifiant apparaît dans la liste pour permettre de choisir le bon club.</span>
              </div>
            )}
            <Section
              title="Finances et documents sans club"
              count={orphanBudgets.length + orphanTransactions.length + orphanDocuments.length + orphanPlans.length}
            >
              {orphanBudgets.length + orphanTransactions.length + orphanDocuments.length + orphanPlans.length === 0 ? (
                <EmptySection>Aucune ligne financière ou document à rattacher.</EmptySection>
              ) : (
                <>
                  {orphanBudgets.map((row) => (
                    <article key={`budget:${row.id}`} className="rounded-xl border border-amber-200 bg-white p-4 sm:p-5">
                      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                        <div>
                          <div className="font-semibold text-gray-900">Budget · {row.label}</div>
                          <div className="mt-1 text-sm text-gray-600">{row.category} · {row.month}/{row.year} · {Number(row.allocated_amount).toLocaleString('fr-CI')} FCFA</div>
                        </div>
                        <OrphanClubPicker recordKey={`orphan:club_budgets:${row.id}`} clubs={clubs} selectedClubs={selectedClubs} setSelectedClubs={setSelectedClubs} saving={saving} onLink={() => void saveOrphanClubRecord('club_budgets', row.id)} />
                      </div>
                    </article>
                  ))}
                  {orphanTransactions.map((row) => (
                    <article key={`transaction:${row.id}`} className="rounded-xl border border-amber-200 bg-white p-4 sm:p-5">
                      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                        <div>
                          <div className="font-semibold text-gray-900">Transaction · {row.label}</div>
                          <div className="mt-1 text-sm text-gray-600">{row.type} · {shortDate(row.transaction_date)} · {Number(row.amount).toLocaleString('fr-CI')} FCFA</div>
                        </div>
                        <OrphanClubPicker recordKey={`orphan:club_transactions:${row.id}`} clubs={clubs} selectedClubs={selectedClubs} setSelectedClubs={setSelectedClubs} saving={saving} onLink={() => void saveOrphanClubRecord('club_transactions', row.id)} />
                      </div>
                    </article>
                  ))}
                  {orphanDocuments.map((row) => (
                    <article key={`document:${row.id}`} className="rounded-xl border border-amber-200 bg-white p-4 sm:p-5">
                      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                        <div>
                          <div className="font-semibold text-gray-900">Document · {row.title}</div>
                          <div className="mt-1 text-sm text-gray-600">{row.category} · {shortDate(row.created_at)}</div>
                        </div>
                        <OrphanClubPicker recordKey={`orphan:club_documents:${row.id}`} clubs={clubs} selectedClubs={selectedClubs} setSelectedClubs={setSelectedClubs} saving={saving} onLink={() => void saveOrphanClubRecord('club_documents', row.id)} />
                      </div>
                    </article>
                  ))}
                  {orphanPlans.map((row) => (
                    <article key={`plan:${row.id}`} className="rounded-xl border border-amber-200 bg-white p-4 sm:p-5">
                      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                        <div>
                          <div className="font-semibold text-gray-900">Plan d’abonnement · {row.name}</div>
                          <div className="mt-1 text-sm text-gray-600">{row.billing_cycle} · {Number(row.amount).toLocaleString('fr-CI')} FCFA · {shortDate(row.created_at)}</div>
                        </div>
                        <OrphanClubPicker recordKey={`orphan:club_subscription_plans:${row.id}`} clubs={clubs} selectedClubs={selectedClubs} setSelectedClubs={setSelectedClubs} saving={saving} onLink={() => void saveOrphanClubRecord('club_subscription_plans', row.id)} />
                      </div>
                    </article>
                  ))}
                </>
              )}
            </Section>
            <Section title="Demandes d’inscription sans club vérifié" count={publicRegistrations.length}>
              {publicRegistrations.length === 0 ? <EmptySection>Aucune demande à rattacher.</EmptySection> : publicRegistrations.map((row) => (
                <article key={row.id} className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
                  <div className="flex flex-col justify-between gap-4 md:flex-row">
                    <div className="min-w-0">
                      <div className="font-semibold text-gray-900">{row.full_name}</div>
                      <div className="mt-1 text-sm text-gray-600">{row.email}{row.phone ? ` · ${row.phone}` : ''}</div>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-gray-500">
                        <span>Club déclaré : {row.club_name_manual || clubById.get(row.club_id ?? '')?.name || 'aucun'}</span><span>·</span>
                        <span>Statut : {row.registration_status || 'non défini'}</span><span>·</span><span>{shortDate(row.created_at)}</span>
                      </div>
                    </div>
                    <div className="flex w-full flex-col gap-2 md:max-w-sm">
                      <label className="text-xs font-medium text-gray-600" htmlFor={`public-club-${row.id}`}>Club confirmé</label>
                      <select id={`public-club-${row.id}`} value={selectedClubs[`public:${row.id}`] ?? ''} onChange={(event) => setSelectedClubs((current) => ({ ...current, [`public:${row.id}`]: event.target.value }))} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                        <option value="">Choisir un club officiel</option>{clubs.map((club) => <option key={club.id} value={club.id}>{clubOptionLabel(club)}</option>)}
                      </select>
                      <button onClick={() => void savePublicRegistration(row)} disabled={saving === `public:${row.id}`} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                        <Link2 size={15} />{saving === `public:${row.id}` ? 'Enregistrement…' : 'Rattacher le club'}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </Section>

            <Section title="Inscriptions événement sans liaison officielle complète" count={eventRegistrations.length}>
              {eventRegistrations.length === 0 ? <EmptySection>Aucune inscription événement à vérifier.</EmptySection> : eventRegistrations.map((row) => {
                const selectedClubId = selectedClubs[`event:${row.id}`] ?? '';
                const candidates = selectedClubId ? availableAthletesForClub(selectedClubId) : athletes.filter((athlete) => athlete.club_id);
                return (
                  <article key={row.id} className="rounded-xl border border-amber-200 bg-white p-4 sm:p-5">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-gray-900">{row.full_name}</div>
                        <div className="mt-1 text-sm text-gray-600">{row.email}{row.phone ? ` · ${row.phone}` : ''}</div>
                      </div>
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">Club saisi : {row.club_name || 'aucun'}</span>
                    </div>
                    <div className="mb-4 grid gap-2 text-xs text-gray-500 sm:grid-cols-3">
                      <span>Type : {row.registrant_type}</span><span>Licence : {row.license_number || '—'}</span>
                      <span>{row.num_athletes ? `${row.num_athletes} athlète(s)` : shortDate(row.created_at)}</span>
                      {row.athlete_names?.length ? <span className="sm:col-span-3">Noms déclarés : {row.athlete_names.join(', ')}</span> : null}
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="text-xs font-medium text-gray-600">Club officiel
                        <select value={selectedClubId} onChange={(event) => { setSelectedClubs((current) => ({ ...current, [`event:${row.id}`]: event.target.value })); setSelectedAthletes((current) => ({ ...current, [`event:${row.id}`]: '' })); }} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                          <option value="">Choisir un club confirmé</option>{clubs.map((club) => <option key={club.id} value={club.id}>{clubOptionLabel(club)}</option>)}
                        </select>
                      </label>
                      <label className="text-xs font-medium text-gray-600">Athlète individuel confirmé (facultatif pour un dossier collectif)
                        <select value={selectedAthletes[`event:${row.id}`] ?? row.athlete_id ?? ''} onChange={(event) => setSelectedAthletes((current) => ({ ...current, [`event:${row.id}`]: event.target.value }))} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                          <option value="">Aucun athlète individuel</option>{candidates.map((athlete) => <option key={athlete.id} value={athlete.id}>{athlete.name} · {athlete.license_no}</option>)}
                        </select>
                      </label>
                    </div>
                    <button onClick={() => void saveEventRegistration(row)} disabled={saving === `event:${row.id}`} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                      <Link2 size={15} />{saving === `event:${row.id}` ? 'Enregistrement…' : 'Rattacher le dossier'}
                    </button>
                  </article>
                );
              })}
            </Section>

            <Section title="Inscriptions de compétition d’athlètes sans club" count={competitionEntries.length}>
              {competitionEntries.length === 0 ? <EmptySection>Aucune inscription liée à un profil sans club.</EmptySection> : competitionEntries.map((row) => {
                const athlete = athleteById.get(row.athlete_id);
                const demo = isDemoEntry(row.id);
                return (
                  <article key={row.id} className={`rounded-xl border p-4 sm:p-5 ${demo ? 'border-gray-200 bg-gray-50' : 'border-amber-200 bg-white'}`}>
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                      <div>
                        <div className="font-semibold text-gray-900">{athlete?.name ?? 'Athlète non disponible'} <span className="ml-1 text-xs font-normal text-gray-500">{athlete?.license_no}</span></div>
                        <div className="mt-1 text-sm text-gray-600">{row.competition_name} · {row.discipline || 'discipline non précisée'} · {row.category_name || 'catégorie non précisée'}</div>
                        <div className="mt-1 text-xs text-gray-500">Club libre du profil : {athlete?.club || 'aucun'}</div>
                      </div>
                      {demo ? (
                        <div className="flex max-w-sm items-start gap-2 rounded-lg border border-gray-200 bg-white p-3 text-xs text-gray-600"><AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" />Donnée de démonstration reconnue. Elle reste inchangée et ne peut pas être rattachée ici.</div>
                      ) : (
                        <div className="flex w-full flex-col gap-2 md:max-w-sm">
                          <label className="text-xs font-medium text-gray-600" htmlFor={`entry-club-${row.id}`}>Club confirmé</label>
                          <select id={`entry-club-${row.id}`} value={selectedClubs[`entry:${row.id}`] ?? ''} onChange={(event) => setSelectedClubs((current) => ({ ...current, [`entry:${row.id}`]: event.target.value }))} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                            <option value="">Choisir un club officiel</option>{clubs.map((club) => <option key={club.id} value={club.id}>{clubOptionLabel(club)}</option>)}
                          </select>
                          <button onClick={() => void saveCompetitionEntry(row)} disabled={saving === `entry:${row.id}`} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                            <Link2 size={15} />{saving === `entry:${row.id}` ? 'Enregistrement…' : 'Rattacher le profil et ses inscriptions'}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </Section>

            <Section title="Frais sans lien complet avec un athlète et un club" count={fees.length}>
              {fees.length === 0 ? <EmptySection>Aucun frais à rattacher.</EmptySection> : fees.map((row) => {
                const selectedAthlete = athleteById.get(selectedAthletes[`fee:${row.id}`] ?? '');
                return (
                  <article key={row.id} className="rounded-xl border border-amber-200 bg-white p-4 sm:p-5">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-gray-900">{row.label}</div>
                        <div className="mt-1 text-sm text-gray-600">{row.fee_type} · dû {Number(row.amount_due).toLocaleString('fr-FR')} FCFA · payé {Number(row.amount_paid).toLocaleString('fr-FR')} FCFA</div>
                      </div>
                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">{row.payment_status}</span>
                    </div>
                    <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
                      <label className="text-xs font-medium text-gray-600">Athlète confirmé et déjà rattaché à un club
                        <select value={selectedAthletes[`fee:${row.id}`] ?? ''} onChange={(event) => setSelectedAthletes((current) => ({ ...current, [`fee:${row.id}`]: event.target.value }))} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                          <option value="">Choisir un athlète confirmé</option>{athletes.filter((athlete) => athlete.club_id).map((athlete) => <option key={athlete.id} value={athlete.id}>{athlete.name} · {athlete.license_no} · {clubById.get(athlete.club_id!)?.name ?? 'club inconnu'}</option>)}
                        </select>
                      </label>
                      <button onClick={() => void saveFee(row)} disabled={saving === `fee:${row.id}`} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                        <Link2 size={15} />{saving === `fee:${row.id}` ? 'Enregistrement…' : 'Rattacher les frais'}
                      </button>
                    </div>
                    {selectedAthlete && <div className="mt-2 flex items-center gap-1 text-xs text-gray-500"><Building2 size={13} />Club de l’athlète : {clubById.get(selectedAthlete.club_id!)?.name ?? '—'}</div>}
                  </article>
                );
              })}
            </Section>
          </>
        )}

        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
          <div className="flex items-start gap-2"><Clock3 size={17} className="mt-0.5 shrink-0" /><p>Les lignes non confirmées restent sans modification et ne sont pas visibles aux clubs. Les cinq comptes fictifs de club ne sont pas concernés par cet outil.</p></div>
        </div>
      </main>
    </div>
  );
}
