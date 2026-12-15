'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { getPermissions } from '@/lib/rolePermissions';
import { Trophy, Medal, Globe, CheckCircle2, AlertTriangle, XCircle, Clock, RefreshCw, Loader2, Shield, ChevronDown, ChevronUp, Search, Swords, Star, Zap, Building2, EyeOff, Send, Crown, CheckCheck, AlertCircle, Hash, Flag, Lock, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse' | 'all';
type ScoringStatus = 'complete' | 'incomplete' | 'missing';
type PublishStatus = 'draft' | 'published' | 'archived';
type MedalType = 'gold' | 'silver' | 'bronze';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  venue?: string;
  status: string;
  comp_type?: string;
}

interface MatchResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string;
  final_rank: number;
  medal: MedalType | null;
  total_score?: number | null;
  notes?: string | null;
}

interface CategoryValidation {
  categoryKey: string;
  category_name: string;
  event_type: string;
  totalAthletes: number;
  withMedal: number;
  withScore: number;
  hasWinner: boolean;
  hasPodium: boolean;
  scoringStatus: ScoringStatus;
  publishStatus: PublishStatus;
  results: MatchResult[];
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

interface PodiumEntry {
  rank: number;
  medal: MedalType;
  athlete_name: string;
  athlete_club: string;
  category_name: string;
  event_type: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const disciplineConfig: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={12} /> },
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={12} /> },
  Poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={12} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={12} /> },
  Casse:   { label: 'Cassé',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
  casse:   { label: 'Cassé',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
};

const medalConfig: Record<MedalType, { label: string; color: string; bg: string; border: string; emoji: string }> = {
  gold:   { label: 'Or',     color: 'text-yellow-700', bg: 'bg-yellow-50',  border: 'border-yellow-300', emoji: '🥇' },
  silver: { label: 'Argent', color: 'text-slate-600',  bg: 'bg-slate-50',   border: 'border-slate-300',  emoji: '🥈' },
  bronze: { label: 'Bronze', color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-300', emoji: '🥉' },
};

const scoringStatusConfig: Record<ScoringStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  complete:   { label: 'Scoring complet',   color: 'text-green-700',  bg: 'bg-green-50',  icon: <CheckCircle2 size={12} /> },
  incomplete: { label: 'Scoring partiel',   color: 'text-amber-700',  bg: 'bg-amber-50',  icon: <AlertTriangle size={12} /> },
  missing:    { label: 'Scoring manquant',  color: 'text-red-700',    bg: 'bg-red-50',    icon: <XCircle size={12} /> },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildCategoryValidations(results: MatchResult[], publishStatuses: Record<string, PublishStatus>): CategoryValidation[] {
  const map: Record<string, MatchResult[]> = {};
  results.forEach(r => {
    const key = `${r.event_type}__${r.category_name}`;
    if (!map[key]) map[key] = [];
    map[key].push(r);
  });

  return Object.entries(map).map(([key, catResults]) => {
    const withMedal = catResults.filter(r => r.medal).length;
    const withScore = catResults.filter(r => r.total_score != null).length;
    const hasWinner = catResults.some(r => r.medal === 'gold');
    const hasPodium = catResults.filter(r => r.medal).length >= 2;

    let scoringStatus: ScoringStatus = 'complete';
    if (withMedal === 0) scoringStatus = 'missing';
    else if (!hasWinner || withScore < catResults.length) scoringStatus = 'incomplete';

    return {
      categoryKey: key,
      category_name: catResults[0].category_name,
      event_type: catResults[0].event_type,
      totalAthletes: catResults.length,
      withMedal,
      withScore,
      hasWinner,
      hasPodium,
      scoringStatus,
      publishStatus: publishStatuses[key] ?? 'draft',
      results: catResults.sort((a, b) => a.final_rank - b.final_rank),
    };
  });
}

function computeClubStandings(results: MatchResult[]): ClubStanding[] {
  const map: Record<string, ClubStanding> = {};
  results.forEach(r => {
    const club = r.athlete_club || 'Inconnu';
    if (!map[club]) map[club] = { rank: 0, club_name: club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0 };
    if (r.medal === 'gold')   { map[club].gold++;   map[club].total_points += 3; map[club].total_medals++; }
    if (r.medal === 'silver') { map[club].silver++; map[club].total_points += 2; map[club].total_medals++; }
    if (r.medal === 'bronze') { map[club].bronze++; map[club].total_points += 1; map[club].total_medals++; }
  });
  return Object.values(map)
    .sort((a, b) => b.total_points - a.total_points || b.gold - a.gold)
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

function buildPodium(results: MatchResult[]): PodiumEntry[] {
  return results
    .filter(r => r.medal)
    .map(r => ({
      rank: r.final_rank,
      medal: r.medal as MedalType,
      athlete_name: r.athlete_name,
      athlete_club: r.athlete_club,
      category_name: r.category_name,
      event_type: r.event_type,
    }))
    .sort((a, b) => {
      const order: Record<string, number> = { gold: 0, silver: 1, bronze: 2 };
      return (order[a.medal] ?? 3) - (order[b.medal] ?? 3);
    });
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function DisciplineTag({ discipline }: { discipline: string }) {
  const d = disciplineConfig[discipline] ?? disciplineConfig['Kyorugi'];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${d.bg} ${d.color} ${d.border}`}>
      {d.icon} {d.label}
    </span>
  );
}

function ScoringBadge({ status }: { status: ScoringStatus }) {
  const s = scoringStatusConfig[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${s.bg} ${s.color}`}>
      {s.icon} {s.label}
    </span>
  );
}

function MedalBadge({ medal }: { medal: MedalType | null; rank?: number }) {
  if (!medal) return null;
  const m = medalConfig[medal];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${m.bg} ${m.color} ${m.border}`}>
      {m.emoji} {m.label}
    </span>
  );
}

interface CategoryCardProps {
  validation: CategoryValidation;
  publicationAllowed: boolean;
  onTogglePublish: (key: string, current: PublishStatus) => void;
}

function CategoryCard({ validation, publicationAllowed, onTogglePublish }: CategoryCardProps) {
  const [expanded, setExpanded] = useState(false);
  const { categoryKey, category_name, event_type, totalAthletes, withMedal, withScore, scoringStatus, publishStatus, results } = validation;

  return (
    <div className={`bg-white rounded-xl border overflow-hidden shadow-sm transition-all ${
      scoringStatus === 'missing' ? 'border-red-200' :
      scoringStatus === 'incomplete' ? 'border-amber-200' : 'border-gray-200'
    }`}>
      <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-100">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button onClick={() => setExpanded(e => !e)} className="text-gray-400 hover:text-gray-600 flex-shrink-0">
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          <DisciplineTag discipline={event_type} />
          <span className="font-semibold text-gray-800 text-sm truncate">{category_name}</span>
          <span className="text-xs text-gray-400 flex-shrink-0">{totalAthletes} athlète(s)</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 ml-2">
          <ScoringBadge status={scoringStatus} />
          <div className="flex items-center gap-1 text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded-lg">
            <span className="font-semibold text-gray-700">{withMedal}</span>/{totalAthletes} médailles
          </div>
          {publishStatus === 'published' ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-green-100 text-green-700">
              <Globe size={11} /> Publié
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-gray-100 text-gray-500">
              <Clock size={11} /> Brouillon
            </span>
          )}
          <button
            onClick={() => onTogglePublish(categoryKey, publishStatus)}
            disabled={!publicationAllowed || scoringStatus === 'missing' || scoringStatus === 'incomplete'}
            title={
              !publicationAllowed ? 'La phase officielle « Publié » est requise' :
              scoringStatus === 'missing' ? 'Scoring manquant — impossible de publier' :
              scoringStatus === 'incomplete' ? 'Scoring incomplet — attribuez toutes les médailles et scores avant de publier' :
              undefined
            }
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              publishStatus === 'published' ?'bg-gray-100 text-gray-600 hover:bg-gray-200'
                : scoringStatus !== 'complete' ?'bg-red-100 text-red-500 border border-red-200' :'bg-green-600 text-white hover:bg-green-700'
            }`}
          >
            {publishStatus === 'published'
              ? <><EyeOff size={11} /> Dépublier</>
              : scoringStatus !== 'complete'
              ? <><AlertTriangle size={11} /> Incomplet</>
              : <><Globe size={11} /> Publier</>
            }
          </button>
        </div>
      </div>

      {expanded && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/50">
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">Rang</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-28">Médaille</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-20">Score</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r, idx) => (
                <tr key={r.id} className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${idx % 2 === 0 ? '' : 'bg-gray-50/30'}`}>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                      r.final_rank === 1 ? 'bg-yellow-100 text-yellow-700' :
                      r.final_rank === 2 ? 'bg-slate-100 text-slate-600' :
                      r.final_rank === 3 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500'
                    }`}>{r.final_rank}</span>
                  </td>
                  <td className="px-4 py-3 font-medium text-gray-900">{r.athlete_name}</td>
                  <td className="px-4 py-3 text-gray-600 text-sm">{r.athlete_club}</td>
                  <td className="px-4 py-3">
                    {r.medal ? <MedalBadge medal={r.medal} /> : (
                      <span className="text-xs text-gray-400 italic">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {r.total_score != null ? (
                      <span className="font-mono text-sm font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded">{r.total_score}</span>
                    ) : (
                      <span className="text-xs text-red-400 flex items-center gap-1"><AlertCircle size={11} /> Manquant</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ResultsValidationPublisher() {
  const { user, profile } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [publishStatuses, setPublishStatuses] = useState<Record<string, PublishStatus>>({});
  const [activeTab, setActiveTab] = useState<'validation' | 'podium' | 'clubs'>('validation');
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [compsLoading, setCompsLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [confirmPublishAll, setConfirmPublishAll] = useState(false);
  const [showValidationModal, setShowValidationModal] = useState(false);
  // ── Protest guard state ──────────────────────────────────────────────────────
  const [openProtests, setOpenProtests] = useState<number>(0);
  const [protestsLoading, setProtestsLoading] = useState(false);
  const [showProtestBlockModal, setShowProtestBlockModal] = useState(false);

  const permissions = getPermissions(profile?.role ?? null, profile?.isSuperAdmin ?? false);
  const canAccess = permissions.canAccessCompetitionAdmin;

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  // Load competitions
  useEffect(() => {
    const load = async () => {
      setCompsLoading(true);
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, venue, status, comp_type')
        .order('date_start', { ascending: false })
        .limit(30);
      if (data && data.length > 0) {
        setCompetitions(data);
        setSelectedCompId(data[0].id);
      }
      setCompsLoading(false);
    };
    load();
  }, []);

  // Load results when competition changes
  const loadResults = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    setWorkflowPhase(null);
    const { data: workflowState, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('phase')
      .eq('competition_id', selectedCompId)
      .maybeSingle();
    if (workflowError) {
      addToast(`Impossible de vérifier la phase officielle : ${workflowError.message}`, 'error');
    } else {
      setWorkflowPhase(workflowState?.phase ?? null);
    }
    const { data, error } = await supabase
      .from('competition_final_results')
      .select('id, competition_id, category_name, event_type, athlete_id, athlete_name, athlete_club, final_rank, medal, total_score, notes')
      .eq('competition_id', selectedCompId)
      .order('final_rank', { ascending: true });

    if (!error && data) {
      setResults(data.map((r: any) => ({
        id: r.id,
        competition_id: r.competition_id,
        category_name: r.category_name || '',
        event_type: r.event_type || 'Kyorugi',
        athlete_name: r.athlete_name || 'Inconnu',
        athlete_club: r.athlete_club || '',
        final_rank: r.final_rank ?? 0,
        medal: r.medal as MedalType | null,
        total_score: r.total_score,
        notes: r.notes,
      })));
    } else {
      setResults([]);
    }

    // Load existing publish statuses from DB
    const { data: pubData } = await supabase
      .from('leaderboard_publish_log')
      .select('category_key, publish_status')
      .eq('competition_id', selectedCompId);
    if (pubData) {
      const statuses: Record<string, PublishStatus> = {};
      pubData.forEach((p: { category_key: string; publish_status: PublishStatus }) => {
        statuses[p.category_key] = p.publish_status;
      });
      setPublishStatuses(statuses);
    }

    // ── Load open protests for this competition ──────────────────────────────
    setProtestsLoading(true);
    const { data: protestData, error: protestError } = await supabase
      .from('competition_protests')
      .select('id', { count: 'exact' })
      .eq('competition_id', selectedCompId)
      .in('status', ['open', 'pending', 'under_review']);
    if (!protestError) {
      setOpenProtests(protestData?.length ?? 0);
    }
    setProtestsLoading(false);

    setLoading(false);
  }, [selectedCompId, supabase, addToast]);

  useEffect(() => { loadResults(); }, [loadResults]);

  // Derived data
  const validations = buildCategoryValidations(results, publishStatuses);
  const filteredValidations = validations.filter(v => {
    const matchesDiscipline = filterDiscipline === 'all' || v.event_type.toLowerCase() === filterDiscipline.toLowerCase();
    const matchesSearch = !searchQuery ||
      v.category_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      v.event_type.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesDiscipline && matchesSearch;
  });

  const totalCategories = validations.length;
  const completeCount = validations.filter(v => v.scoringStatus === 'complete').length;
  const incompleteCount = validations.filter(v => v.scoringStatus === 'incomplete').length;
  const missingCount = validations.filter(v => v.scoringStatus === 'missing').length;
  const publishedCount = validations.filter(v => v.publishStatus === 'published').length;
  const allComplete = completeCount === totalCategories && totalCategories > 0;
  const hasBlockingIssues = (missingCount + incompleteCount) > 0;
  const publicationAllowed = workflowPhase === 'published';
  const canPublishAll = publicationAllowed && totalCategories > 0 && !hasBlockingIssues && !publishing;

  const podiumEntries = buildPodium(results);
  const clubStandings = computeClubStandings(results);

  const handleTogglePublish = useCallback(async (key: string, current: PublishStatus) => {
    const next: PublishStatus = current === 'published' ? 'draft' : 'published';
    if (workflowPhase !== 'published') {
      addToast('La gestion des publications par catégorie attend la transition officielle vers « Publié ».', 'error');
      return;
    }

    const { error } = await supabase.from('leaderboard_publish_log').upsert({
      competition_id: selectedCompId,
      category_key: key,
      publish_status: next,
      published_by: user?.id ?? null,
      published_at: next === 'published' ? new Date().toISOString() : null,
    }, { onConflict: 'competition_id,category_key' });
    if (error) {
      addToast(`Impossible d’enregistrer le classement : ${error.message}`, 'error');
      return;
    }

    setPublishStatuses(prev => ({ ...prev, [key]: next }));
    addToast(
      next === 'published' ? 'Classement publié sur le dashboard public' : 'Classement dépublié',
      next === 'published' ? 'success' : 'info'
    );
  }, [selectedCompId, supabase, user?.id, addToast, workflowPhase]);

  const handlePublishAll = useCallback(async () => {
    if (workflowPhase !== 'published') {
      addToast('La compétition doit d’abord passer par la porte officielle de publication.', 'error');
      return;
    }
    // ── Protest guard ────────────────────────────────────────────────────────
    if (openProtests > 0) {
      setShowProtestBlockModal(true);
      return;
    }

    setPublishing(true);
    const allKeys = validations.filter(v => v.scoringStatus !== 'missing').map(v => v.categoryKey);
    // Batch upsert
    const rows = allKeys.map(k => ({
      competition_id: selectedCompId,
      category_key: k,
      publish_status: 'published' as PublishStatus,
      published_by: user?.id ?? null,
      published_at: new Date().toISOString(),
    }));
    if (rows.length > 0) {
      const { error } = await supabase.from('leaderboard_publish_log').upsert(rows, { onConflict: 'competition_id,category_key' });
      if (error) {
        setPublishing(false);
        addToast(`Impossible d’enregistrer les classements : ${error.message}`, 'error');
        return;
      }
    }
    const newStatuses: Record<string, PublishStatus> = {};
    allKeys.forEach(k => { newStatuses[k] = 'published'; });
    setPublishStatuses(prev => ({ ...prev, ...newStatuses }));

    // Trigger workflow notification
    if (selectedCompId && selectedComp) {
      fetch('/api/competition/workflow-step-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: selectedCompId,
          competition_name: selectedComp.name,
          step: 'results',
          triggered_by: user?.id ?? null,
        }),
      }).catch(() => {});
    }

    setPublishing(false);
    setConfirmPublishAll(false);
    addToast(`${allKeys.length} classement(s) publiés sur le dashboard public`, 'success');
  }, [validations, selectedCompId, selectedComp, supabase, user?.id, addToast, openProtests, workflowPhase]);

  const handlePublishAllClick = useCallback(() => {
    if (workflowPhase !== 'published') {
      addToast('La publication par catégorie est verrouillée jusqu’à la phase « Publié ».', 'error');
      return;
    }
    // ── Protest guard check first ────────────────────────────────────────────
    if (openProtests > 0) {
      setShowProtestBlockModal(true);
      return;
    }
    if (hasBlockingIssues) {
      setShowValidationModal(true);
    } else {
      setConfirmPublishAll(true);
    }
  }, [hasBlockingIssues, openProtests, workflowPhase, addToast]);

  if (!canAccess) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Shield size={48} className="text-red-400" />
          <h2 className="text-xl font-semibold text-gray-700">Accès réservé à la Fédération</h2>
          <p className="text-gray-500 text-sm">Vous n'avez pas les droits nécessaires pour accéder à cette page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Protest Block Modal */}
      {showProtestBlockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6">
            <div className="flex items-start gap-4 mb-5">
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-100 flex-shrink-0">
                <Flag size={22} className="text-red-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900 text-base">Publication bloquée — Réclamations ouvertes</h3>
                <p className="text-sm text-gray-500 mt-1">
                  Il y a <strong className="text-red-600">{openProtests} réclamation(s) ouverte(s)</strong> pour cette compétition.
                  Toutes les réclamations doivent être résolues avant de publier les résultats officiels.
                </p>
              </div>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-5">
              <div className="flex items-center gap-2 text-red-700 text-sm font-semibold mb-1">
                <AlertTriangle size={15} />
                Réclamations en attente : {openProtests}
              </div>
              <p className="text-xs text-red-600">
                Rendez-vous dans le module <strong>Réclamations & Protestations</strong> pour traiter les réclamations ouvertes avant de procéder à la publication.
              </p>
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setShowProtestBlockModal(false)} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">
                Fermer
              </button>
              <a href="/protests-claims" className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors">
                <Flag size={14} /> Voir les réclamations
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Validation Blocking Modal */}
      {showValidationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start gap-4 mb-5">
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-100 flex-shrink-0">
                <AlertTriangle size={22} className="text-red-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900 text-base">Publication bloquée</h3>
                <p className="text-sm text-gray-500 mt-1">
                  Des catégories ont un scoring incomplet ou manquant. Complétez le scoring avant de publier.
                </p>
              </div>
            </div>

            {/* Summary counts */}
            <div className="flex gap-3 mb-4">
              {missingCount > 0 && (
                <div className="flex-1 flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  <XCircle size={15} className="text-red-500 flex-shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-red-700">{missingCount}</div>
                    <div className="text-xs text-red-600">Sans scoring</div>
                  </div>
                </div>
              )}
              {incompleteCount > 0 && (
                <div className="flex-1 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <AlertTriangle size={15} className="text-amber-500 flex-shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-amber-700">{incompleteCount}</div>
                    <div className="text-xs text-amber-600">Scoring partiel</div>
                  </div>
                </div>
              )}
              {completeCount > 0 && (
                <div className="flex-1 flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                  <CheckCircle2 size={15} className="text-green-500 flex-shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-green-700">{completeCount}</div>
                    <div className="text-xs text-green-600">Complet</div>
                  </div>
                </div>
              )}
            </div>

            {/* Blocking categories list */}
            <div className="border border-gray-200 rounded-xl overflow-hidden mb-5">
              <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200">
                <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Catégories bloquantes ({missingCount + incompleteCount})</span>
              </div>
              <div className="divide-y divide-gray-100 max-h-52 overflow-y-auto">
                {validations
                  .filter(v => v.scoringStatus !== 'complete')
                  .map(v => (
                    <div key={v.categoryKey} className="flex items-center justify-between px-4 py-3 hover:bg-gray-50">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <DisciplineTag discipline={v.event_type} />
                        <span className="text-sm text-gray-800 font-medium truncate">{v.category_name}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                        <span className="text-xs text-gray-400">{v.withMedal}/{v.totalAthletes} médailles</span>
                        <ScoringBadge status={v.scoringStatus} />
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-5 text-xs text-blue-700 flex items-start gap-2">
              <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
              <span>Pour débloquer la publication, attribuez les médailles et scores manquants via le module <strong>Post-Compétition</strong> ou l'interface <strong>Arbitre</strong>.</span>
            </div>

            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowValidationModal(false)}
                className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                Fermer
              </button>
              <button
                onClick={() => { setShowValidationModal(false); setActiveTab('validation'); }}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                <CheckCircle2 size={14} /> Voir la validation
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <CheckCheck size={22} className="text-green-600" />
              <h1 className="text-xl font-bold text-gray-900">Validation & Publication des Résultats</h1>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200 flex items-center gap-1">
                <Shield size={10} /> Fédération
              </span>
            </div>
            <p className="text-sm text-gray-500">Vérifiez la complétude du scoring par catégorie, puis publiez les classements finaux et podiums sur le dashboard public</p>
          </div>
          <div className="flex items-center gap-2">
            {/* Protest indicator */}
            {openProtests > 0 && (
              <div className="flex items-center gap-1.5 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700">
                <Flag size={12} />
                {protestsLoading ? '…' : `${openProtests} réclamation(s) ouverte(s)`}
              </div>
            )}
            <button
              onClick={loadResults}
              className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <RefreshCw size={14} /> Actualiser
            </button>
            <button
              onClick={handlePublishAllClick}
              disabled={results.length === 0 || publishing || !publicationAllowed}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed ${
                openProtests > 0
                  ? 'text-white bg-red-500 hover:bg-red-600'
                  : hasBlockingIssues && results.length > 0
                  ? 'text-white bg-red-500 hover:bg-red-600' :'text-white bg-green-600 hover:bg-green-700'
              }`}
            >
              {openProtests > 0
                ? <><Flag size={14} /> Réclamations ouvertes</>
                : hasBlockingIssues && results.length > 0
                ? <><AlertTriangle size={14} /> Publication bloquée</>
                : !publicationAllowed
                ? <><Lock size={14} /> Après phase « Publié »</>
                : <><Globe size={14} /> Publier tout</>
              }
            </button>
          </div>
        </div>

        {/* Competition Selector */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-5 shadow-sm">
          {compsLoading ? (
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <Loader2 size={14} className="animate-spin" /> Chargement des compétitions…
            </div>
          ) : competitions.length === 0 ? (
            <div className="text-sm text-gray-400">Aucune compétition disponible.</div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <label className="text-sm font-semibold text-gray-700 flex-shrink-0">Compétition :</label>
              <div className="flex flex-wrap gap-2 flex-1">
                {competitions.slice(0, 8).map(c => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedCompId(c.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border transition-all ${
                      selectedCompId === c.id
                        ? 'bg-green-600 text-white border-green-600 shadow-sm'
                        : 'bg-white text-gray-700 border-gray-200 hover:border-green-300 hover:bg-green-50'
                    }`}
                  >
                    <Trophy size={12} />
                    <span>{c.name}</span>
                    {c.city && (
                      <span className={`text-xs px-1.5 py-0.5 rounded-full ${selectedCompId === c.id ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-500'}`}>
                        {c.city}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {selectedCompId && !publicationAllowed && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 mb-5 bg-amber-50 border border-amber-200 rounded-xl">
            <p className="text-sm text-amber-800">
              La publication par catégorie est verrouillée jusqu’à la transition officielle de la compétition.
            </p>
            <a
              href={`/results-publication-gate?competition_id=${encodeURIComponent(selectedCompId)}`}
              className="inline-flex items-center gap-2 text-sm font-semibold text-amber-900 hover:underline"
            >
              Ouvrir la porte officielle <ArrowRight size={14} />
            </a>
          </div>
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
          {[
            { label: 'Catégories', value: totalCategories, icon: <Hash size={15} className="text-gray-500" />, bg: 'bg-gray-50', border: 'border-gray-200', val: 'text-gray-900' },
            { label: 'Scoring complet', value: completeCount, icon: <CheckCircle2 size={15} className="text-green-500" />, bg: 'bg-green-50', border: 'border-green-200', val: 'text-green-700' },
            { label: 'Scoring partiel', value: incompleteCount, icon: <AlertTriangle size={15} className="text-amber-500" />, bg: 'bg-amber-50', border: 'border-amber-200', val: 'text-amber-700' },
            { label: 'Scoring manquant', value: missingCount, icon: <XCircle size={15} className="text-red-500" />, bg: 'bg-red-50', border: 'border-red-200', val: 'text-red-700' },
            { label: 'Publiés', value: publishedCount, icon: <Globe size={15} className="text-green-500" />, bg: 'bg-green-50', border: 'border-green-200', val: 'text-green-700' },
          ].map((kpi, i) => (
            <div key={i} className={`${kpi.bg} border ${kpi.border} rounded-xl p-3 flex items-center gap-3`}>
              <div className="flex-shrink-0">{kpi.icon}</div>
              <div>
                <div className={`text-xl font-bold ${kpi.val}`}>{kpi.value}</div>
                <div className="text-xs text-gray-500">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Readiness Banner */}
        {totalCategories > 0 && (
          <div className={`rounded-xl border mb-5 overflow-hidden ${
            allComplete
              ? 'bg-green-50 border-green-200'
              : hasBlockingIssues
              ? 'bg-red-50 border-red-200' :'bg-amber-50 border-amber-200'
          }`}>
            <div className={`flex items-center gap-3 px-4 py-3 ${
              allComplete ? 'text-green-800' : hasBlockingIssues ? 'text-red-800' : 'text-amber-800'
            }`}>
              {allComplete ? <CheckCircle2 size={18} /> : hasBlockingIssues ? <XCircle size={18} /> : <AlertTriangle size={18} />}
              <div className="flex-1">
                <div className="text-sm font-semibold">
                  {allComplete
                    ? `✅ Scoring complet — toutes les catégories sont prêtes pour publication`
                    : hasBlockingIssues
                    ? `🚫 Publication bloquée — ${missingCount + incompleteCount} catégorie(s) avec scoring incomplet ou manquant`
                    : `⚠️ Vérifiez le scoring avant publication`}
                </div>
                {hasBlockingIssues && (
                  <div className="text-xs mt-0.5 opacity-80">
                    {missingCount > 0 && `${missingCount} sans scoring`}
                    {missingCount > 0 && incompleteCount > 0 && ' · '}
                    {incompleteCount > 0 && `${incompleteCount} scoring partiel`}
                    {completeCount > 0 && ` · ${completeCount} complet(s)`}
                  </div>
                )}
              </div>
              {allComplete && publishedCount < totalCategories && (
                <button
                  onClick={() => setConfirmPublishAll(true)}
                  className="ml-auto flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white text-xs font-semibold rounded-lg hover:bg-green-700 transition-colors"
                >
                  <Send size={12} /> Publier maintenant
                </button>
              )}
              {hasBlockingIssues && (
                <button
                  onClick={() => setShowValidationModal(true)}
                  className="ml-auto flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 transition-colors"
                >
                  <AlertTriangle size={12} /> Voir les blocages
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-gray-200 rounded-xl p-1 mb-5 shadow-sm overflow-x-auto">
          {[
            { key: 'validation', label: 'Validation Scoring', icon: <CheckCircle2 size={14} /> },
            { key: 'podium',     label: 'Podiums & Médailles', icon: <Crown size={14} /> },
            { key: 'clubs',      label: 'Classement Clubs',    icon: <Building2 size={14} /> },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-green-600 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={28} className="animate-spin text-green-500" />
          </div>
        )}

        {!loading && !selectedCompId && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <Trophy size={36} className="text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">Sélectionnez une compétition pour commencer</p>
          </div>
        )}

        {!loading && selectedCompId && (
          <>
            {/* ── Tab: Validation Scoring ── */}
            {activeTab === 'validation' && (
              <div>
                {/* Filters */}
                <div className="flex flex-col sm:flex-row gap-3 mb-4">
                  <div className="relative flex-1">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher catégorie, discipline…"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-300 bg-white"
                    />
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {(['all', 'Kyorugi', 'Poomsae', 'Casse'] as const).map(d => (
                      <button
                        key={d}
                        onClick={() => setFilterDiscipline(d)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium border transition-all ${
                          filterDiscipline === d
                            ? d === 'all' ? 'bg-gray-800 text-white border-gray-800' : `${disciplineConfig[d]?.bg} ${disciplineConfig[d]?.color} ${disciplineConfig[d]?.border} font-semibold`
                            : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {d === 'all' ? 'Toutes' : disciplineConfig[d]?.label ?? d}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredValidations.length === 0 ? (
                  <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                    <Trophy size={36} className="text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 text-sm">Aucun résultat enregistré pour cette compétition</p>
                    <p className="text-gray-400 text-xs mt-1">Les résultats apparaîtront après la saisie via le module Post-Compétition ou l'interface Arbitre</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredValidations.map(v => (
                      <CategoryCard
                        key={v.categoryKey}
                        validation={v}
                        publicationAllowed={publicationAllowed}
                        onTogglePublish={handleTogglePublish}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Podiums & Médailles ── */}
            {activeTab === 'podium' && (
              <div>
                {podiumEntries.length === 0 ? (
                  <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                    <Crown size={36} className="text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 text-sm">Aucun podium disponible — attribuez des médailles dans les résultats</p>
                  </div>
                ) : (
                  <>
                    {/* Podium visual for top 3 overall */}
                    {(() => {
                      const gold   = podiumEntries.find(p => p.medal === 'gold');
                      const silver = podiumEntries.find(p => p.medal === 'silver');
                      const bronze = podiumEntries.find(p => p.medal === 'bronze');
                      return (
                        <div className="bg-white rounded-xl border border-gray-200 p-6 mb-5 shadow-sm">
                          <div className="flex items-center gap-2 mb-5">
                            <Crown size={18} className="text-yellow-500" />
                            <h2 className="font-semibold text-gray-900">Podium — Premiers Médaillés</h2>
                          </div>
                          <div className="flex items-end justify-center gap-4">
                            {/* Silver */}
                            {silver && (
                              <div className="flex flex-col items-center gap-2 flex-1 max-w-[160px]">
                                <div className="text-3xl">🥈</div>
                                <div className="text-center">
                                  <div className="font-semibold text-gray-900 text-sm">{silver.athlete_name}</div>
                                  <div className="text-xs text-gray-500">{silver.athlete_club}</div>
                                  <DisciplineTag discipline={silver.event_type} />
                                  <div className="text-xs text-gray-400 mt-1">{silver.category_name}</div>
                                </div>
                                <div className="w-full bg-slate-200 rounded-t-lg" style={{ height: '60px' }} />
                              </div>
                            )}
                            {/* Gold */}
                            {gold && (
                              <div className="flex flex-col items-center gap-2 flex-1 max-w-[160px]">
                                <div className="text-4xl">🥇</div>
                                <div className="text-center">
                                  <div className="font-bold text-gray-900 text-sm">{gold.athlete_name}</div>
                                  <div className="text-xs text-gray-500">{gold.athlete_club}</div>
                                  <DisciplineTag discipline={gold.event_type} />
                                  <div className="text-xs text-gray-400 mt-1">{gold.category_name}</div>
                                </div>
                                <div className="w-full bg-yellow-200 rounded-t-lg" style={{ height: '90px' }} />
                              </div>
                            )}
                            {/* Bronze */}
                            {bronze && (
                              <div className="flex flex-col items-center gap-2 flex-1 max-w-[160px]">
                                <div className="text-3xl">🥉</div>
                                <div className="text-center">
                                  <div className="font-semibold text-gray-900 text-sm">{bronze.athlete_name}</div>
                                  <div className="text-xs text-gray-500">{bronze.athlete_club}</div>
                                  <DisciplineTag discipline={bronze.event_type} />
                                  <div className="text-xs text-gray-400 mt-1">{bronze.category_name}</div>
                                </div>
                                <div className="w-full bg-orange-200 rounded-t-lg" style={{ height: '45px' }} />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Full medal table */}
                    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Medal size={17} className="text-yellow-500" />
                          <h2 className="font-semibold text-gray-900">Tableau Complet des Médaillés</h2>
                        </div>
                        <span className="text-xs text-gray-400">{podiumEntries.length} médailles</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-gray-50 border-b border-gray-100">
                              <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide w-28">Médaille</th>
                              <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                              <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                              <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Discipline</th>
                              <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Catégorie</th>
                            </tr>
                          </thead>
                          <tbody>
                            {podiumEntries.map((p, idx) => (
                              <tr key={idx} className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${idx % 2 === 0 ? '' : 'bg-gray-50/30'}`}>
                                <td className="px-5 py-3">
                                  <MedalBadge medal={p.medal} />
                                </td>
                                <td className="px-5 py-3 font-medium text-gray-900">{p.athlete_name}</td>
                                <td className="px-5 py-3 text-gray-600 text-sm">{p.athlete_club}</td>
                                <td className="px-5 py-3"><DisciplineTag discipline={p.event_type} /></td>
                                <td className="px-5 py-3 text-gray-700 text-sm">{p.category_name}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ── Tab: Club Standings ── */}
            {activeTab === 'clubs' && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 size={17} className="text-teal-600" />
                    <h2 className="font-semibold text-gray-900">Classement Général des Clubs</h2>
                  </div>
                  <span className="text-xs text-gray-400">{clubStandings.length} clubs</span>
                </div>
                {clubStandings.length === 0 ? (
                  <div className="p-12 text-center text-gray-400 text-sm">Aucun classement disponible</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">Rang</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-yellow-600 uppercase tracking-wide">🥇 Or</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">🥈 Argent</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-orange-600 uppercase tracking-wide">🥉 Bronze</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {clubStandings.map((club, idx) => (
                          <tr key={idx} className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${club.rank <= 3 ? 'bg-yellow-50/20' : ''}`}>
                            <td className="px-5 py-3">
                              <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                                club.rank === 1 ? 'bg-yellow-100 text-yellow-700' :
                                club.rank === 2 ? 'bg-slate-100 text-slate-600' :
                                club.rank === 3 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500'
                              }`}>{club.rank}</span>
                            </td>
                            <td className="px-5 py-3 font-semibold text-gray-900">{club.club_name}</td>
                            <td className="px-4 py-3 text-center font-bold text-yellow-600">{club.gold}</td>
                            <td className="px-4 py-3 text-center font-bold text-slate-500">{club.silver}</td>
                            <td className="px-4 py-3 text-center font-bold text-orange-600">{club.bronze}</td>
                            <td className="px-4 py-3 text-center">
                              <span className="font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded text-sm">{club.total_medals}</span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className="font-bold text-green-600 text-base">{club.total_points}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
