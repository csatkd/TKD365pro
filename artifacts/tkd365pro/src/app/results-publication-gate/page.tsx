'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, CheckCircle2, XCircle, AlertTriangle, Clock, Loader2, Shield, ChevronDown, ChevronUp, Search, Swords, Star, Zap, Building2, Globe, Send, CheckCheck, AlertCircle, FileText, BarChart2, Medal, Eye, ClipboardCheck, Hash, ArrowRight, BadgeCheck, Stamp, BookOpen, TrendingUp, Award, Mail, MailCheck, MailX, RefreshCw, PenLine } from 'lucide-react';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useAuth } from '@/contexts/AuthContext';
import RankingReconciliation from './RankingReconciliation';
import PostPublicationReview from './PostPublicationReview';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse' | 'all';
type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'under_review';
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

interface FinalResult {
  id: string;
  competition_id: string;
  registration_id?: string | null;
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
  hasWinner: boolean;
  hasPodium: boolean;
  isComplete: boolean;
  results: FinalResult[];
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

interface DirectorDecision {
  competition_id: string;
  status: ApprovalStatus;
  director_notes: string;
  decided_at: string;
  decided_by: string;
  signature_hash: string | null;
}

interface CertificateDeliveryEntry {
  athleteName: string;
  status: 'sent' | 'failed' | 'skipped';
  resendEmailId?: string;
  error?: string;
}

interface CertificateDeliveryResult {
  sent: number;
  failed: number;
  skipped: number;
  total: number;
  results: CertificateDeliveryEntry[];
}

// ─── Config ───────────────────────────────────────────────────────────────────

const DISCIPLINE_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={12} /> },
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={12} /> },
  Poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={12} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={12} /> },
  Casse:    { label: 'Casse',    color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
  Cassé:   { label: 'Casse',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
  casse:   { label: 'Casse',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
};

const MEDAL_CONFIG: Record<MedalType, { label: string; emoji: string; bg: string; border: string; text: string; badge: string }> = {
  gold:   { label: 'Or',     emoji: '🥇', bg: 'bg-yellow-50',  border: 'border-yellow-300', text: 'text-yellow-700',  badge: 'bg-yellow-100 text-yellow-800' },
  silver: { label: 'Argent', emoji: '🥈', bg: 'bg-slate-50',   border: 'border-slate-300',  text: 'text-slate-600',   badge: 'bg-slate-100 text-slate-700' },
  bronze: { label: 'Bronze', emoji: '🥉', bg: 'bg-orange-50',  border: 'border-orange-300', text: 'text-orange-700',  badge: 'bg-orange-100 text-orange-800' },
};

const APPROVAL_CONFIG: Record<ApprovalStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  pending:      { label: 'En attente',    color: 'text-slate-600',  bg: 'bg-slate-50',   border: 'border-slate-200',  icon: <Clock size={14} /> },
  under_review: { label: 'En révision',   color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200',  icon: <Eye size={14} /> },
  approved:     { label: 'Approuvé',      color: 'text-emerald-700',bg: 'bg-emerald-50', border: 'border-emerald-200',icon: <CheckCircle2 size={14} /> },
  rejected:     { label: 'Rejeté',        color: 'text-red-700',    bg: 'bg-red-50',     border: 'border-red-200',    icon: <XCircle size={14} /> },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildCategoryValidations(results: FinalResult[]): CategoryValidation[] {
  const map: Record<string, FinalResult[]> = {};
  results.forEach(r => {
    const key = `${r.event_type}__${r.category_name}`;
    if (!map[key]) map[key] = [];
    map[key].push(r);
  });
  return Object.entries(map).map(([key, catResults]) => {
    const withMedal = catResults.filter(r => r.medal).length;
    const hasWinner = catResults.some(r => r.medal === 'gold');
    const hasPodium = withMedal >= 2;
    const isComplete = hasWinner && withMedal >= 1;
    return {
      categoryKey: key,
      category_name: catResults[0].category_name,
      event_type: catResults[0].event_type,
      totalAthletes: catResults.length,
      withMedal,
      hasWinner,
      hasPodium,
      isComplete,
      results: catResults.sort((a, b) => a.final_rank - b.final_rank),
    };
  });
}

function computeClubStandings(results: FinalResult[]): ClubStanding[] {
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

// ─── Sub-components ───────────────────────────────────────────────────────────

function DisciplineTag({ discipline }: { discipline: string }) {
  const d = DISCIPLINE_CONFIG[discipline] ?? DISCIPLINE_CONFIG['Kyorugi'];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${d.bg} ${d.color} ${d.border}`}>
      {d.icon} {d.label}
    </span>
  );
}

function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  const cfg = APPROVAL_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function CategoryRow({ cat, expanded, onToggle }: { cat: CategoryValidation; expanded: boolean; onToggle: () => void }) {
  return (
    <div className={`border rounded-xl overflow-hidden transition-all ${cat.isComplete ? 'border-gray-200' : 'border-amber-200 bg-amber-50/30'}`}>
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-4 py-3 bg-white hover:bg-gray-50 transition-colors text-left"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {expanded ? <ChevronUp size={14} className="text-gray-400 shrink-0" /> : <ChevronDown size={14} className="text-gray-400 shrink-0" />}
          <DisciplineTag discipline={cat.event_type} />
          <span className="font-semibold text-gray-800 text-sm truncate">{cat.category_name}</span>
          <span className="text-xs text-gray-400 shrink-0">{cat.totalAthletes} athlète(s)</span>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          {cat.isComplete ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 size={11} /> Complet
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
              <AlertTriangle size={11} /> Incomplet
            </span>
          )}
          <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-lg">
            {cat.withMedal}/{cat.totalAthletes} médailles
          </span>
        </div>
      </button>
      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50/50">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-500 border-b border-gray-100">
                  <th className="text-left px-4 py-2 font-medium">Rang</th>
                  <th className="text-left px-4 py-2 font-medium">Athlète</th>
                  <th className="text-left px-4 py-2 font-medium">Club</th>
                  <th className="text-left px-4 py-2 font-medium">Médaille</th>
                  <th className="text-right px-4 py-2 font-medium">Score</th>
                </tr>
              </thead>
              <tbody>
                {cat.results.map((r, i) => (
                  <tr key={r.id ?? i} className="border-b border-gray-100 last:border-0 hover:bg-white transition-colors">
                    <td className="px-4 py-2.5">
                      <div className="w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold bg-gray-100 text-gray-600">
                        {r.final_rank}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-gray-800">{r.athlete_name}</td>
                    <td className="px-4 py-2.5 text-gray-500 text-xs">{r.athlete_club || '—'}</td>
                    <td className="px-4 py-2.5">
                      {r.medal ? (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${MEDAL_CONFIG[r.medal].bg} ${MEDAL_CONFIG[r.medal].text} ${MEDAL_CONFIG[r.medal].border}`}>
                          {MEDAL_CONFIG[r.medal].emoji} {MEDAL_CONFIG[r.medal].label}
                        </span>
                      ) : <span className="text-gray-400 text-xs">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-gray-600">
                      {r.total_score != null ? r.total_score.toFixed(2) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ResultsPublicationGatePage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { user, profile, isSuperAdmin } = useAuth();
  const canReconcileRanking = profile?.isActive === true && (isSuperAdmin || (profile.role === 'federation' && !profile.isIndependentOrganizer));

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [results, setResults] = useState<FinalResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [federalRankingSnapshotted, setFederalRankingSnapshotted] = useState(false);
  const [clubRankingsComputed, setClubRankingsComputed] = useState(false);
  const [rankingRetryLoading, setRankingRetryLoading] = useState(false);
  const [clubRankingRetryLoading, setClubRankingRetryLoading] = useState(false);
  const [requestedSelectionApplied, setRequestedSelectionApplied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [activeTab, setActiveTab] = useState<'categories' | 'rankings' | 'decision' | 'certificates'>('categories');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [decision, setDecision] = useState<ApprovalStatus>('pending');
  const [directorNotes, setDirectorNotes] = useState('');
  const [existingDecision, setExistingDecision] = useState<DirectorDecision | null>(null);
  const [publishLoading, setPublishLoading] = useState(false);
  const [certLoading, setCertLoading] = useState(false);
  const [certResult, setCertResult] = useState<CertificateDeliveryResult | null>(null);
  const [deliveryLog, setDeliveryLog] = useState<Array<{
    id: string;
    athlete_name: string;
    athlete_email: string | null;
    category_name: string;
    event_type: string;
    medal: string | null;
    final_rank: number;
    email_status: string;
    sent_at: string | null;
    error_message: string | null;
    queued_at: string;
  }>>([]);
  const [logLoading, setLogLoading] = useState(false);
  const workflowGuard = useWorkflowGuard(selectedComp, ['enrollment', 'validation', 'draws', 'tatami', 'scoring']);

  // ── Fetch competitions awaiting publication or already published ─────────
  const fetchCompetitions = useCallback(async () => {
    const { data: completedCompetitions, error: competitionError } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, venue, status, comp_type')
      .eq('status', 'terminée')
      .order('date_start', { ascending: false });
    if (competitionError) {
      setCompetitions([]);
      addToast(`Impossible de charger les compétitions : ${competitionError.message}`, 'error');
      return;
    }
    if (!completedCompetitions?.length) {
      setCompetitions([]);
      return;
    }

    const { data: workflowStates, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('competition_id, phase')
      .in('competition_id', completedCompetitions.map((competition: Competition) => competition.id));
    if (workflowError) {
      setCompetitions([]);
      addToast(`Impossible de charger les phases du cycle : ${workflowError.message}`, 'error');
      return;
    }

    const publicationPhaseIds = new Set<string>(
      (workflowStates ?? [])
        .filter((state: { phase: string; competition_id: string }) => state.phase === 'results' || state.phase === 'published')
        .map((state: { phase: string; competition_id: string }) => state.competition_id)
    );
    setCompetitions(completedCompetitions.filter((competition: Competition) => publicationPhaseIds.has(competition.id)));
  }, [supabase, addToast]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  useEffect(() => {
    if (requestedSelectionApplied) return;
    const requestedCompetitionId = new URLSearchParams(window.location.search).get('competition_id');
    if (requestedCompetitionId && competitions.some((competition) => competition.id === requestedCompetitionId)) {
      setSelectedComp(requestedCompetitionId);
      setRequestedSelectionApplied(true);
    }
  }, [competitions, requestedSelectionApplied]);

  // ── Fetch results for selected competition ────────────────────────────────
  const fetchResults = useCallback(async (compId: string) => {
    setLoading(true);
    setWorkflowPhase(null);
    setFederalRankingSnapshotted(false);
    setClubRankingsComputed(false);
    setResults([]);
    setActiveComp(null);
    try {
      const [resultsRes, poomsaeResultsRes, casseResultsRes, compRes] = await Promise.all([
        supabase
          .from('competition_final_results')
          .select('id, competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score, notes')
          .eq('competition_id', compId)
          .order('final_rank', { ascending: true }),
        supabase
          .from('poomsae_final_results')
          .select('id, competition_id, category_name, athlete_name, athlete_club, final_rank, medal, total_score, notes')
          .eq('competition_id', compId)
          .order('final_rank', { ascending: true }),
        supabase
          .from('casse_final_results')
          .select('id, competition_id, registration_id, category_name, athlete_name, athlete_club, final_rank, medal, total_score, notes')
          .eq('competition_id', compId)
          .order('final_rank', { ascending: true }),
        supabase
          .from('competitions')
          .select('id, name, date_start, city, venue, status, comp_type')
          .eq('id', compId)
          .single(),
      ]);
      const resultsError = resultsRes.error || poomsaeResultsRes.error || casseResultsRes.error;
      if (resultsError) {
        setResults([]);
        addToast(`Impossible de charger les résultats : ${resultsError.message}`, 'error');
      } else {
        const genericResults = (resultsRes.data ?? []).filter(
          (result: FinalResult) => result.event_type?.toLowerCase() !== 'poomsae',
        );
        const poomsaeResults = (poomsaeResultsRes.data ?? []).map((result: any) => ({
          ...result,
          id: `poomsae-${result.id}`,
          event_type: 'Poomsae',
        }));
        const casseResults = (casseResultsRes.data ?? []).map((result: any) => ({
          ...result,
          id: `casse-${result.id}`,
          event_type: 'Casse',
        }));
        setResults([...genericResults, ...poomsaeResults, ...casseResults]);
      }
      if (compRes.data) setActiveComp(compRes.data);
      const { data: workflowState, error: workflowError } = await supabase
        .from('competition_workflow_states')
        .select('phase, federal_ranking_snapshotted')
        .eq('competition_id', compId)
        .maybeSingle();
      if (workflowError) {
        setWorkflowPhase(null);
        setFederalRankingSnapshotted(false);
        addToast(`Impossible de vérifier la phase du cycle : ${workflowError.message}`, 'error');
      } else {
        setWorkflowPhase(workflowState?.phase ?? null);
        setFederalRankingSnapshotted(workflowState?.federal_ranking_snapshotted === true);
      }
      const { data: clubRankingAudit, error: clubRankingAuditError } = await supabase
        .from('competition_workflow_audit_log')
        .select('id')
        .eq('competition_id', compId)
        .contains('metadata', { action: 'compute_club_rankings' })
        .limit(1);
      if (clubRankingAuditError) {
        setClubRankingsComputed(false);
        addToast(`Impossible de vérifier le calcul du classement des clubs : ${clubRankingAuditError.message}`, 'error');
      } else {
        setClubRankingsComputed((clubRankingAudit ?? []).length > 0);
      }

      // The director's signature is the approval gate for the final workflow transition.
      const { data: approvalData, error: approvalError } = await supabase
        .from('director_results_approvals')
        .select('*')
        .eq('competition_id', compId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (approvalError) {
        setExistingDecision(null);
        setDecision('pending');
        setDirectorNotes('');
        addToast(`Impossible de vérifier la signature du directeur : ${approvalError.message}`, 'error');
      } else if (approvalData) {
        const status = approvalData.approval_status === 'signed' || approvalData.approval_status === 'published'
          ? 'approved'
          : approvalData.approval_status === 'rejected'
            ? 'rejected'
            : approvalData.approval_status === 'under_review'
              ? 'under_review'
              : 'pending';
        setExistingDecision({
          competition_id: compId,
          status,
          director_notes: approvalData.director_notes ?? '',
          decided_at: approvalData.signed_at ?? approvalData.review_started_at ?? approvalData.created_at ?? '',
          decided_by: approvalData.signed_by ?? approvalData.published_by ?? 'Directeur',
          signature_hash: approvalData.signature_hash ?? null,
        });
        setDecision(status);
        setDirectorNotes(approvalData.director_notes ?? '');
      } else {
        setExistingDecision(null);
        setDecision('pending');
        setDirectorNotes('');
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, addToast]);

  useEffect(() => {
    if (selectedComp) fetchResults(selectedComp);
    else {
      setResults([]);
      setActiveComp(null);
      setExistingDecision(null);
      setWorkflowPhase(null);
      setFederalRankingSnapshotted(false);
      setClubRankingsComputed(false);
      setDecision('pending');
      setDirectorNotes('');
      setCertResult(null);
    }
  }, [selectedComp, fetchResults]);

  // ── Fetch delivery log for selected competition ───────────────────────────
  const fetchDeliveryLog = useCallback(async (compId: string) => {
    setLogLoading(true);
    try {
      const { data } = await supabase
        .from('competition_certificate_delivery_log')
        .select('id, athlete_name, athlete_email, category_name, event_type, medal, final_rank, email_status, sent_at, error_message, queued_at')
        .eq('competition_id', compId)
        .order('queued_at', { ascending: false });
      if (data) setDeliveryLog(data);
    } finally {
      setLogLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (selectedComp) fetchDeliveryLog(selectedComp);
    else setDeliveryLog([]);
  }, [selectedComp, fetchDeliveryLog]);

  // ── Derived data ──────────────────────────────────────────────────────────
  const categories = useMemo(() => buildCategoryValidations(results), [results]);
  const clubStandings = useMemo(() => computeClubStandings(results), [results]);

  const filteredCategories = useMemo(() => {
    let cats = categories;
    if (disciplineFilter !== 'all') {
      cats = cats.filter(c => c.event_type.toLowerCase() === disciplineFilter.toLowerCase());
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      cats = cats.filter(c => c.category_name.toLowerCase().includes(q));
    }
    return cats;
  }, [categories, disciplineFilter, searchQuery]);

  const stats = useMemo(() => {
    const totalCategories = categories.length;
    const completeCategories = categories.filter(c => c.isComplete).length;
    const incompleteCategories = totalCategories - completeCategories;
    const totalAthletes = results.length;
    const totalMedals = results.filter(r => r.medal).length;
    const allComplete = totalCategories > 0 && incompleteCategories === 0;
    return { totalCategories, completeCategories, incompleteCategories, totalAthletes, totalMedals, allComplete };
  }, [categories, results]);

  const canApprove = stats.allComplete && stats.totalCategories > 0 && clubRankingsComputed;

  // ── Toggle category expand ────────────────────────────────────────────────
  const toggleCategory = (key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  // ── Trigger certificate generation & email delivery ───────────────────────
  const handleGenerateCertificates = useCallback(async (afterPublication = false) => {
    if (!selectedComp || !activeComp) return;
    if (workflowPhase !== 'published' && !afterPublication) {
      addToast('Les certificats ne peuvent être envoyés qu’après la publication officielle.', 'error');
      return;
    }
    setCertLoading(true);
    setCertResult(null);
    try {
      // Build athlete list from results (all athletes with a medal or rank)
      const athletes = results.map(r => ({
        registrationId: r.registration_id,
        athleteName: r.athlete_name,
        athleteEmail: undefined as string | undefined, // email not in final_results; will be skipped if missing
        athleteClub: r.athlete_club,
        categoryName: r.category_name,
        eventType: r.event_type,
        medal: r.medal,
        finalRank: r.final_rank,
        totalScore: r.total_score,
      }));

      // Try to enrich with emails from athlete_competition_entries or user_profiles
      const enrichedAthletes = await Promise.all(
        athletes.map(async (a) => {
          if (a.registrationId) {
            const { data: registration } = await supabase
              .from('poomsae_registrations')
              .select('submitted_by')
              .eq('id', a.registrationId)
              .maybeSingle();
            if (registration?.submitted_by) {
              const { data: profileData } = await supabase
                .from('user_profiles')
                .select('email')
                .eq('id', registration.submitted_by)
                .maybeSingle();
              if (profileData?.email) return { ...a, athleteEmail: profileData.email };
            }
          }

          // Look up email by athlete name in athlete_competition_entries
          const { data: entryData } = await supabase
            .from('athlete_competition_entries')
            .select('user_id:submitted_by_user_id, athlete:athletes!athlete_competition_entries_athlete_id_fkey!inner(name)')
            .eq('competition_id', selectedComp)
            .eq('athlete.name', a.athleteName)
            .limit(1)
            .maybeSingle();

          // Look up email via user_profiles
          if (entryData?.user_id) {
            const { data: profileData } = await supabase
              .from('user_profiles')
              .select('email')
              .eq('id', entryData.user_id)
              .maybeSingle();
            if (profileData?.email) {
              return { ...a, athleteEmail: profileData.email };
            }
          }

          return a;
        })
      );

      const res = await fetch('/api/email/competition-certificates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitionId: selectedComp,
          competitionName: activeComp.name,
          competitionDate: activeComp.date_start,
          competitionCity: activeComp.city ?? activeComp.venue ?? '',
          approvedBy: 'Directeur de Compétition',
          athletes: enrichedAthletes,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erreur de génération');

      setCertResult(data);
      await fetchDeliveryLog(selectedComp);

      addToast(
        `Certificats : ${data.sent} envoyé(s), ${data.failed} échec(s), ${data.skipped} sans email`,
        data.failed > 0 ? 'warning' : 'success'
      );
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur lors de la génération des certificats', 'error');
    } finally {
      setCertLoading(false);
    }
  }, [selectedComp, activeComp, results, supabase, fetchDeliveryLog, addToast, workflowPhase]);

  // ── Trigger workflow transition to published ──────────────────────────────
  const handlePublish = async () => {
    if (!selectedComp || decision !== 'approved' || !existingDecision?.signature_hash) {
      addToast('La signature du directeur est requise avant la publication.', 'error');
      return;
    }
    if (workflowPhase !== 'results') {
      addToast('Cette compétition n’est pas en phase Résultats.', 'error');
      return;
    }
    if (!canApprove || !workflowGuard.isUnlocked) {
      addToast('Les résultats ne sont pas complets ou les étapes précédentes du cycle restent bloquées.', 'error');
      return;
    }

    setPublishLoading(true);
    try {
      // The workflow API is the source of truth for official publication.
      const res = await fetch('/api/competition/workflow-transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: selectedComp,
          target_phase: 'published',
          notes: directorNotes || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success !== true || data?.to_phase !== 'published') {
        if (res.status === 409) {
          await Promise.allSettled([
            fetchResults(selectedComp),
            fetchCompetitions(),
            workflowGuard.refresh(),
          ]);
          if (data?.code === 'LIVE_SCORE_CONFLICT') {
            throw new Error('Un score Kyorugi a été enregistré au même moment. La publication est bloquée; vérifiez les combats et rechargez le contrôle avant de réessayer.');
          }
        }
        throw new Error(data?.error ?? data?.message ?? 'La transition officielle vers « Publié » a échoué.');
      }

      // These competitions are already in status "terminée"; the workflow phase
      // is the canonical publication state, so do not write that status again.
      setWorkflowPhase('published');
      setFederalRankingSnapshotted(!data?.federal_rankings?.error);
      if (deliveryLog.length === 0 && results.length > 0) {
        await handleGenerateCertificates(true);
      }

      const warnings = [
        data?.federal_rankings?.error ? 'classement fédéral non mis à jour' : null,
        data?.club_rankings?.error ? 'classement des clubs non mis à jour' : null,
        data?.workflow_notify?.error ? 'notifications de transition non envoyées' : null,
        data?.email_dispatch?.error || data?.email_dispatch?.failed > 0 ? 'e-mails de transition à vérifier' : null,
      ].filter(Boolean);
      addToast(
        warnings.length
          ? `Publication officielle effectuée; vérifiez aussi : ${warnings.join(', ')}.`
          : 'Résultats publiés officiellement — phase du cycle mise à jour.',
        warnings.length ? 'warning' : 'success'
      );
      await fetchCompetitions();
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur de publication', 'error');
    } finally {
      setPublishLoading(false);
    }
  };

  const handleRetryFederalRankings = async () => {
    if (!selectedComp || workflowPhase !== 'published' || rankingRetryLoading) return;
    setRankingRetryLoading(true);
    try {
      const res = await fetch('/api/competition/compute-federal-rankings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competition_id: selectedComp }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success !== true) {
        throw new Error(data?.error ?? 'Le classement fédéral n’a pas été calculé.');
      }
      setFederalRankingSnapshotted(true);
      await fetchResults(selectedComp);
      addToast(data.skipped
        ? 'Le classement fédéral était déjà calculé.'
        : 'Le classement fédéral a été recalculé.',
      'success');
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur lors du calcul fédéral', 'error');
    } finally {
      setRankingRetryLoading(false);
    }
  };

  const handleRetryClubRankings = async () => {
    if (!selectedComp || workflowPhase !== 'results' || clubRankingRetryLoading) return;
    setClubRankingRetryLoading(true);
    try {
      const res = await fetch('/api/competition/compute-club-rankings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competition_id: selectedComp }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success !== true) {
        throw new Error(data?.error ?? 'Le classement des clubs n’a pas été calculé.');
      }
      setClubRankingsComputed(true);
      await fetchResults(selectedComp);
      addToast('Le classement des clubs a été calculé.', 'success');
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur lors du calcul des clubs', 'error');
    } finally {
      setClubRankingRetryLoading(false);
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────
  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-600 flex items-center justify-center shrink-0 shadow-lg">
              <Stamp className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h1 className="text-2xl font-bold text-gray-900">Porte de Publication Officielle</h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  <Shield size={11} /> Porte fédérale · ligue
                </span>
              </div>
              <p className="text-sm text-gray-500 max-w-2xl">
                Vérification des résultats finalisés et transition officielle vers l'état <strong>Publié</strong> après la signature du directeur. Les certificats sont générés après la transition.
              </p>
            </div>
          </div>
        </div>

        {/* ── Competition selector ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 mb-6">
          <div className="flex items-center gap-3 mb-4">
            <Trophy className="w-5 h-5 text-amber-600" />
            <h2 className="font-semibold text-gray-800">Sélectionner une compétition</h2>
            <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
              Phase: {workflowPhase === 'published' ? 'Publié' : 'Résultats'}
            </span>
          </div>
          {competitions.length === 0 ? (
            <div className="flex items-center gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
              <AlertCircle className="w-5 h-5 text-slate-400 shrink-0" />
              <p className="text-sm text-slate-600">Aucune compétition en phase <strong>Résultats</strong> ou déjà <strong>Publiée</strong> n’est disponible.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {competitions.map(comp => (
                <button
                  key={comp.id}
                  onClick={() => setSelectedComp(comp.id)}
                  className={`text-left p-4 rounded-xl border-2 transition-all ${
                    selectedComp === comp.id
                      ? 'border-slate-700 bg-slate-50 shadow-md'
                      : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-800 text-sm truncate">{comp.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {new Date(comp.date_start).toLocaleDateString('fr-FR')}
                        {comp.city ? ` · ${comp.city}` : ''}
                      </p>
                    </div>
                    {selectedComp === comp.id && (
                      <CheckCircle2 className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                    )}
                  </div>
                  {comp.comp_type && (
                    <span className="mt-2 inline-block text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{comp.comp_type}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Workflow guard — results publication requires scoring phase completed ── */}
        {selectedComp && workflowPhase !== 'published' && !workflowGuard.loading && !workflowGuard.isUnlocked && (
          <WorkflowBlockedBanner
            missingSteps={workflowGuard.missingSteps}
            missingStepLabels={workflowGuard.missingStepLabels}
            onRefresh={workflowGuard.refresh}
            refreshing={workflowGuard.loading}
          />
        )}

        {/* ── Main content ── */}
        {selectedComp && (workflowPhase === 'published' || workflowGuard.isUnlocked) && (
          <>
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-slate-400 animate-spin" />
              </div>
            ) : (
              <>
                {/* ── Stats bar ── */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                  {[
                    { label: 'Catégories totales', value: stats.totalCategories, icon: <Hash size={16} />, color: 'text-slate-700', bg: 'bg-slate-50', border: 'border-slate-200' },
                    { label: 'Catégories complètes', value: stats.completeCategories, icon: <CheckCircle2 size={16} />, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                    { label: 'Catégories incomplètes', value: stats.incompleteCategories, icon: <AlertTriangle size={16} />, color: stats.incompleteCategories > 0 ? 'text-amber-700' : 'text-gray-400', bg: stats.incompleteCategories > 0 ? 'bg-amber-50' : 'bg-gray-50', border: stats.incompleteCategories > 0 ? 'border-amber-200' : 'border-gray-200' },
                    { label: 'Médailles attribuées', value: stats.totalMedals, icon: <Medal size={16} />, color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-200' },
                  ].map((s, i) => (
                    <div key={i} className={`rounded-xl border p-4 ${s.bg} ${s.border}`}>
                      <div className={`flex items-center gap-2 mb-1 ${s.color}`}>
                        {s.icon}
                        <span className="text-xs font-medium">{s.label}</span>
                      </div>
                      <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                    </div>
                  ))}
                </div>

                {/* ── Readiness banner ── */}
                {stats.totalCategories > 0 && (
                  <div className={`flex items-center gap-3 p-4 rounded-xl border mb-6 ${
                    stats.allComplete
                      ? 'bg-emerald-50 border-emerald-200' :'bg-amber-50 border-amber-200'
                  }`}>
                    {stats.allComplete ? (
                      <CheckCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                    )}
                    <div>
                      <p className={`text-sm font-semibold ${stats.allComplete ? 'text-emerald-800' : 'text-amber-800'}`}>
                        {stats.allComplete
                          ? 'Tous les résultats sont complets — approbation possible'
                          : `${stats.incompleteCategories} catégorie(s) incomplète(s) — révision requise avant approbation`}
                      </p>
                      {!stats.allComplete && (
                        <p className="text-xs text-amber-700 mt-0.5">
                          Vérifiez que chaque catégorie dispose d'au moins un médaillé or avant d'approuver la publication.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Tabs ── */}
                <div className="flex flex-wrap gap-1 bg-gray-100 rounded-xl p-1 mb-6 w-fit">
                  {([
                    { key: 'categories',   label: 'Résultats par catégorie', icon: <ClipboardCheck size={14} /> },
                    { key: 'rankings',     label: 'Classement clubs',        icon: <BarChart2 size={14} /> },
                    { key: 'decision',     label: 'Décision directeur',      icon: <Stamp size={14} /> },
                    { key: 'certificates', label: 'Certificats & Emails',    icon: <Mail size={14} /> },
                  ] as const).map(tab => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        activeTab === tab.key
                          ? 'bg-white text-slate-800 shadow-sm'
                          : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      {tab.icon} {tab.label}
                      {tab.key === 'certificates' && deliveryLog.length > 0 && (
                        <span className="ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold bg-slate-200 text-slate-700">
                          {deliveryLog.length}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                {/* ── Tab: Categories ── */}
                {activeTab === 'categories' && (
                  <div className="space-y-4">
                    {/* Filters */}
                    <div className="flex flex-wrap gap-3">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          type="text"
                          placeholder="Rechercher une catégorie..."
                          value={searchQuery}
                          onChange={e => setSearchQuery(e.target.value)}
                          className="pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-300 w-64"
                        />
                      </div>
                      <div className="flex gap-1 bg-white border border-gray-200 rounded-xl p-1">
                        {(['all', 'Kyorugi', 'Poomsae', 'Casse'] as const).map(d => (
                          <button
                            key={d}
                            onClick={() => setDisciplineFilter(d)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                              disciplineFilter === d
                                ? 'bg-slate-700 text-white shadow-sm'
                                : 'text-gray-500 hover:text-gray-700'
                            }`}
                          >
                            {d === 'all' ? 'Toutes' : d}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() => setExpandedCategories(prev => prev.size > 0 ? new Set() : new Set(filteredCategories.map(c => c.categoryKey)))}
                        className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors"
                      >
                        {expandedCategories.size > 0 ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        {expandedCategories.size > 0 ? 'Tout réduire' : 'Tout développer'}
                      </button>
                    </div>

                    {filteredCategories.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucune catégorie trouvée</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredCategories.map(cat => (
                          <CategoryRow
                            key={cat.categoryKey}
                            cat={cat}
                            expanded={expandedCategories.has(cat.categoryKey)}
                            onToggle={() => toggleCategory(cat.categoryKey)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Tab: Club Rankings ── */}
                {activeTab === 'rankings' && (
                  <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
                      <TrendingUp className="w-5 h-5 text-slate-600" />
                      <h3 className="font-semibold text-gray-800">Classement agrégé des clubs</h3>
                      <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">{clubStandings.length} club(s)</span>
                    </div>
                    {clubStandings.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <Building2 className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucun classement disponible</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-xs text-gray-500 bg-gray-50 border-b border-gray-100">
                              <th className="text-left px-5 py-3 font-medium">Rang</th>
                              <th className="text-left px-5 py-3 font-medium">Club</th>
                              <th className="text-center px-4 py-3 font-medium">🥇 Or</th>
                              <th className="text-center px-4 py-3 font-medium">🥈 Argent</th>
                              <th className="text-center px-4 py-3 font-medium">🥉 Bronze</th>
                              <th className="text-center px-4 py-3 font-medium">Total médailles</th>
                              <th className="text-right px-5 py-3 font-medium">Points</th>
                            </tr>
                          </thead>
                          <tbody>
                            {clubStandings.map((club, i) => (
                              <tr key={club.club_name} className={`border-b border-gray-100 last:border-0 hover:bg-gray-50 transition-colors ${i < 3 ? 'bg-gradient-to-r from-yellow-50/30 to-transparent' : ''}`}>
                                <td className="px-5 py-3">
                                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                                    club.rank === 1 ? 'bg-yellow-100 text-yellow-700 border-2 border-yellow-300' :
                                    club.rank === 2 ? 'bg-slate-100 text-slate-600 border-2 border-slate-300' :
                                    club.rank === 3 ? 'bg-orange-100 text-orange-700 border-2 border-orange-300': 'bg-gray-100 text-gray-600'
                                  }`}>
                                    {club.rank}
                                  </div>
                                </td>
                                <td className="px-5 py-3 font-semibold text-gray-800">{club.club_name}</td>
                                <td className="px-4 py-3 text-center font-bold text-yellow-700">{club.gold || '—'}</td>
                                <td className="px-4 py-3 text-center font-bold text-slate-600">{club.silver || '—'}</td>
                                <td className="px-4 py-3 text-center font-bold text-orange-700">{club.bronze || '—'}</td>
                                <td className="px-4 py-3 text-center">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700">
                                    <Award size={11} /> {club.total_medals}
                                  </span>
                                </td>
                                <td className="px-5 py-3 text-right font-bold text-slate-700">{club.total_points} pts</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Tab: Director Decision ── */}
                {activeTab === 'decision' && (
                  <div className="space-y-5">
                    {/* Authority notice */}
                    <div className="flex items-start gap-4 p-5 bg-slate-50 border border-slate-200 rounded-2xl">
                      <div className="w-10 h-10 rounded-xl bg-slate-700 flex items-center justify-center shrink-0">
                        <Shield className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <p className="font-semibold text-slate-800 text-sm mb-1">Autorité du Directeur de Compétition</p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Le directeur vérifie les résultats et les signe dans son parcours dédié. Cette porte n'effectue la transition vers <strong>Publié</strong> qu'après cette signature et la vérification des catégories.
                        </p>
                      </div>
                    </div>

                    {/* Existing decision display */}
                    {existingDecision && (
                      <div className={`flex items-start gap-3 p-4 rounded-xl border ${APPROVAL_CONFIG[existingDecision.status].bg} ${APPROVAL_CONFIG[existingDecision.status].border}`}>
                        <div className={APPROVAL_CONFIG[existingDecision.status].color}>
                          {APPROVAL_CONFIG[existingDecision.status].icon}
                        </div>
                        <div>
                          <p className={`text-sm font-semibold ${APPROVAL_CONFIG[existingDecision.status].color}`}>
                            Décision enregistrée : {APPROVAL_CONFIG[existingDecision.status].label}
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {existingDecision.decided_at ? new Date(existingDecision.decided_at).toLocaleString('fr-FR') : 'Date de signature inconnue'} · {existingDecision.decided_by}
                          </p>
                          {existingDecision.signature_hash && (
                            <p className="text-xs text-gray-600 mt-1">Signature : <code className="font-mono">{existingDecision.signature_hash}</code></p>
                          )}
                          {existingDecision.director_notes && (
                            <p className="text-xs text-gray-600 mt-1 italic">"{existingDecision.director_notes}"</p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Validation checklist */}
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                      <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                        <ClipboardCheck className="w-5 h-5 text-slate-600" />
                        Liste de vérification avant publication
                      </h3>
                      <div className="space-y-3">
                        {[
                          { label: 'Toutes les catégories ont un vainqueur', passed: categories.every(c => c.hasWinner), blocking: true },
                          { label: 'Toutes les catégories ont un podium complet', passed: categories.every(c => c.hasPodium), blocking: false },
                          { label: 'Aucune catégorie sans résultats', passed: categories.every(c => c.withMedal > 0), blocking: true },
                          { label: 'Calcul du classement des clubs réussi', passed: clubRankingsComputed, blocking: true },
                          { label: 'Au moins une catégorie de résultats', passed: stats.totalCategories > 0, blocking: true },
                        ].map((check, i) => (
                          <div key={i} className={`flex items-center gap-3 p-3 rounded-xl border ${
                            check.passed ? 'bg-emerald-50 border-emerald-200' : check.blocking ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'
                          }`}>
                            {check.passed
                              ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              : check.blocking
                              ? <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                              : <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            }
                            <span className={`text-sm font-medium ${
                              check.passed ? 'text-emerald-800' : check.blocking ? 'text-red-800' : 'text-amber-800'
                            }`}>
                              {check.label}
                            </span>
                            {check.blocking && !check.passed && (
                              <span className="ml-auto text-xs font-semibold text-red-600 bg-red-100 px-2 py-0.5 rounded-full">Bloquant</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {workflowPhase === 'results' && !clubRankingsComputed && (
                      <div className="flex flex-wrap items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                        <p className="text-sm text-amber-800 flex-1">
                          Le calcul du classement des clubs est requis avant la publication officielle.
                        </p>
                        <button
                          onClick={handleRetryClubRankings}
                          disabled={clubRankingRetryLoading}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-amber-700 text-white hover:bg-amber-800 disabled:opacity-50"
                        >
                          {clubRankingRetryLoading
                            ? <Loader2 size={14} className="animate-spin" />
                            : <RefreshCw size={14} />
                          }
                          Calculer le classement des clubs
                        </button>
                      </div>
                    )}

                    {/* Director approval source */}
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                      <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                        <BadgeCheck className="w-5 h-5 text-slate-600" />
                        Signature et décision du directeur
                      </h3>
                      <p className="text-sm text-gray-600 mb-4">
                        {decision === 'approved' && existingDecision?.signature_hash
                          ? workflowPhase === 'published'
                            ? 'La signature est enregistrée et la phase officielle est déjà publiée.'
                            : 'La signature est enregistrée. La porte du cycle peut maintenant finaliser la publication.'
                          : 'La publication reste verrouillée jusqu’à la révision et à la signature du directeur.'}
                      </p>
                      {directorNotes && (
                        <p className="text-sm text-gray-600 italic border-l-2 border-slate-300 pl-3 mb-4">{directorNotes}</p>
                      )}
                      <a
                        href={`/director-results-approval?competition_id=${encodeURIComponent(selectedComp)}`}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-700 text-white hover:bg-slate-800 transition-colors"
                      >
                        <PenLine size={15} />
                        Ouvrir l’approbation et la signature
                      </a>
                    </div>

                    {/* Publish trigger */}
                    {decision === 'approved' && existingDecision?.signature_hash && workflowPhase === 'results' && (
                      <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-300 rounded-2xl p-6">
                        <div className="flex items-start gap-4">
                          <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center shrink-0 shadow-md">
                            <Globe className="w-6 h-6 text-white" />
                          </div>
                          <div className="flex-1">
                            <h3 className="font-bold text-emerald-800 text-base mb-1">Résultats approuvés — Publication officielle disponible</h3>
                            <p className="text-sm text-emerald-700 mb-4">
                              La signature a été vérifiée. La publication met à jour la phase officielle du cycle; les certificats sont générés après la transition.
                            </p>
                            <button
                              onClick={handlePublish}
                              disabled={publishLoading || !canApprove || !workflowGuard.isUnlocked}
                              className="flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-md disabled:opacity-50"
                            >
                              {publishLoading ? (
                                <Loader2 size={16} className="animate-spin" />
                              ) : (
                                <Send size={16} />
                              )}
                              Publier officiellement les résultats
                              <ArrowRight size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                    {workflowPhase === 'published' && (
                      <div className={`flex flex-wrap items-center gap-3 p-4 border rounded-xl ${
                        federalRankingSnapshotted
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-amber-50 border-amber-200'
                      }`}>
                        {federalRankingSnapshotted
                          ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          : <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                        }
                        <p className={`text-sm flex-1 ${
                          federalRankingSnapshotted ? 'text-emerald-800' : 'text-amber-800'
                        }`}>
                          {federalRankingSnapshotted
                            ? 'Publication officielle effectuée; le classement fédéral est calculé.'
                            : 'Publication officielle effectuée; le calcul du classement fédéral doit être repris.'}
                        </p>
                        {!federalRankingSnapshotted && (
                          <button
                            onClick={handleRetryFederalRankings}
                            disabled={rankingRetryLoading}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-amber-700 text-white hover:bg-amber-800 disabled:opacity-50"
                          >
                            {rankingRetryLoading
                              ? <Loader2 size={14} className="animate-spin" />
                              : <RefreshCw size={14} />
                            }
                            Recalculer le classement
                          </button>
                        )}
                      </div>
                    )}
                    {canReconcileRanking && user && selectedComp && (workflowPhase === 'published' || workflowPhase === 'archived') && (
                      <RankingReconciliation key={user.id+':'+selectedComp} competitionId={selectedComp} onApproved={()=>{void fetchResults(selectedComp);}} />
                    )}
                    {canReconcileRanking && user && selectedComp && (workflowPhase === 'published' || workflowPhase === 'archived') && (
                      <PostPublicationReview key={'post:'+user.id+':'+selectedComp} userId={user.id} federal={true} competitionId={selectedComp} results={results} onApplied={()=>{void fetchResults(selectedComp);}} />
                    )}
                  </div>
                )}

                {/* ── Tab: Certificates & Email Delivery ── */}
                {activeTab === 'certificates' && (
                  <div className="space-y-5">
                    {/* Header panel */}
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-slate-700 flex items-center justify-center shrink-0">
                            <Mail className="w-5 h-5 text-white" />
                          </div>
                          <div>
                            <h3 className="font-semibold text-gray-800">Certificats athlètes & Livraison email</h3>
                            <p className="text-xs text-gray-500 mt-0.5">
                              Générés après la transition officielle. Chaque athlète reçoit son certificat officiel par email.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => fetchDeliveryLog(selectedComp)}
                            disabled={logLoading}
                            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 bg-gray-50 border border-gray-200 rounded-xl hover:bg-gray-100 transition-colors disabled:opacity-50"
                          >
                            <RefreshCw size={13} className={logLoading ? 'animate-spin' : ''} />
                            Actualiser
                          </button>
                          {workflowPhase === 'published' && (
                            <button
                              onClick={() => handleGenerateCertificates()}
                              disabled={certLoading}
                              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-700 text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
                            >
                              {certLoading ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                              Renvoyer les certificats
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Last run summary */}
                      {certResult && (
                        <div className="mt-4 grid grid-cols-3 gap-3">
                          {[
                            { label: 'Envoyés', value: certResult.sent, icon: <MailCheck size={15} />, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                            { label: 'Échecs', value: certResult.failed, icon: <MailX size={15} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
                            { label: 'Sans email', value: certResult.skipped, icon: <AlertTriangle size={15} />, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
                          ].map((s, i) => (
                            <div key={i} className={`rounded-xl border p-3 ${s.bg} ${s.border}`}>
                              <div className={`flex items-center gap-2 mb-1 ${s.color}`}>
                                {s.icon}
                                <span className="text-xs font-medium">{s.label}</span>
                              </div>
                              <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {workflowPhase !== 'published' && deliveryLog.length === 0 && (
                        <div className="mt-4 flex items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                          <p className="text-sm text-amber-800">
                            Les certificats sont générés après la transition officielle vers « Publié ». Signez d’abord les résultats puis finalisez la publication.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Delivery log table */}
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
                        <FileText className="w-5 h-5 text-slate-600" />
                        <h3 className="font-semibold text-gray-800">Journal de livraison</h3>
                        <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">{deliveryLog.length} entrée(s)</span>
                      </div>
                      {logLoading ? (
                        <div className="flex items-center justify-center py-12">
                          <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
                        </div>
                      ) : deliveryLog.length === 0 ? (
                        <div className="text-center py-12 text-gray-400">
                          <Mail className="w-10 h-10 mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Aucun certificat généré pour cette compétition</p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-xs text-gray-500 bg-gray-50 border-b border-gray-100">
                                <th className="text-left px-4 py-3 font-medium">Athlète</th>
                                <th className="text-left px-4 py-3 font-medium">Catégorie</th>
                                <th className="text-left px-4 py-3 font-medium">Discipline</th>
                                <th className="text-center px-4 py-3 font-medium">Rang</th>
                                <th className="text-center px-4 py-3 font-medium">Médaille</th>
                                <th className="text-center px-4 py-3 font-medium">Statut email</th>
                                <th className="text-left px-4 py-3 font-medium">Date envoi</th>
                              </tr>
                            </thead>
                            <tbody>
                              {deliveryLog.map((entry) => (
                                <tr key={entry.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50 transition-colors">
                                  <td className="px-4 py-3">
                                    <p className="font-medium text-gray-800 text-sm">{entry.athlete_name}</p>
                                    {entry.athlete_email && (
                                      <p className="text-xs text-gray-400 mt-0.5">{entry.athlete_email}</p>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-gray-600">{entry.category_name}</td>
                                  <td className="px-4 py-3">
                                    <DisciplineTag discipline={entry.event_type} />
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 text-gray-700 text-xs font-bold">
                                      {entry.final_rank}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    {entry.medal ? (
                                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${MEDAL_CONFIG[entry.medal as MedalType].bg} ${MEDAL_CONFIG[entry.medal as MedalType].text} ${MEDAL_CONFIG[entry.medal as MedalType].border}`}>
                                        {MEDAL_CONFIG[entry.medal as MedalType].emoji}
                                      </span>
                                    ) : <span className="text-gray-400 text-xs">—</span>}
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    {entry.email_status === 'sent' && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        <MailCheck size={11} /> Envoyé
                                      </span>
                                    )}
                                    {entry.email_status === 'failed' && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200" title={entry.error_message ?? ''}>
                                        <MailX size={11} /> Échec
                                      </span>
                                    )}
                                    {entry.email_status === 'skipped' && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-500 border border-gray-200">
                                        <AlertTriangle size={11} /> Sans email
                                      </span>
                                    )}
                                    {entry.email_status === 'queued' && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                        <Clock size={11} /> En attente
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-gray-500">
                                    {entry.sent_at
                                      ? new Date(entry.sent_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                                      : <span className="text-gray-300">—</span>}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ── Empty state ── */}
        {!selectedComp && competitions.length > 0 && (
          <div className="text-center py-20 text-gray-400">
            <Trophy className="w-14 h-14 mx-auto mb-4 opacity-30" />
            <p className="text-base font-medium text-gray-500">Sélectionnez une compétition pour commencer la validation</p>
            <p className="text-sm mt-1">Les phases <strong>Résultats</strong> et <strong>Publié</strong> restent consultables</p>
          </div>
        )}
      </div>
    </div>
  );
}
