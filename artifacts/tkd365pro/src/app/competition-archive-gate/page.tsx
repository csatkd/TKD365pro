'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Archive, CheckCircle2, XCircle, AlertTriangle, Loader2, Shield, Trophy, Users, BarChart2, Medal, ChevronDown, ChevronUp, Swords, Star, Layers, Building2, Hash, Calendar, MapPin, ClipboardCheck, Lock, Stamp, CheckCheck, AlertCircle, BookOpen } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import {
  partitionArchiveCompetitions,
  retryArchivedCompetitionLegacySync,
} from '@/lib/competitionArchiveRecovery';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  date_end?: string | null;
  city?: string | null;
  venue?: string | null;
  status: string;
  comp_type?: string | null;
  level?: string | null;
  is_archived?: boolean | null;
  archived_at?: string | null;
  workflowPhase?: 'published' | 'archived';
}

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score?: number | null;
}

interface ClubStanding {
  rank: number;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
}

interface ParticipantEntry {
  athlete_name: string;
  club_name: string;
  category: string;
  event_type: string;
  final_rank?: number | null;
  medal?: string | null;
}

interface CategorySummary {
  category_name: string;
  event_type: string;
  participant_count: number;
  has_winner: boolean;
  winner_name?: string;
  winner_club?: string;
}

interface ArchiveSnapshot {
  id: string;
  competition_id: string;
  archived_at: string;
  director_notes?: string;
  total_participants: number;
  total_categories: number;
  total_matches: number;
  total_medals_awarded: number;
  total_clubs: number;
}

interface ValidationCheck {
  key: string;
  label: string;
  passed: boolean;
  detail?: string;
  blocking: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const medalColors: Record<string, string> = {
  gold: 'bg-yellow-100 text-yellow-700 border-yellow-300',
  silver: 'bg-slate-100 text-slate-600 border-slate-300',
  bronze: 'bg-orange-100 text-orange-700 border-orange-300',
};

const medalLabels: Record<string, string> = {
  gold: '🥇 Or',
  silver: '🥈 Argent',
  bronze: '🥉 Bronze',
};

const disciplineIcon: Record<string, React.ElementType> = {
  Kyorugi: Swords,
  Poomsae: Star,
  Cassé: Layers,
  Casse: Layers,
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CompetitionArchiveGatePage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  // Competition selection
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [pendingArchiveSync, setPendingArchiveSync] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [competition, setCompetition] = useState<Competition | null>(null);
  const [loadingComps, setLoadingComps] = useState(true);
  const [syncingArchiveId, setSyncingArchiveId] = useState<string | null>(null);
  const [archiveSyncErrors, setArchiveSyncErrors] = useState<Record<string, string>>({});

  // Data
  const [finalResults, setFinalResults] = useState<FinalResult[]>([]);
  const [clubStandings, setClubStandings] = useState<ClubStanding[]>([]);
  const [participants, setParticipants] = useState<ParticipantEntry[]>([]);
  const [categorySummaries, setCategorySummaries] = useState<CategorySummary[]>([]);
  const [existingSnapshot, setExistingSnapshot] = useState<ArchiveSnapshot | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  // UI state
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'overview' | 'results' | 'clubs' | 'roster'>('overview');
  const [directorNotes, setDirectorNotes] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [archived, setArchived] = useState(false);
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [federalRankingSnapshotted, setFederalRankingSnapshotted] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  // Validation
  const [validationChecks, setValidationChecks] = useState<ValidationCheck[]>([]);

  // ── Load published competitions eligible for archiving ──────────────────────
  const loadCompetitions = useCallback(async () => {
    setLoadingComps(true);
    try {
      const { data: publishedStates, error: workflowError } = await supabase
        .from('competition_workflow_states')
        .select('competition_id, phase')
        .in('phase', ['published', 'archived']);

      if (workflowError) {
        setCompetitions([]);
        setPendingArchiveSync([]);
        addToast(`Erreur lors du chargement des phases : ${workflowError.message}`, 'error');
        return;
      }

      const workflowStates = (publishedStates ?? []) as {
        competition_id: string;
        phase: string;
      }[];
      const eligibleIds = workflowStates.map(
        (s: { competition_id: string }) => s.competition_id
      );
      if (eligibleIds.length === 0) {
        setCompetitions([]);
        setPendingArchiveSync([]);
        return;
      }

      const { data, error: compError } = await supabase
        .from('competitions')
        .select('id, name, date_start, date_end, city, venue, status, comp_type, level, is_archived, archived_at')
        .in('id', eligibleIds)
        .or('is_archived.is.null,is_archived.eq.false')
        .order('date_start', { ascending: false });

      if (compError) {
        setCompetitions([]);
        setPendingArchiveSync([]);
        addToast(`Erreur lors du chargement des compétitions : ${compError.message}`, 'error');
        return;
      }

      const partitioned = partitionArchiveCompetitions(
        workflowStates,
        (data ?? []) as Competition[],
      );
      setCompetitions(partitioned.published);
      setPendingArchiveSync(partitioned.pendingSync);
      setArchiveSyncErrors({});
    } catch {
      addToast('Erreur lors du chargement des compétitions', 'error');
    } finally {
      setLoadingComps(false);
    }
  }, [supabase, addToast]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);

  const retryArchiveSync = async (candidate: Competition) => {
    setSyncingArchiveId(candidate.id);
    setArchiveSyncErrors((current) => {
      const next = { ...current };
      delete next[candidate.id];
      return next;
    });

    try {
      const result = await retryArchivedCompetitionLegacySync(supabase, candidate.id);
      if (!result.success) {
        setArchiveSyncErrors((current) => ({
          ...current,
          [candidate.id]: result.error,
        }));
        addToast(result.error, 'error');
        return;
      }

      setPendingArchiveSync((current) => current.filter((item) => item.id !== candidate.id));
      setCompetitions((current) => current.filter((item) => item.id !== candidate.id));
      setArchiveSyncErrors((current) => {
        const next = { ...current };
        delete next[candidate.id];
        return next;
      });
      if (selectedCompId === candidate.id) {
        setCompetition((current) =>
          current?.id === candidate.id
            ? { ...current, status: 'terminée', is_archived: true, archived_at: result.archivedAt }
            : current,
        );
        setArchiveError(null);
      }
      addToast('Synchronisation rétablie sans rejouer la transition d’archivage.', 'success');
    } catch {
      const message = 'La synchronisation de la fiche a échoué. Réessayez après avoir actualisé la liste.';
      setArchiveSyncErrors((current) => ({ ...current, [candidate.id]: message }));
      addToast(message, 'error');
    } finally {
      setSyncingArchiveId(null);
    }
  };

  // ── Load competition data ───────────────────────────────────────────────────
  const loadCompetitionData = useCallback(async (compId: string) => {
    setLoadingData(true);
    setFinalResults([]);
    setClubStandings([]);
    setParticipants([]);
    setCategorySummaries([]);
    setExistingSnapshot(null);
    setArchived(false);
    setWorkflowPhase(null);
    setFederalRankingSnapshotted(false);
    setArchiveError(null);

    try {
      const comp = competitions.find(c => c.id === compId) ?? null;
      setCompetition(comp);

      // Verify live workflow phase
      const { data: workflowData, error: workflowError } = await supabase
        .from('competition_workflow_states')
        .select('phase, federal_ranking_snapshotted')
        .eq('competition_id', compId)
        .maybeSingle();

      if (workflowError) {
        addToast(`Impossible de vérifier la phase de la compétition : ${workflowError.message}`, 'error');
      }
      const currentPhase = workflowData?.phase ?? null;
      setWorkflowPhase(currentPhase);
      setFederalRankingSnapshotted(workflowData?.federal_ranking_snapshotted === true);

      // Load officially published final results
      const { data: resultsData, error: resultsError } = await supabase
        .from('competition_final_results')
        .select('id, competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score')
        .eq('competition_id', compId)
        .eq('publish_status', 'published')
        .order('final_rank', { ascending: true });

      if (resultsError) {
        addToast(`Erreur lors du chargement des résultats : ${resultsError.message}`, 'error');
      }
      const results = (resultsData ?? []) as FinalResult[];
      setFinalResults(results);

      // Build category summaries
      const catMap = new Map<string, CategorySummary>();
      for (const r of results) {
        const key = `${r.category_name}__${r.event_type}`;
        if (!catMap.has(key)) {
          catMap.set(key, {
            category_name: r.category_name,
            event_type: r.event_type,
            participant_count: 0,
            has_winner: false,
          });
        }
        const cat = catMap.get(key)!;
        cat.participant_count++;
        if (r.final_rank === 1) {
          cat.has_winner = true;
          cat.winner_name = r.athlete_name;
          cat.winner_club = r.athlete_club;
        }
      }
      setCategorySummaries(Array.from(catMap.values()));

      // Load club standings
      const { data: clubData, error: clubError } = await supabase
        .from('club_medal_leaderboard')
        .select('rank:rank_position, club_name, gold:gold_medals, silver:silver_medals, bronze:bronze_medals, total_medals, total_points')
        .eq('competition_id', compId)
        .order('rank_position', { ascending: true });
      setClubStandings(clubData ?? []);

      // Load approved participants from athlete_competition_entries
      const { data: regData, error: participantsError } = await supabase
        .from('athlete_competition_entries')
        .select('category_name, weight_category, category, discipline, competition_type, athletes!athlete_competition_entries_athlete_id_fkey(name, club)')
        .eq('competition_id', compId)
        .eq('entry_status', 'approved');

      // Enrich with final rank/medal
      const participantList: ParticipantEntry[] = (regData ?? []).map((r: any) => {
        const athleteName = r.athletes?.name ?? '';
        const clubName = r.athletes?.club ?? '';
        const category = r.category_name ?? r.weight_category ?? r.category ?? '';
        const eventType = r.discipline ?? r.competition_type ?? '';
        const result = results.find(
          res => res.athlete_name === athleteName && res.category_name === category
        );
        return {
          athlete_name: athleteName,
          club_name: clubName,
          category,
          event_type: eventType,
          final_rank: result?.final_rank ?? null,
          medal: result?.medal ?? null,
        };
      });
      setParticipants(participantList);

      // Check for existing snapshot
      const { data: snapshotData, error: snapshotReadError } = await supabase
        .from('competition_archive_snapshots')
        .select('id, competition_id, archived_at, director_notes, total_participants, total_categories, total_matches, total_medals_awarded, total_clubs')
        .eq('competition_id', compId)
        .maybeSingle();

      if (snapshotData && currentPhase === 'archived') {
        setExistingSnapshot(snapshotData);
        setArchived(true);
        setDirectorNotes(snapshotData.director_notes ?? '');
      }

      // Build validation checks
      const checks: ValidationCheck[] = [
        {
          key: 'workflow_published',
          label: 'Compétition en phase officiellement publiée',
          passed: currentPhase === 'published',
          detail: currentPhase === 'published'
            ? 'Phase actuelle : Résultats publiés'
            : `Phase actuelle : ${currentPhase ?? 'inconnue'} (doit être « Résultats publiés »)`,
          blocking: true,
        },
        {
          key: 'workflow_state_read',
          label: 'Phase du cycle vérifiée',
          passed: !workflowError,
          detail: workflowError?.message ?? 'État du cycle chargé',
          blocking: true,
        },
        {
          key: 'final_results_read',
          label: 'Résultats finaux chargés sans erreur',
          passed: !resultsError,
          detail: resultsError?.message ?? `${results.length} résultat(s) chargé(s)`,
          blocking: true,
        },
        {
          key: 'has_results',
          label: 'Résultats finaux publiés enregistrés',
          passed: results.length > 0,
          detail: `${results.length} résultat(s) publié(s)`,
          blocking: true,
        },
        {
          key: 'club_rankings_read',
          label: 'Classements des clubs chargés sans erreur',
          passed: !clubError,
          detail: clubError?.message ?? `${(clubData ?? []).length} classement(s) chargé(s)`,
          blocking: true,
        },
        {
          key: 'federal_rankings_ready',
          label: 'Classement fédéral calculé',
          passed: !workflowError && workflowData?.federal_ranking_snapshotted === true,
          detail: workflowError?.message ?? (workflowData?.federal_ranking_snapshotted
            ? 'Snapshot fédéral enregistré'
            : 'Le classement fédéral doit être calculé avant l’archivage'),
          blocking: true,
        },
        {
          key: 'participants_read',
          label: 'Liste des participants chargée sans erreur',
          passed: !participantsError,
          detail: participantsError?.message ?? `${participantList.length} participant(s) chargé(s)`,
          blocking: true,
        },
        {
          key: 'archive_snapshot_read',
          label: 'Historique d’archivage accessible',
          passed: !snapshotReadError,
          detail: snapshotReadError?.message ?? 'Lecture du snapshot vérifiée',
          blocking: true,
        },
        {
          key: 'has_categories',
          label: 'Au moins une catégorie avec vainqueur',
          passed: Array.from(catMap.values()).some(c => c.has_winner),
          detail: `${Array.from(catMap.values()).filter(c => c.has_winner).length}/${catMap.size} catégorie(s) avec vainqueur`,
          blocking: true,
        },
        {
          key: 'has_participants',
          label: 'Liste des participants disponible',
          passed: participantList.length > 0,
          detail: `${participantList.length} participant(s) approuvé(s)`,
          blocking: false,
        },
        {
          key: 'has_club_rankings',
          label: 'Classement des clubs calculé',
          passed: (clubData ?? []).length > 0,
          detail: `${(clubData ?? []).length} club(s) classé(s)`,
          blocking: false,
        },
        {
          key: 'all_categories_complete',
          label: 'Toutes les catégories ont un vainqueur',
          passed: catMap.size > 0 && Array.from(catMap.values()).every(c => c.has_winner),
          detail: `${Array.from(catMap.values()).filter(c => !c.has_winner).length} catégorie(s) sans vainqueur`,
          blocking: true,
        },
      ];
      setValidationChecks(checks);
    } catch {
      addToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [supabase, competitions, addToast]);

  useEffect(() => {
    if (selectedCompId) loadCompetitionData(selectedCompId);
  }, [selectedCompId, loadCompetitionData]);

  // ── Archive action ──────────────────────────────────────────────────────────
  const handleArchive = async () => {
    if (!competition || !selectedCompId) return;
    setArchiveError(null);

    if (workflowPhase !== 'published' || !federalRankingSnapshotted) {
      const msg = 'L’archivage exige une publication officielle et un classement fédéral calculé.';
      setArchiveError(msg);
      addToast(msg, 'error');
      return;
    }

    const blockingFails = validationChecks.filter(c => c.blocking && !c.passed);
    if (blockingFails.length > 0) {
      const msg = `Impossible d'archiver : ${blockingFails.map(c => c.label).join(', ')}`;
      setArchiveError(msg);
      addToast(msg, 'error');
      return;
    }

    setArchiving(true);
    try {
      // Save the complete snapshot first. If the irreversible phase transition
      // fails, staff can safely retry and refresh this still-unarchived snapshot.
      const snapshotPayload = {
        competition_id: selectedCompId,
        director_notes: directorNotes || null,
        competition_name: competition.name,
        competition_date_start: competition.date_start,
        competition_date_end: competition.date_end ?? null,
        competition_city: competition.city ?? null,
        competition_venue: competition.venue ?? null,
        competition_type: competition.comp_type ?? null,
        competition_level: competition.level ?? null,
        total_participants: participants.length,
        total_categories: categorySummaries.length,
        total_matches: finalResults.length,
        total_medals_awarded: finalResults.filter(r => r.medal).length,
        total_clubs: clubStandings.length,
        final_results_snapshot: finalResults,
        club_rankings_snapshot: clubStandings,
        participant_roster_snapshot: participants,
        category_summary_snapshot: categorySummaries,
        validation_checklist: validationChecks.reduce((acc, c) => ({
          ...acc,
          [c.key]: { passed: c.passed, detail: c.detail ?? '' }
        }), {}),
      };

      const { data: savedSnapshot, error: snapshotError } = await supabase
        .from('competition_archive_snapshots')
        .upsert(snapshotPayload, { onConflict: 'competition_id' })
        .select('id, competition_id, archived_at, director_notes, total_participants, total_categories, total_matches, total_medals_awarded, total_clubs')
        .single();

      if (snapshotError) {
        throw new Error(`Le snapshot n’a pas pu être enregistré; l’archivage reste bloqué : ${snapshotError.message}`);
      }

      // Only transition after the snapshot is durable; never force or bypass
      // the server-side archive checks.
      const apiBase = import.meta.env.BASE_URL ?? '/';
      const res = await fetch(`${apiBase}api/competition/workflow-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: selectedCompId,
          target_phase: 'archived',
          notes: directorNotes || 'Archivage formel par le directeur de compétition',
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || payload?.success !== true || payload?.to_phase !== 'archived') {
        const failedList = Array.isArray(payload?.failed_checks) && payload.failed_checks.length > 0
          ? ` (${payload.failed_checks.join(', ')})`
          : '';
        const errMsg = `${payload?.error ?? 'Transition vers l’état archivé refusée par la machine à états'}${failedList}`;
        throw new Error(`Snapshot conservé; transition non effectuée. ${errMsg}`);
      }

      // The workflow phase is canonical; this legacy flag is secondary.
      const { data: updatedCompetition, error: compUpdateError } = await supabase
        .from('competitions')
        .update({
          status: 'terminée',
          is_archived: true,
          archived_at: new Date().toISOString(),
        })
        .eq('id', selectedCompId)
        .select('id');

      const legacyStatusError = compUpdateError
        ?? (!updatedCompetition?.length ? new Error('Aucune fiche de compétition mise à jour.') : null);
      setWorkflowPhase('archived');
      setArchived(true);
      setExistingSnapshot(savedSnapshot);
      if (legacyStatusError) {
        const message = `Le cycle est archivé, mais la fiche de compétition n’a pas été synchronisée : ${legacyStatusError.message}`;
        setArchiveError(message);
        setArchiveSyncErrors((current) => ({
          ...current,
          [selectedCompId]: message,
        }));
        setPendingArchiveSync((current) => [
          ...current.filter((item) => item.id !== selectedCompId),
          { ...competition, is_archived: false, workflowPhase: 'archived' },
        ]);
        addToast(message, 'error');
      } else {
        addToast('Compétition archivée avec succès — snapshot capturé', 'success');
      }

      // The transition is terminal. Keep failed metadata sync in the recovery list,
      // never in the list that can start a new archive transition.
      setCompetitions((prev) => prev.filter((item) => item.id !== selectedCompId));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l\'archivage';
      setArchiveError(msg);
      addToast(msg, 'error');
    } finally {
      setArchiving(false);
    }
  };

  // ── UI helpers ──────────────────────────────────────────────────────────────
  const toggleCategory = (key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const canArchive = validationChecks.filter(c => c.blocking && !c.passed).length === 0;
  const passedChecks = validationChecks.filter(c => c.passed).length;
  const totalChecks = validationChecks.length;

  // Group results by category
  const resultsByCategory = finalResults.reduce((acc, r) => {
    const key = `${r.category_name}__${r.event_type}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(r);
    return acc;
  }, {} as Record<string, FinalResult[]>);

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center">
              <Archive className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Porte d'Archivage Formel</h1>
              <p className="text-sm text-slate-500">Directeur de Compétition — Finalisation & Transition vers l'État Archivé</p>
            </div>
          </div>
          <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
            <Shield className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <p className="text-xs text-amber-700">
              Cette porte formelle capture un snapshot immuable des résultats finaux, statistiques et liste des participants avant de transitionner la compétition vers l'état archivé. Cette action est irréversible.
            </p>
          </div>
        </div>

        {pendingArchiveSync.length > 0 && (
          <section
            className="bg-amber-50 border border-amber-200 rounded-xl p-5 mb-6"
            aria-labelledby="archive-sync-recovery-title"
          >
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
              <div>
                <h2 id="archive-sync-recovery-title" className="text-sm font-semibold text-amber-900">
                  Synchronisation d’archive à terminer
                </h2>
                <p className="text-xs text-amber-800 mt-1">
                  La transition officielle a déjà réussi. Réessayer ici met à jour uniquement la fiche de compétition, sans rejouer l’archivage.
                </p>
              </div>
            </div>
            <ul className="space-y-3">
              {pendingArchiveSync.map((candidate) => (
                <li
                  key={candidate.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{candidate.name}</p>
                    <p className="text-xs text-slate-600">
                      {candidate.date_start
                        ? new Date(candidate.date_start).toLocaleDateString('fr-FR')
                        : 'Date inconnue'}
                      {candidate.city ? ` · ${candidate.city}` : ''}
                      {' · '}Cycle officiellement archivé
                    </p>
                    {archiveSyncErrors[candidate.id] && (
                      <p className="mt-1 text-xs text-red-700" role="alert">
                        {archiveSyncErrors[candidate.id]}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => retryArchiveSync(candidate)}
                    disabled={syncingArchiveId === candidate.id}
                    className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-amber-800 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {syncingArchiveId === candidate.id ? (
                      <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Synchronisation...</>
                    ) : (
                      <><Archive className="w-3.5 h-3.5" /> Réessayer la synchronisation</>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Competition selector */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
          <label className="block text-sm font-semibold text-slate-700 mb-2">
            Sélectionner une compétition publiée à archiver
          </label>
          {loadingComps ? (
            <div className="flex items-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Chargement des compétitions...
            </div>
          ) : competitions.length === 0 ? (
            <div className="flex items-center gap-2 text-slate-400 text-sm py-2">
              <AlertCircle className="w-4 h-4" />
              Aucune compétition publiée disponible pour archivage
            </div>
          ) : (
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="">-- Choisir une compétition --</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.date_start ? new Date(c.date_start).toLocaleDateString('fr-FR') : ''} {c.city ? `(${c.city})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Main content */}
        {selectedCompId && (
          <>
            {loadingData ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
              </div>
            ) : (
              <>
                {/* Already archived banner */}
                {archived && existingSnapshot && (
                  <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
                    <CheckCheck className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-800">Compétition déjà archivée</p>
                      <p className="text-xs text-emerald-600 mt-0.5">
                        Snapshot capturé le {new Date(existingSnapshot.archived_at).toLocaleString('fr-FR')} —
                        {existingSnapshot.total_participants} participants, {existingSnapshot.total_categories} catégories,
                        {existingSnapshot.total_medals_awarded} médailles, {existingSnapshot.total_clubs} clubs
                      </p>
                    </div>
                  </div>
                )}

                {/* Competition info card */}
                {competition && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
                    <div className="flex items-start justify-between">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">{competition.name}</h2>
                        <div className="flex flex-wrap gap-3 mt-2 text-sm text-slate-500">
                          {competition.date_start && (
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {new Date(competition.date_start).toLocaleDateString('fr-FR')}
                              {competition.date_end && ` → ${new Date(competition.date_end).toLocaleDateString('fr-FR')}`}
                            </span>
                          )}
                          {competition.city && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              {competition.city}{competition.venue ? ` — ${competition.venue}` : ''}
                            </span>
                          )}
                          {competition.comp_type && (
                            <span className="flex items-center gap-1">
                              <Trophy className="w-3.5 h-3.5" />
                              {competition.comp_type}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                        workflowPhase === 'archived'
                          ? 'bg-slate-200 text-slate-700'
                          : workflowPhase === 'published'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}>
                        {workflowPhase === 'archived'
                          ? 'Archivé'
                          : workflowPhase === 'published'
                          ? 'Publié'
                          : workflowPhase ?? 'Phase inconnue'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Validation checklist */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                      <ClipboardCheck className="w-4 h-4 text-slate-600" />
                      Checklist de Validation — Archivage
                    </h3>
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      passedChecks === totalChecks
                        ? 'bg-emerald-100 text-emerald-700'
                        : canArchive
                        ? 'bg-amber-100 text-amber-700' :'bg-red-100 text-red-700'
                    }`}>
                      {passedChecks}/{totalChecks} validé(s)
                    </span>
                  </div>
                  <div className="space-y-2">
                    {validationChecks.map(check => (
                      <div key={check.key} className={`flex items-start gap-3 p-3 rounded-lg border ${
                        check.passed
                          ? 'bg-emerald-50 border-emerald-200'
                          : check.blocking
                          ? 'bg-red-50 border-red-200' :'bg-amber-50 border-amber-200'
                      }`}>
                        {check.passed
                          ? <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                          : check.blocking
                          ? <XCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                          : <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                        }
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-800">{check.label}</span>
                            {check.blocking && !check.passed && (
                              <span className="text-xs bg-red-100 text-red-600 px-1.5 py-0.5 rounded font-medium">Bloquant</span>
                            )}
                          </div>
                          {check.detail && (
                            <p className="text-xs text-slate-500 mt-0.5">{check.detail}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Stats overview */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                  {[
                    { label: 'Participants', value: participants.length, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
                    { label: 'Catégories', value: categorySummaries.length, icon: Hash, color: 'text-purple-600', bg: 'bg-purple-50' },
                    { label: 'Médailles', value: finalResults.filter(r => r.medal).length, icon: Medal, color: 'text-yellow-600', bg: 'bg-yellow-50' },
                    { label: 'Clubs', value: clubStandings.length, icon: Building2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
                  ].map(stat => (
                    <div key={stat.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-lg ${stat.bg} flex items-center justify-center shrink-0`}>
                        <stat.icon className={`w-4 h-4 ${stat.color}`} />
                      </div>
                      <div>
                        <p className="text-xl font-bold text-slate-900">{stat.value}</p>
                        <p className="text-xs text-slate-500">{stat.label}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tabs */}
                <div className="bg-white rounded-xl border border-slate-200 mb-6 overflow-hidden">
                  <div className="flex border-b border-slate-200 overflow-x-auto">
                    {[
                      { key: 'overview', label: 'Aperçu Catégories', icon: BarChart2 },
                      { key: 'results', label: 'Résultats Finaux', icon: Trophy },
                      { key: 'clubs', label: 'Classement Clubs', icon: Building2 },
                      { key: 'roster', label: 'Liste Participants', icon: Users },
                    ].map(tab => (
                      <button
                        key={tab.key}
                        onClick={() => setActiveTab(tab.key as typeof activeTab)}
                        className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                          activeTab === tab.key
                            ? 'border-slate-800 text-slate-900' :'border-transparent text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        <tab.icon className="w-4 h-4" />
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="p-5">
                    {/* Overview tab */}
                    {activeTab === 'overview' && (
                      <div className="space-y-2">
                        {categorySummaries.length === 0 ? (
                          <p className="text-sm text-slate-400 text-center py-8">Aucune catégorie trouvée</p>
                        ) : (
                          categorySummaries.map(cat => {
                            const Icon = disciplineIcon[cat.event_type] ?? Trophy;
                            return (
                              <div key={`${cat.category_name}__${cat.event_type}`}
                                className="flex items-center justify-between p-3 rounded-lg border border-slate-100 bg-slate-50">
                                <div className="flex items-center gap-3">
                                  <Icon className="w-4 h-4 text-slate-500" />
                                  <div>
                                    <p className="text-sm font-medium text-slate-800">{cat.category_name}</p>
                                    <p className="text-xs text-slate-500">{cat.event_type} — {cat.participant_count} participant(s)</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {cat.has_winner ? (
                                    <div className="text-right">
                                      <span className="text-xs text-emerald-600 font-medium">🥇 {cat.winner_name}</span>
                                      <p className="text-xs text-slate-400">{cat.winner_club}</p>
                                    </div>
                                  ) : (
                                    <span className="text-xs text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Sans vainqueur</span>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Results tab */}
                    {activeTab === 'results' && (
                      <div className="space-y-3">
                        {Object.keys(resultsByCategory).length === 0 ? (
                          <p className="text-sm text-slate-400 text-center py-8">Aucun résultat enregistré</p>
                        ) : (
                          Object.entries(resultsByCategory).map(([key, results]) => {
                            const [catName, eventType] = key.split('__');
                            const isExpanded = expandedCategories.has(key);
                            const Icon = disciplineIcon[eventType] ?? Trophy;
                            return (
                              <div key={key} className="border border-slate-200 rounded-lg overflow-hidden">
                                <button
                                  onClick={() => toggleCategory(key)}
                                  className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 transition-colors"
                                >
                                  <div className="flex items-center gap-2">
                                    <Icon className="w-4 h-4 text-slate-500" />
                                    <span className="text-sm font-semibold text-slate-800">{catName}</span>
                                    <span className="text-xs text-slate-500">({eventType})</span>
                                    <span className="text-xs bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">{results.length}</span>
                                  </div>
                                  {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                                </button>
                                {isExpanded && (
                                  <div className="divide-y divide-slate-100">
                                    {results.map(r => (
                                      <div key={r.id} className="flex items-center justify-between px-4 py-2.5">
                                        <div className="flex items-center gap-3">
                                          <span className="text-xs font-bold text-slate-500 w-5 text-center">#{r.final_rank}</span>
                                          <div>
                                            <p className="text-sm font-medium text-slate-800">{r.athlete_name}</p>
                                            <p className="text-xs text-slate-500">{r.athlete_club}</p>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          {r.total_score != null && (
                                            <span className="text-xs text-slate-500">{r.total_score} pts</span>
                                          )}
                                          {r.medal && (
                                            <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${medalColors[r.medal]}`}>
                                              {medalLabels[r.medal]}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Clubs tab */}
                    {activeTab === 'clubs' && (
                      <div>
                        {clubStandings.length === 0 ? (
                          <p className="text-sm text-slate-400 text-center py-8">Aucun classement clubs disponible</p>
                        ) : (
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-slate-200">
                                <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Rang</th>
                                <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Club</th>
                                <th className="text-center py-2 px-2 text-xs font-semibold text-yellow-600">🥇</th>
                                <th className="text-center py-2 px-2 text-xs font-semibold text-slate-500">🥈</th>
                                <th className="text-center py-2 px-2 text-xs font-semibold text-orange-600">🥉</th>
                                <th className="text-center py-2 px-2 text-xs font-semibold text-slate-500">Total</th>
                                <th className="text-center py-2 px-2 text-xs font-semibold text-slate-500">Points</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {clubStandings.map(club => (
                                <tr key={club.club_name} className={club.rank <= 3 ? 'bg-amber-50' : ''}>
                                  <td className="py-2 px-2 font-bold text-slate-700">#{club.rank}</td>
                                  <td className="py-2 px-2 font-medium text-slate-800">{club.club_name}</td>
                                  <td className="py-2 px-2 text-center text-yellow-700 font-semibold">{club.gold}</td>
                                  <td className="py-2 px-2 text-center text-slate-600">{club.silver}</td>
                                  <td className="py-2 px-2 text-center text-orange-700">{club.bronze}</td>
                                  <td className="py-2 px-2 text-center font-semibold text-slate-800">{club.total_medals}</td>
                                  <td className="py-2 px-2 text-center text-slate-600">{club.total_points}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}

                    {/* Roster tab */}
                    {activeTab === 'roster' && (
                      <div>
                        {participants.length === 0 ? (
                          <p className="text-sm text-slate-400 text-center py-8">Aucun participant enregistré</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b border-slate-200">
                                  <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Athlète</th>
                                  <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Club</th>
                                  <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Catégorie</th>
                                  <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Discipline</th>
                                  <th className="text-center py-2 px-2 text-xs font-semibold text-slate-500">Rang</th>
                                  <th className="text-center py-2 px-2 text-xs font-semibold text-slate-500">Médaille</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {participants.map((p, i) => (
                                  <tr key={i} className="hover:bg-slate-50">
                                    <td className="py-2 px-2 font-medium text-slate-800">{p.athlete_name}</td>
                                    <td className="py-2 px-2 text-slate-600">{p.club_name}</td>
                                    <td className="py-2 px-2 text-slate-600">{p.category}</td>
                                    <td className="py-2 px-2 text-slate-500">{p.event_type}</td>
                                    <td className="py-2 px-2 text-center text-slate-600">
                                      {p.final_rank ? `#${p.final_rank}` : '—'}
                                    </td>
                                    <td className="py-2 px-2 text-center">
                                      {p.medal ? (
                                        <span className={`text-xs px-1.5 py-0.5 rounded-full border font-medium ${medalColors[p.medal]}`}>
                                          {medalLabels[p.medal]}
                                        </span>
                                      ) : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Director decision panel */}
                {!archived && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5">
                    <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2 mb-4">
                      <Stamp className="w-4 h-4 text-slate-600" />
                      Décision du Directeur — Archivage Formel
                    </h3>

                    <div className="mb-4">
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        Notes officielles du directeur (optionnel)
                      </label>
                      <textarea
                        value={directorNotes}
                        onChange={e => setDirectorNotes(e.target.value)}
                        rows={3}
                        placeholder="Observations finales, remarques sur le déroulement, décisions particulières..."
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
                      />
                    </div>

                    {/* Snapshot preview */}
                    <div className="mb-4 p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <p className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5" />
                        Contenu du snapshot qui sera capturé
                      </p>
                      <ul className="space-y-1 text-xs text-slate-600">
                        <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> {finalResults.length} résultats finaux (classements, médailles, scores)</li>
                        <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> {clubStandings.length} clubs classés (or, argent, bronze, points)</li>
                        <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> {participants.length} participants (roster complet avec résultats)</li>
                        <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> {categorySummaries.length} catégories (résumé par discipline)</li>
                        <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> Checklist de validation ({passedChecks}/{totalChecks} critères)</li>
                      </ul>
                    </div>

                    {archiveError && (
                      <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                        <XCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                        <p className="text-xs text-red-700">{archiveError}</p>
                      </div>
                    )}

                    {!canArchive && (
                      <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                        <XCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                        <p className="text-xs text-red-700">
                          Archivage bloqué — des critères obligatoires ne sont pas satisfaits. Veuillez résoudre les points bloquants avant de procéder.
                        </p>
                      </div>
                    )}

                    <button
                      onClick={handleArchive}
                      disabled={archiving || !canArchive}
                      className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm transition-all ${
                        canArchive && !archiving
                          ? 'bg-slate-800 hover:bg-slate-900 text-white shadow-sm'
                          : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {archiving ? (
                        <><Loader2 className="w-4 h-4 animate-spin" /> Archivage en cours...</>
                      ) : (
                        <><Lock className="w-4 h-4" /> Finaliser & Archiver la Compétition</>
                      )}
                    </button>
                    <p className="text-xs text-slate-400 text-center mt-2">
                      Cette action est irréversible — la compétition sera verrouillée en état archivé
                    </p>
                  </div>
                )}

                {/* Post-archive view */}
                {archived && existingSnapshot && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5">
                    {archiveError && (
                      <div className="mb-4 p-3 bg-amber-50 border border-amber-300 rounded-lg flex items-start gap-2">
                        <XCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                        <p className="text-xs text-amber-800">{archiveError}</p>
                      </div>
                    )}
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center">
                        <Archive className="w-4 h-4 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-emerald-900">Archivage Complété</p>
                        <p className="text-xs text-emerald-600">
                          Snapshot capturé le {new Date(existingSnapshot.archived_at).toLocaleString('fr-FR')}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      {[
                        { label: 'Participants', value: existingSnapshot.total_participants },
                        { label: 'Catégories', value: existingSnapshot.total_categories },
                        { label: 'Matchs', value: existingSnapshot.total_matches },
                        { label: 'Médailles', value: existingSnapshot.total_medals_awarded },
                        { label: 'Clubs', value: existingSnapshot.total_clubs },
                      ].map(s => (
                        <div key={s.label} className="bg-white rounded-lg p-3 text-center border border-emerald-200">
                          <p className="text-lg font-bold text-emerald-800">{s.value}</p>
                          <p className="text-xs text-emerald-600">{s.label}</p>
                        </div>
                      ))}
                    </div>
                    {existingSnapshot.director_notes && (
                      <div className="mt-3 p-3 bg-white rounded-lg border border-emerald-200">
                        <p className="text-xs font-semibold text-emerald-700 mb-1">Notes du directeur</p>
                        <p className="text-xs text-slate-600">{existingSnapshot.director_notes}</p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
