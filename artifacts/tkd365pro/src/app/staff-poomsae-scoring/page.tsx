'use client';
import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Star, Save, CheckCircle2, Loader2, Wifi, WifiOff, ChevronDown, Plus, Minus, Users, RefreshCw, Trophy, Eye, Search, Filter, Clock, Zap,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { useScoreDraft } from '@/hooks/useScoreDraft';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useUnsavedWork } from '@/lib/unsavedWorkRegistry';
import { useSearchParams } from '@/lib/next-compat/navigation';
import type { ScoreDraftScope } from '@/lib/scoreDraftStore';
import { hasScoreDraftConflict } from '@/lib/scoreDraftConflict';
import {
  calculatePoomsaeScore,
  isCompetitionRuleSnapshot,
  type CompetitionRuleSnapshot,
  type PoomsaePerformance,
  type PoomsaeRuleSet,
} from '@/lib/competitionRuleProfiles';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface PoomsaeReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  pair_partner_name: string;
  team_name: string;
  club_name: string;
  registrant_type: string;
  belt_grade: string;
  age_category: string;
  poomsae_pattern: string;
  registration_status: string;
}

interface ScoreEntry {
  technique: number;
  presentation: number;
  accuracy: number;
  deductions: number;
  notes: string;
}

interface PoomsaeScoreDraftValue {
  score: ScoreEntry;
  baselineUpdatedAt: string | null;
  assignment: {
    judgeNumber: number | null;
    tatamiLabel: string | null;
    panelSize: number | null;
  };
}

interface SavedScore {
  id: string;
  registration_id: string;
  round_number: number;
  judge_number: number;
  judge_name: string;
  score_accuracy: number;
  score_presentation: number;
  technique_quality: number;
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
  entered_by: string | null;
  created_at: string;
  updated_at: string;
}

interface JudgeAssignment {
  judge_number: number;
  tatami_label: string;
  panel_size: 5 | 7;
}

interface PoomsaePairingAssignment {
  format: string;
  performance_type: string;
  round_number: number;
  tatami: string | null;
  athlete1_registration_id: string | null;
  athlete2_registration_id: string | null;
  is_bye: boolean;
  status: string;
}

interface RoundAggregate {
  registration_id: string;
  round_number: number;
  round_total: number;
  is_finalized: boolean;
}

interface LiveEntry {
  reg_id: string;
  athlete_name: string;
  total: number;
  technique: number;
  presentation: number;
  accuracy: number;
  round: number;
  saved_at: string;
}

const ROUNDS = [
  { number: 1, label: 'Préliminaires' },
  { number: 2, label: 'Demi-finales' },
  { number: 3, label: 'Finale' },
];

const DEFAULT_SCORE: ScoreEntry = {
  technique: 0,
  presentation: 0,
  accuracy: 0,
  deductions: 0,
  notes: '',
};

// ─── Score Stepper ────────────────────────────────────────────────────────────

function ScoreStepper({
  label, value, onChange, max = 10, step = 0.1, color = 'primary', disabled = false,
}: {
  label: string; value: number; onChange: (v: number) => void;
  max?: number; step?: number; color?: string; disabled?: boolean;
}) {
  const colorMap: Record<string, { ring: string; btn: string; val: string }> = {
    primary: { ring: 'ring-primary-300', btn: 'bg-primary-500 hover:bg-primary-600', val: 'text-primary-700' },
    blue:    { ring: 'ring-blue-300',    btn: 'bg-blue-500 hover:bg-blue-600',       val: 'text-blue-700' },
    purple:  { ring: 'ring-purple-300',  btn: 'bg-purple-500 hover:bg-purple-600',   val: 'text-purple-700' },
    amber:   { ring: 'ring-amber-300',   btn: 'bg-amber-500 hover:bg-amber-600',     val: 'text-amber-700' },
    red:     { ring: 'ring-red-300',     btn: 'bg-red-400 hover:bg-red-500',         val: 'text-red-600' },
  };
  const c = colorMap[color] || colorMap.primary;

  const dec = () => onChange(Math.max(0, parseFloat((value - step).toFixed(2))));
  const inc = () => onChange(Math.min(max, parseFloat((value + step).toFixed(2))));

  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider text-center leading-tight">{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={dec}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <input
          type="number"
          min={0}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(Math.min(max, Math.max(0, parseFloat(e.target.value) || 0)))}
          disabled={disabled}
          className={`w-16 text-center text-xl font-bold border border-slate-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 ${c.ring} ${c.val} disabled:bg-slate-50 disabled:text-slate-400`}
        />
        <button
          onClick={inc}
          disabled={disabled || value >= max}
          className={`w-8 h-8 rounded-lg ${c.btn} text-white flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed`}
        >
          <Plus size={13} />
        </button>
      </div>
      <span className="text-xs text-slate-400">/ {max}</span>
    </div>
  );
}

// ─── Live Scoreboard Row ──────────────────────────────────────────────────────

function ScoreboardRow({ entry, rank }: { entry: LiveEntry; rank: number }) {
  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
  return (
    <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all ${
      rank <= 3 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-100'
    }`}>
      <div className="w-8 text-center">
        {medal ? (
          <span className="text-lg">{medal}</span>
        ) : (
          <span className="text-sm font-bold text-slate-400">#{rank}</span>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800 truncate">{entry.athlete_name}</p>
        <p className="text-xs text-slate-400">Tour {entry.round} · {new Date(entry.saved_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
      </div>
      <div className="flex gap-3 text-xs text-slate-500">
        <span title="Technique" className="flex flex-col items-center">
          <span className="font-semibold text-purple-600">{entry.technique.toFixed(1)}</span>
          <span>Tech</span>
        </span>
        <span title="Présentation" className="flex flex-col items-center">
          <span className="font-semibold text-blue-600">{entry.presentation.toFixed(1)}</span>
          <span>Prés</span>
        </span>
        <span title="Précision" className="flex flex-col items-center">
          <span className="font-semibold text-primary-600">{entry.accuracy.toFixed(1)}</span>
          <span>Préc</span>
        </span>
      </div>
      <div className="text-right">
        <p className="text-lg font-bold text-slate-800">{entry.total.toFixed(2)}</p>
        <p className="text-xs text-slate-400">total</p>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffPoomsaeScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();
  const searchParams = useSearchParams();
  const requestedCompetitionId = searchParams.get('competitionId') || '';
  const requestedRegistrationId = searchParams.get('registrationId') || '';
  const requestedRoundNumber = Math.min(3, Math.max(1, Number(searchParams.get('round')) || 1));

  // ── State ──────────────────────────────────────────────────────────────────
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState(requestedCompetitionId);
  const [registrations, setRegistrations] = useState<PoomsaeReg[]>([]);
  const [filteredRegs, setFilteredRegs] = useState<PoomsaeReg[]>([]);
  const [judgeAssignments, setJudgeAssignments] = useState<JudgeAssignment[]>([]);
  const [pairings, setPairings] = useState<PoomsaePairingAssignment[]>([]);
  const [ruleSnapshot, setRuleSnapshot] = useState<CompetitionRuleSnapshot | null>(null);
  const [ruleProfileError, setRuleProfileError] = useState('');
  const [roundAggregates, setRoundAggregates] = useState<RoundAggregate[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegId, setSelectedRegId] = useState('');
  const [selectedReg, setSelectedReg] = useState<PoomsaeReg | null>(null);
  const [activeRound, setActiveRound] = useState(1);
  const [score, setScore] = useState<ScoreEntry>({ ...DEFAULT_SCORE });
  const [hasUnsavedScore, setHasUnsavedScore] = useState(false);
  const [hasRestoredScoreDraft, setHasRestoredScoreDraft] = useState(false);
  const [draftOriginAssignment, setDraftOriginAssignment] = useState<PoomsaeScoreDraftValue['assignment'] | null>(null);
  const [scoreBaselineUpdatedAt, setScoreBaselineUpdatedAt] = useState<string | null>(null);
  const [savedScores, setSavedScores] = useState<SavedScore[]>([]);
  const [liveBoard, setLiveBoard] = useState<LiveEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const requestedDraftSelectionRef = useRef('');

  // ── Computed ───────────────────────────────────────────────────────────────
  const selectedPerformance = useMemo<PoomsaePerformance>(() => {
    const pairing = pairings.find(item =>
      item.round_number === activeRound
      && (item.athlete1_registration_id === selectedRegId || item.athlete2_registration_id === selectedRegId),
    );
    return /free.?style/i.test(pairing?.performance_type ?? '') ? 'freestyle' : 'recognized';
  }, [pairings, activeRound, selectedRegId]);
  const poomsaeRules = ruleSnapshot?.discipline === 'Poomsae'
    ? ruleSnapshot.rules as PoomsaeRuleSet
    : null;
  const scoreLimits = poomsaeRules?.scoring[selectedPerformance].components ?? null;
  const scoreComponents = scoreLimits
    ? ([
        { key: 'technique' as const, label: 'Technique', color: 'purple' },
        { key: 'presentation' as const, label: 'Présentation', color: 'blue' },
        { key: 'accuracy' as const, label: 'Précision', color: 'primary' },
      ] as const).filter(component => scoreLimits[component.key] > 0)
    : [
        { key: 'technique' as const, label: 'Technique', color: 'purple', max: 10 },
        { key: 'presentation' as const, label: 'Présentation', color: 'blue', max: 10 },
        { key: 'accuracy' as const, label: 'Précision', color: 'primary', max: 10 },
      ];
  const scoreMaximum = scoreLimits
    ? scoreLimits.technique + scoreLimits.presentation + scoreLimits.accuracy
    : 30;
  const total = useMemo(() => poomsaeRules
    ? calculatePoomsaeScore(score, poomsaeRules, selectedPerformance)
    : Math.max(0, parseFloat((score.technique + score.presentation + score.accuracy - score.deductions).toFixed(2))),
  [score, poomsaeRules, selectedPerformance]);

  const existingScore = useMemo(() =>
    savedScores.find(s =>
      s.registration_id === selectedRegId &&
      s.round_number === activeRound &&
      s.entered_by === user?.id
    ),
    [savedScores, selectedRegId, activeRound, user?.id]
  );

  const selectedTatami = useMemo(() => {
    const selectedPairing = pairings.find(pairing =>
      pairing.round_number === activeRound &&
      (!pairing.is_bye || (pairing.format === 'round_robin' && !pairing.athlete2_registration_id && pairing.status !== 'completed')) &&
      (pairing.athlete1_registration_id === selectedRegId ||
        pairing.athlete2_registration_id === selectedRegId)
    );
    return selectedPairing?.tatami?.trim() || '';
  }, [pairings, activeRound, selectedRegId]);
  const assignedJudgeNumber = useMemo(
    () => judgeAssignments.find(assignment => assignment.tatami_label === selectedTatami)?.judge_number ?? null,
    [judgeAssignments, selectedTatami],
  );
  const assignedPanelSize = useMemo(
    () => judgeAssignments.find(assignment => assignment.tatami_label === selectedTatami)?.panel_size ?? null,
    [judgeAssignments, selectedTatami],
  );
  const scoreDraftScope = useMemo<ScoreDraftScope | null>(() => {
    if (!user?.id || !selectedCompId || !selectedRegId || !selectedReg) {
      return null;
    }
    return {
      userId: user.id,
      competitionId: selectedCompId,
      slotId: `poomsae:${selectedRegId}:round:${activeRound}:panel:${assignedPanelSize ?? 'unknown'}`,
      discipline: 'poomsae',
      tatamiNumber: null,
      tatamiLabel: selectedTatami || null,
      judgeNumber: assignedJudgeNumber,
      categoryName: selectedReg.age_category || 'Poomsae',
      roundName: ROUNDS.find(round => round.number === activeRound)?.label || `Tour ${activeRound}`,
      matchId: selectedRegId,
    };
  }, [user?.id, selectedCompId, selectedRegId, selectedReg, selectedTatami, assignedJudgeNumber, assignedPanelSize, activeRound]);
  const scoreContextKey = scoreDraftScope
    ? JSON.stringify([
        scoreDraftScope.userId,
        scoreDraftScope.competitionId,
        scoreDraftScope.slotId,
        scoreDraftScope.discipline,
        ruleSnapshot?.version ?? 'legacy-local',
      ])
    : '';
  const scoreContextKeyRef = useRef(scoreContextKey);
  useLayoutEffect(() => {
    if (scoreContextKeyRef.current === scoreContextKey) return;
    scoreContextKeyRef.current = scoreContextKey;
    setHasUnsavedScore(false);
    setHasRestoredScoreDraft(false);
    setDraftOriginAssignment(null);
  }, [scoreContextKey]);
  const scoreDraftValue = useMemo<PoomsaeScoreDraftValue>(
    () => ({
      score,
      baselineUpdatedAt: scoreBaselineUpdatedAt,
      assignment: draftOriginAssignment ?? {
        judgeNumber: assignedJudgeNumber,
        tatamiLabel: selectedTatami || null,
        panelSize: assignedPanelSize,
      },
    }),
    [score, scoreBaselineUpdatedAt, draftOriginAssignment, assignedJudgeNumber, selectedTatami, assignedPanelSize],
  );
  const scoreDraft = useScoreDraft(scoreDraftScope, scoreDraftValue, hasUnsavedScore);
  useUnsavedWork(
    'staff-poomsae-score',
    'Score Poomsae non enregistré',
    hasUnsavedScore && !scoreDraft.isPersisted,
  );
  const serverScoreConflict = hasUnsavedScore && hasScoreDraftConflict(
    existingScore ? { updatedAt: existingScore.updated_at ?? null } : null,
    scoreBaselineUpdatedAt,
  );
  const assignmentConflict = hasUnsavedScore
    && Boolean(draftOriginAssignment)
    && (
      draftOriginAssignment?.judgeNumber !== assignedJudgeNumber
      || draftOriginAssignment?.tatamiLabel !== (selectedTatami || null)
      || draftOriginAssignment?.panelSize !== assignedPanelSize
    );
  const scoreDraftConflict = serverScoreConflict || assignmentConflict;
  const scoreInputDisabled = scoreDraft.recovery.status === 'available'
    || !assignedJudgeNumber
    || existingScore?.is_locked === true
    || scoreDraftConflict;
  const updateScore = (updater: (current: ScoreEntry) => ScoreEntry) => {
    if (!hasUnsavedScore) {
      setDraftOriginAssignment({
        judgeNumber: assignedJudgeNumber,
        tatamiLabel: selectedTatami || null,
        panelSize: assignedPanelSize,
      });
    }
    setScore(updater);
    setHasUnsavedScore(true);
  };
  const confirmUnpersistedTransition = () => {
    if (!hasUnsavedScore || scoreDraft.isPersisted) return true;
    return window.confirm('Le brouillon n’a pas été conservé sur cet appareil. Quitter cette saisie peut la perdre. Continuer ?');
  };

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .order('date_start', { ascending: false })
        .limit(20);
      if (data) setCompetitions(data);
    })();
  }, []);

  useEffect(() => {
    if (!selectedCompId) {
      setRuleSnapshot(null);
      setRuleProfileError('');
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('rule_profile_snapshot')
        .eq('id', selectedCompId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        setRuleSnapshot(null);
        setRuleProfileError(`Profil de règles non chargé : ${error.message}. Les scores ne sont pas liés à une version WT vérifiable.`);
        return;
      }
      setRuleSnapshot(isCompetitionRuleSnapshot(data?.rule_profile_snapshot)
        && data.rule_profile_snapshot.discipline === 'Poomsae'
        ? data.rule_profile_snapshot
        : null);
      setRuleProfileError('');
    })();
    return () => { cancelled = true; };
  }, [selectedCompId]);

  // ── Load registrations ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId || !user?.id) {
      setRegistrations([]);
      setFilteredRegs([]);
      setJudgeAssignments([]);
      setPairings([]);
      return;
    }
    (async () => {
      setLoading(true);
      const [registrationResult, assignmentResult, pairingResult] = await Promise.all([
        supabase
          .from('poomsae_registrations')
          .select('id, competition_id, athlete_name, pair_partner_name, team_name, club_name, registrant_type, belt_grade, age_category, poomsae_pattern, registration_status')
          .eq('competition_id', selectedCompId)
          .eq('registration_status', 'approved')
          .order('athlete_name'),
        supabase
          .from('poomsae_judge_assignments')
          .select('judge_number, tatami_label, panel_size')
          .eq('competition_id', selectedCompId)
          .eq('judge_id', user.id),
        supabase
          .from('poomsae_match_pairings')
          .select('format, performance_type, round_number, tatami, athlete1_registration_id, athlete2_registration_id, is_bye, status')
          .eq('competition_id', selectedCompId),
      ]);
      if (registrationResult.error || assignmentResult.error || pairingResult.error) {
        addToast(
          registrationResult.error?.message || assignmentResult.error?.message || pairingResult.error?.message || 'Impossible de charger les données de notation',
          'error',
        );
      }
      const registrationData = (registrationResult.data || []).map((registration: PoomsaeReg) => ({
        ...registration,
        athlete_name: registration.registrant_type === 'team'
          ? registration.team_name || registration.athlete_name
          : registration.registrant_type === 'pair'
            ? [registration.athlete_name, registration.pair_partner_name].filter(Boolean).join(' / ')
            : registration.athlete_name,
      }));
      setRegistrations(registrationData);
      setJudgeAssignments(assignmentResult.data || []);
      setPairings(pairingResult.data || []);
      setFilteredRegs(registrationData);
      setLoading(false);
    })();
  }, [selectedCompId, user?.id]);

  // ── Filter registrations ───────────────────────────────────────────────────
  useEffect(() => {
    const assignedTatamis = new Set(judgeAssignments.map(assignment => assignment.tatami_label));
    const assignedRegistrationIds = new Set(
      pairings
        .filter(pairing =>
          pairing.round_number === activeRound &&
          pairing.tatami &&
          assignedTatamis.has(pairing.tatami.trim()) &&
          (!pairing.is_bye || (pairing.format === 'round_robin' && !pairing.athlete2_registration_id && pairing.status !== 'completed'))
        )
        .flatMap(pairing => [pairing.athlete1_registration_id, pairing.athlete2_registration_id])
        .filter((id): id is string => Boolean(id)),
    );
    const eligibleRegistrations = registrations.filter(registration => assignedRegistrationIds.has(registration.id));
    if (!searchQuery.trim()) { setFilteredRegs(eligibleRegistrations); return; }
    const q = searchQuery.toLowerCase();
    setFilteredRegs(eligibleRegistrations.filter(r =>
      r.athlete_name?.toLowerCase().includes(q) ||
      r.belt_grade?.toLowerCase().includes(q) ||
      r.age_category?.toLowerCase().includes(q) ||
      r.club_name?.toLowerCase().includes(q)
    ));
  }, [searchQuery, registrations, judgeAssignments, pairings, activeRound]);

  // ── Load saved scores for competition ─────────────────────────────────────
  const loadSavedScores = useCallback(async () => {
    if (!selectedCompId || !user?.id) return;
    const regIds = registrations.map(r => r.id);
    if (!regIds.length) {
      setSavedScores([]);
      setRoundAggregates([]);
      return;
    }
    const [scoresResult, aggregateResult] = await Promise.all([
      supabase.from('poomsae_judge_scores').select('*').in('registration_id', regIds).eq('entered_by', user.id),
      supabase.from('poomsae_round_aggregates')
        .select('registration_id, round_number, round_total, is_finalized')
        .eq('competition_id', selectedCompId),
    ]);
    if (scoresResult.error) addToast(scoresResult.error.message, 'error');
    if (aggregateResult.error) addToast(aggregateResult.error.message, 'error');
    setSavedScores(scoresResult.data || []);
    setRoundAggregates(aggregateResult.data || []);
  }, [selectedCompId, registrations, user?.id]);

  useEffect(() => { loadSavedScores(); }, [loadSavedScores]);

  // ── Build live scoreboard ──────────────────────────────────────────────────
  useEffect(() => {
    if (!registrations.length || !roundAggregates.length) { setLiveBoard([]); return; }
    const board: LiveEntry[] = [];
    for (const reg of registrations) {
      const finalized = roundAggregates
        .filter(aggregate => aggregate.registration_id === reg.id && aggregate.is_finalized)
        .sort((a, b) => b.round_number - a.round_number)[0];
      if (!finalized) continue;
      board.push({
        reg_id: reg.id,
        athlete_name: reg.athlete_name || reg.team_name || 'Athlète',
        total: parseFloat(finalized.round_total.toFixed(2)),
        technique: 0,
        presentation: 0,
        accuracy: 0,
        round: finalized.round_number,
        saved_at: '',
      });
    }
    board.sort((a, b) => b.total - a.total);
    setLiveBoard(board);
  }, [roundAggregates, registrations]);

  // ── Select competitor ──────────────────────────────────────────────────────
  const selectReg = useCallback((reg: PoomsaeReg) => {
    if (!confirmUnpersistedTransition()) return;
    setSelectedRegId(reg.id);
    setSelectedReg(reg);
    // Load existing score for current round
    const existing = savedScores.find(
      s => s.registration_id === reg.id && s.round_number === activeRound && s.entered_by === user?.id,
    );
    setHasUnsavedScore(false);
    setHasRestoredScoreDraft(false);
    setDraftOriginAssignment(null);
    setScoreBaselineUpdatedAt(existing?.updated_at ?? null);
    if (existing) {
      setScore({
        technique: existing.technique_quality || 0,
        presentation: existing.score_presentation || 0,
        accuracy: existing.score_accuracy || 0,
        deductions: existing.deductions || 0,
        notes: existing.judge_notes || '',
      });
    } else {
      setScore({ ...DEFAULT_SCORE });
    }
  }, [savedScores, activeRound, user?.id, confirmUnpersistedTransition]);

  useEffect(() => {
    if (
      !requestedCompetitionId
      || !requestedRegistrationId
      || selectedCompId !== requestedCompetitionId
      || !registrations.length
    ) return;
    const requestKey = `${requestedCompetitionId}:${requestedRegistrationId}:${requestedRoundNumber}`;
    if (requestedDraftSelectionRef.current === requestKey) return;
    const registration = registrations.find(item => item.id === requestedRegistrationId);
    if (!registration) return;
    requestedDraftSelectionRef.current = requestKey;
    setActiveRound(requestedRoundNumber);
    setSelectedRegId(registration.id);
    setSelectedReg(registration);
    setHasUnsavedScore(false);
    setHasRestoredScoreDraft(false);
    setDraftOriginAssignment(null);
    const currentScore = savedScores.find(
      saved => saved.registration_id === registration.id
        && saved.round_number === requestedRoundNumber
        && saved.entered_by === user?.id,
    );
    setScoreBaselineUpdatedAt(currentScore?.updated_at ?? null);
    setScore(currentScore ? {
      technique: currentScore.technique_quality || 0,
      presentation: currentScore.score_presentation || 0,
      accuracy: currentScore.score_accuracy || 0,
      deductions: currentScore.deductions || 0,
      notes: currentScore.judge_notes || '',
    } : { ...DEFAULT_SCORE });
  }, [
    requestedCompetitionId,
    requestedRegistrationId,
    requestedRoundNumber,
    selectedCompId,
    registrations,
    savedScores,
    user?.id,
  ]);

  // ── When round changes, reload score for selected reg ─────────────────────
  useEffect(() => {
    if (!selectedRegId || hasUnsavedScore) return;
    const existing = savedScores.find(
      s => s.registration_id === selectedRegId && s.round_number === activeRound && s.entered_by === user?.id,
    );
    setScoreBaselineUpdatedAt(existing?.updated_at ?? null);
    if (existing) {
      setScore({
        technique: existing.technique_quality || 0,
        presentation: existing.score_presentation || 0,
        accuracy: existing.score_accuracy || 0,
        deductions: existing.deductions || 0,
        notes: existing.judge_notes || '',
      });
    } else {
      setScore({ ...DEFAULT_SCORE });
    }
  }, [activeRound, selectedRegId, savedScores, hasUnsavedScore, user?.id, selectedTatami, assignedJudgeNumber]);

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }
    const ch = supabase
      .channel(`staff-poomsae-scoring-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'poomsae_judge_scores',
      }, () => {
        loadSavedScores();
      })
      .subscribe(status => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });
    channelRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [selectedCompId, loadSavedScores]);

  // ── Save score ─────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!selectedRegId || !selectedReg) return;
    if (scoreLimits && (
      score.technique > scoreLimits.technique
      || score.accuracy > scoreLimits.accuracy
      || score.presentation > scoreLimits.presentation
      || (scoreLimits.technique === 0 && score.technique !== 0)
      || (scoreLimits.accuracy === 0 && score.accuracy !== 0)
    )) {
      addToast('Une composante dépasse le barème officiel du profil de cette compétition.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (!user?.id) throw new Error('Votre session doit être active pour enregistrer ce score.');
      const staffName = user?.email?.split('@')[0] || 'Staff';
      const payload = {
        registration_id: selectedRegId,
        round_number: activeRound,
        round_label: ROUNDS.find(r => r.number === activeRound)?.label || '',
        judge_number: assignedJudgeNumber,
        judge_name: staffName,
        score_accuracy: score.accuracy,
        score_presentation: score.presentation,
        technique_quality: score.technique,
        difficulty_level: 0,
        deductions: score.deductions,
        judge_notes: score.notes,
        is_locked: false,
        updated_at: new Date().toISOString(),
      };

      if (!assignedJudgeNumber) {
        throw new Error('Aucun numéro de juge officiel ne vous est affecté sur le tatami de cet athlète.');
      }
      if (existingScore?.is_locked) {
        throw new Error('Ce score est verrouillé et ne peut plus être modifié.');
      }
      if (scoreDraftConflict) {
        throw new Error('Le score serveur a changé depuis le début de cette saisie. Rechargez la version serveur avant de continuer.');
      }

      if (existingScore?.id) {
        const updateQuery = supabase
          .from('poomsae_judge_scores')
          .update(payload)
          .eq('id', existingScore.id)
          .eq('entered_by', user.id)
          .eq('is_locked', false);
        const versionedUpdate = scoreBaselineUpdatedAt === null
          ? updateQuery.is('updated_at', null)
          : updateQuery.eq('updated_at', scoreBaselineUpdatedAt);
        const { data, error } = await versionedUpdate.select('id').maybeSingle();
        if (error) throw error;
        if (!data) {
          throw new Error('Un autre enregistrement a modifié ou verrouillé ce score. Le brouillon local est conservé pour vérification.');
        }
      } else {
        if (scoreBaselineUpdatedAt !== null) {
          throw new Error('Le score serveur a changé depuis le début de cette saisie. Rechargez la version serveur avant de continuer.');
        }
        const { error } = await supabase
          .from('poomsae_judge_scores')
          .insert({ ...payload, entered_at: new Date().toISOString() });
        if (error) throw error;
      }

      setHasUnsavedScore(false);
      setHasRestoredScoreDraft(false);
      setDraftOriginAssignment(null);
      scoreDraft.clearAfterSubmit();
      setLastSaved(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      addToast('Scores sauvegardés et synchronisés en temps réel ✓', 'success');
      await loadSavedScores();
    } catch (err: any) {
      addToast(err?.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Helpers ────────────────────────────────────────────────────────────────
  const hasScoreForRound = (regId: string, round: number) =>
    savedScores.some(s => s.registration_id === regId && s.round_number === round);

  if (guardLoading) {
    return <div className="min-h-screen bg-slate-50 px-4 py-12 text-center text-sm text-slate-500">Vérification des autorisations…</div>;
  }
  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="bg-white border-b border-slate-200 px-6 py-5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                <Star size={16} className="text-primary-600" />
              </div>
              <h1 className="text-xl font-bold text-slate-800">Saisie Scores Poomsae — Staff</h1>
            </div>
            <p className="text-sm text-slate-500">Technique · Présentation · Précision — synchronisation temps réel vers le tableau de scores</p>
          </div>
          <div className="flex items-center gap-2">
            {realtimeConnected ? (
              <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full">
                <Wifi size={12} /> Temps réel actif
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-full">
                <WifiOff size={12} /> Hors ligne
              </span>
            )}
            {lastSaved && (
              <span className="text-xs text-slate-400 flex items-center gap-1">
                <Clock size={11} /> {lastSaved}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 xl:grid-cols-3 gap-6">

        {/* ── LEFT: Competitor List + Score Input ── */}
        <div className="xl:col-span-2 flex flex-col gap-5">

          {/* Competition selector */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Compétition</label>
            <div className="relative">
              <select
                value={selectedCompId}
                onChange={e => {
                  if (!confirmUnpersistedTransition()) return;
                  setSelectedCompId(e.target.value);
                  setSelectedRegId('');
                  setSelectedReg(null);
                  setScore({ ...DEFAULT_SCORE });
                  setScoreBaselineUpdatedAt(null);
                  setHasUnsavedScore(false);
                  setHasRestoredScoreDraft(false);
                  setDraftOriginAssignment(null);
                }}
                className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 pr-10 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {selectedCompId && (
            <>
              <div className="flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {assignedJudgeNumber
                    ? `Vous êtes officiellement affecté(e) comme juge ${assignedJudgeNumber} sur ${selectedTatami}.`
                    : 'Vous n’avez pas encore d’affectation de juge pour ce tatami et ce tour.'}
                </span>
                {assignedJudgeNumber && (
                  <span className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-semibold text-blue-800">
                    Place {assignedJudgeNumber}/5
                  </span>
                )}
              </div>

              {/* Round selector */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Tour</label>
                <div className="flex gap-2">
                  {ROUNDS.map(r => (
                    <button
                      key={r.number}
                      onClick={() => {
                        if (!confirmUnpersistedTransition()) return;
                        setHasUnsavedScore(false);
                        setHasRestoredScoreDraft(false);
                        setDraftOriginAssignment(null);
                        setActiveRound(r.number);
                      }}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all border ${
                        activeRound === r.number
                          ? 'bg-primary-500 text-white border-primary-500 shadow-sm'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-primary-300 hover:bg-primary-50'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Competitor list */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users size={16} className="text-slate-400" />
                    <span className="text-sm font-semibold text-slate-700">Compétiteurs</span>
                    <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{filteredRegs.length}</span>
                  </div>
                  <div className="relative flex-1 max-w-xs">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Rechercher..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 size={24} className="animate-spin text-primary-400" />
                  </div>
                ) : filteredRegs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <Users size={32} className="mb-2 opacity-40" />
                    <p className="text-sm">Aucun compétiteur trouvé</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-50 max-h-72 overflow-y-auto">
                    {filteredRegs.map(reg => {
                      const scored = hasScoreForRound(reg.id, activeRound);
                      const isSelected = selectedRegId === reg.id;
                      return (
                        <button
                          key={reg.id}
                          onClick={() => selectReg(reg)}
                          className={`w-full flex items-center gap-3 px-5 py-3.5 text-left transition-colors ${
                            isSelected
                              ? 'bg-primary-50 border-l-4 border-primary-500' :'hover:bg-slate-50 border-l-4 border-transparent'
                          }`}
                        >
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-semibold truncate ${isSelected ? 'text-primary-700' : 'text-slate-800'}`}>
                              {reg.athlete_name || reg.team_name}
                            </p>
                            <p className="text-xs text-slate-400 truncate">
                              {reg.belt_grade} · {reg.age_category} · {reg.club_name}
                            </p>
                          </div>
                          {scored ? (
                            <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full shrink-0">
                              <CheckCircle2 size={11} /> Noté
                            </span>
                          ) : (
                            <span className="text-xs text-slate-300 shrink-0">—</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Score input panel */}
              {selectedReg && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  {/* Athlete header */}
                  <div className="px-5 py-4 bg-gradient-to-r from-primary-50 to-slate-50 border-b border-slate-100">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-slate-800">
                          {selectedReg.athlete_name || selectedReg.team_name}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {selectedReg.belt_grade} · {selectedReg.age_category} · {selectedReg.registrant_type}
                          {selectedReg.poomsae_pattern && ` · ${selectedReg.poomsae_pattern}`}
                        </p>
                        <p className="text-xs text-slate-400">{selectedReg.club_name}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs text-slate-400 mb-0.5">{ROUNDS.find(r => r.number === activeRound)?.label}</p>
                        {existingScore && (
                          <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">Modification</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Score inputs */}
                  <div className="p-5">
                    {scoreDraft.recovery.status === 'available' && (
                      <div role="alert" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                        <p className="font-semibold">Un brouillon local attend votre décision.</p>
                        <p className="mt-1 text-xs">
                          Conservé le {new Date(scoreDraft.recovery.draft.savedAt).toLocaleString('fr-FR')}.
                          Il ne sera pas envoyé sans votre action.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (scoreDraft.recovery.status !== 'available') return;
                              setScore(scoreDraft.recovery.draft.value.score);
                              setScoreBaselineUpdatedAt(scoreDraft.recovery.draft.value.baselineUpdatedAt);
                              setDraftOriginAssignment(scoreDraft.recovery.draft.value.assignment);
                              setHasUnsavedScore(true);
                              setHasRestoredScoreDraft(true);
                              scoreDraft.markRestored();
                            }}
                            className="rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                          >
                            Restaurer le brouillon
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!scoreDraft.discard()) return;
                              setHasUnsavedScore(false);
                              setHasRestoredScoreDraft(false);
                            }}
                            className="rounded-lg border border-amber-400 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            Supprimer le brouillon
                          </button>
                        </div>
                      </div>
                    )}
                    {scoreDraft.recovery.status === 'error' && (
                      <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                        {scoreDraft.recovery.message} Le contenu local n’a pas été supprimé.
                      </div>
                    )}
                    {scoreDraft.storageError && (
                      <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                        {scoreDraft.storageError}
                      </div>
                    )}
                    {scoreDraftConflict && (
                      <div role="alert" className="mb-5 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
                        <p className="font-semibold">
                          {serverScoreConflict
                            ? 'Conflit : la version serveur a changé.'
                            : 'Conflit : votre affectation officielle a changé.'}
                        </p>
                        <p className="mt-1 text-xs">
                          Le brouillon ne sera pas envoyé avec une version ou une affectation différente.
                          Abandonnez-le pour repartir des données et de l’affectation actuelles.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            if (!scoreDraft.discard()) return;
                            setHasUnsavedScore(false);
                            setHasRestoredScoreDraft(false);
                            setDraftOriginAssignment(null);
                            setScoreBaselineUpdatedAt(existingScore?.updated_at ?? null);
                            setScore(existingScore ? {
                              technique: existingScore.technique_quality || 0,
                              presentation: existingScore.score_presentation || 0,
                              accuracy: existingScore.score_accuracy || 0,
                              deductions: existingScore.deductions || 0,
                              notes: existingScore.judge_notes || '',
                            } : { ...DEFAULT_SCORE });
                          }}
                          className="mt-3 rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800"
                        >
                          Abandonner le brouillon et charger le score serveur
                        </button>
                      </div>
                    )}
                    {hasRestoredScoreDraft && !scoreDraftConflict && (
                      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                        <span>Le brouillon restauré reste local tant que vous ne le soumettez pas.</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (!scoreDraft.discard()) return;
                            setHasUnsavedScore(false);
                            setHasRestoredScoreDraft(false);
                            setDraftOriginAssignment(null);
                            setScoreBaselineUpdatedAt(existingScore?.updated_at ?? null);
                            setScore(existingScore ? {
                              technique: existingScore.technique_quality || 0,
                              presentation: existingScore.score_presentation || 0,
                              accuracy: existingScore.score_accuracy || 0,
                              deductions: existingScore.deductions || 0,
                              notes: existingScore.judge_notes || '',
                            } : { ...DEFAULT_SCORE });
                          }}
                          className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100"
                        >
                          Abandonner le brouillon restauré
                        </button>
                      </div>
                    )}
                    {existingScore?.is_locked && (
                      <div role="status" className="mb-5 rounded-xl border border-slate-200 bg-slate-100 p-3 text-sm text-slate-700">
                        Ce score est verrouillé. Les modifications et nouvelles soumissions sont désactivées.
                      </div>
                    )}
                    {ruleProfileError && (
                      <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" data-testid="warning-poomsae-rule-profile">
                        {ruleProfileError}
                      </div>
                    )}
                    {!ruleSnapshot && !ruleProfileError && (
                      <div role="note" className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700" data-testid="notice-poomsae-legacy-rules">
                        Aucun profil WT versionné n’est associé à cet événement. Le barème historique de l’application est utilisé.
                      </div>
                    )}
                    {ruleSnapshot?.discipline === 'Poomsae' && (
                      <div className="mb-4 space-y-2">
                        <div role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900" data-testid="status-poomsae-rule-profile">
                          Profil WT {selectedPerformance === 'freestyle' ? 'freestyle' : 'reconnu'} · {ruleSnapshot.version} · effet {new Date(`${ruleSnapshot.effectiveOn}T00:00:00`).toLocaleDateString('fr-FR')}
                        </div>
                        {poomsaeRules && (
                          <div role="note" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900" data-testid="notice-poomsae-panel-size">
                            Le calcul officiel prend en charge les jurys de 5 ou 7 juges. Affectation actuelle : {assignedPanelSize ?? 'non définie'} juge(s).
                          </div>
                        )}
                      </div>
                    )}
                    <div className={`grid ${scoreComponents.length === 2 ? 'grid-cols-2' : 'grid-cols-3'} gap-6 mb-6`}>
                      {scoreComponents.map(component => (
                        <ScoreStepper
                          key={component.key}
                          label={component.label}
                          value={score[component.key]}
                          onChange={value => updateScore(current => ({ ...current, [component.key]: value }))}
                          max={scoreLimits ? scoreLimits[component.key] : 10}
                          step={0.1}
                          color={component.color}
                          disabled={scoreInputDisabled}
                        />
                      ))}
                    </div>

                    {/* Deductions */}
                    <div className="flex items-center gap-4 mb-5 p-3 bg-red-50 rounded-xl border border-red-100">
                      <div className="flex-1">
                        <p className="text-xs font-semibold text-red-600 uppercase tracking-wider mb-0.5">Déductions</p>
                        <p className="text-xs text-red-400">Pénalités, sorties de zone, etc.</p>
                      </div>
                      <ScoreStepper
                        label=""
                        value={score.deductions}
                        onChange={v => updateScore(s => ({ ...s, deductions: v }))}
                        max={10}
                        step={0.1}
                        color="red"
                        disabled={scoreInputDisabled}
                      />
                    </div>

                    {/* Total */}
                    <div className="flex items-center justify-between p-4 bg-slate-800 rounded-xl mb-5">
                      <div>
                        <p className="text-xs text-slate-400 uppercase tracking-wider">Score Total</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {scoreComponents.map(component => score[component.key].toFixed(1)).join(' + ')}
                          {score.deductions > 0 && ` − ${score.deductions.toFixed(1)}`}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-3xl font-bold text-white">{total.toFixed(2)}</p>
                        <p className="text-xs text-slate-400">/ {scoreMaximum.toFixed(2)}</p>
                      </div>
                    </div>

                    {/* Notes */}
                    <textarea
                      value={score.notes}
                      onChange={e => updateScore(s => ({ ...s, notes: e.target.value }))}
                      placeholder="Notes optionnelles (observations, remarques juge...)"
                      rows={2}
                      disabled={scoreInputDisabled}
                      className="w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none mb-4 text-slate-700 placeholder-slate-400"
                    />

                    {/* Save button */}
                    <button
                      onClick={handleSave}
                      disabled={saving || !assignedJudgeNumber || scoreInputDisabled}
                      className="w-full flex items-center justify-center gap-2 py-3.5 bg-primary-500 hover:bg-primary-600 text-white font-semibold rounded-xl transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
                    >
                      {saving ? (
                        <><Loader2 size={16} className="animate-spin" /> Synchronisation...</>
                      ) : (
                        <><Zap size={16} /> Sauvegarder & Synchroniser</>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {!selectedCompId && (
            <div className="bg-white rounded-2xl border border-dashed border-slate-200 flex flex-col items-center justify-center py-16 text-slate-400">
              <Trophy size={40} className="mb-3 opacity-30" />
              <p className="text-sm font-medium">Sélectionnez une compétition pour commencer</p>
              <p className="text-xs mt-1 opacity-70">Les compétiteurs Poomsae approuvés apparaîtront ici</p>
            </div>
          )}
        </div>

        {/* ── RIGHT: Live Scoreboard ── */}
        <div className="flex flex-col gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden sticky top-4">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center">
                  <Trophy size={14} className="text-amber-600" />
                </div>
                <span className="text-sm font-bold text-slate-700">Tableau de Scores Live</span>
              </div>
              <div className="flex items-center gap-2">
                {realtimeConnected && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
                <button
                  onClick={loadSavedScores}
                  className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors"
                  title="Actualiser"
                >
                  <RefreshCw size={13} className="text-slate-500" />
                </button>
              </div>
            </div>

            {/* Score legend */}
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-400" /> Technique</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400" /> Présentation</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary-400" /> Précision</span>
            </div>

            <div className="p-3 flex flex-col gap-2 max-h-[calc(100vh-280px)] overflow-y-auto">
              {liveBoard.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                  <Eye size={28} className="mb-2 opacity-30" />
                  <p className="text-xs text-center">Les scores apparaîtront ici<br />en temps réel</p>
                </div>
              ) : (
                liveBoard.map((entry, idx) => (
                  <ScoreboardRow key={entry.reg_id} entry={entry} rank={idx + 1} />
                ))
              )}
            </div>

            {liveBoard.length > 0 && (
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50">
                <p className="text-xs text-slate-400 text-center">
                  {liveBoard.length} compétiteur{liveBoard.length > 1 ? 's' : ''} noté{liveBoard.length > 1 ? 's' : ''} · Visible athlètes & coaches
                </p>
              </div>
            )}
          </div>

          {/* Quick stats */}
          {liveBoard.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Statistiques Rapides</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-slate-800">{liveBoard[0]?.total.toFixed(2) || '—'}</p>
                  <p className="text-xs text-slate-400">Meilleur score</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-slate-800">
                    {liveBoard.length > 0
                      ? (liveBoard.reduce((s, e) => s + e.total, 0) / liveBoard.length).toFixed(2)
                      : '—'}
                  </p>
                  <p className="text-xs text-slate-400">Moyenne</p>
                </div>
                <div className="bg-purple-50 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-purple-700">
                    {liveBoard.length > 0
                      ? (liveBoard.reduce((s, e) => s + e.technique, 0) / liveBoard.length).toFixed(1)
                      : '—'}
                  </p>
                  <p className="text-xs text-purple-400">Moy. Technique</p>
                </div>
                <div className="bg-blue-50 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-blue-700">
                    {liveBoard.length > 0
                      ? (liveBoard.reduce((s, e) => s + e.presentation, 0) / liveBoard.length).toFixed(1)
                      : '—'}
                  </p>
                  <p className="text-xs text-blue-400">Moy. Présentation</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
