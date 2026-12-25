'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { Shield, Swords, Star, Zap, Plus, Minus, Save, RefreshCw, Wifi, WifiOff, AlertTriangle, CheckCircle2, Flag, X, Crown, RotateCcw, Play, Pause, Send, Layers, Activity, CloudOff, UploadCloud } from 'lucide-react';
import {
  enqueueScore, getQueue, updateQueuedScore, archiveQueuedScoreAfterConflictReview, clearSyncedScores, cachePairings, readCachedPairingsRecord,
  cacheCompetitions, readCachedCompetitions, isNetworkError, createOfflineActionId,
  hasUnassignedLegacyScoreQueue, adoptUnassignedLegacyScoreQueue, OfflineScoreConflictError, QueuedScore,
  summarizeOfflineScoreQueue,
} from '@/lib/offlineScoreQueue';
import { useScoreDraft, type ScoreDraftRecovery } from '@/hooks/useScoreDraft';
import { getUnsavedWork, useUnsavedWork } from '@/lib/unsavedWorkRegistry';
import {
  listScoreDrafts,
  subscribeToScoreDrafts,
  type ScoreDraftScope,
  type StoredScoreDraft,
} from '@/lib/scoreDraftStore';
import {
  hasPairingScoreConflict,
  snapshotPairingForScoreDraft,
  type PairingScoreSnapshot,
} from '@/lib/liveScoreDraftConflict';
import { insertBoutEvent } from '@/lib/boutJournal';
import {
  LATE_SPECIAL_GAMJEOM_REASONS,
  effectiveKyorugiScore,
  gamJeomAwardPoints,
  gamJeomAwardPointsForEntries,
  isKyorugiLastTenSeconds,
  type KyorugiRuleSet,
  type LateSpecialGamJeomEntry,
  type LateSpecialGamJeomReason,
} from '@/lib/competitionRuleProfiles';
import { useCompetitionRuleSnapshot } from '@/hooks/useCompetitionRuleSnapshot';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type BoutWinner = 'red' | 'blue' | 'draw' | 'none';
type DecisionType = 'points' | 'gam_jeom' | 'superiority' | 'disqualification' | 'withdrawal' | 'knockout';

interface Competition { id: string; name: string; discipline?: string; }
interface MatchPairing {
  id: string;
  competition_id: string;
  category_name?: string;
  athlete_red?: string;
  athlete_blue?: string;
  athlete_name?: string;
  club?: string;
  round_name?: string;
  tatami_number?: number;
  status?: string;
  winner_name?: string | null;
  score_red?: string | null;
  score_blue?: string | null;
}

interface PairingRow {
  id: string;
  competition_id: string;
  weight_category?: string | null;
  belt_grade?: string | null;
  age_category?: string | null;
  gender?: string | null;
  round_number?: number | null;
  match_number?: number | null;
  athlete1_name?: string | null;
  athlete2_name?: string | null;
  athlete1_club?: string | null;
  tatami?: string | null;
  status?: string | null;
  winner_name?: string | null;
  score_athlete1?: string | null;
  score_athlete2?: string | null;
  is_bye?: boolean | null;
}

function mapPairingRow(r: PairingRow, discipline: Discipline): MatchPairing {
  const category = discipline === 'kyorugi'
    ? [r.weight_category, r.age_category, r.gender].filter(Boolean).join(' · ')
    : [r.belt_grade, r.age_category, r.gender].filter(Boolean).join(' · ');
  const tatamiNum = r.tatami ? parseInt(String(r.tatami).replace(/\D/g, ''), 10) : NaN;
  return {
    id: r.id,
    competition_id: r.competition_id,
    category_name: category || undefined,
    athlete_red: r.athlete1_name || undefined,
    athlete_blue: r.athlete2_name || undefined,
    athlete_name: r.athlete1_name || undefined,
    club: r.athlete1_club || undefined,
    round_name: r.round_number ? `Round ${r.round_number} · Match ${r.match_number ?? 1}` : undefined,
    tatami_number: Number.isNaN(tatamiNum) ? undefined : tatamiNum,
    status: r.status || undefined,
    winner_name: r.winner_name || null,
    score_red: r.score_athlete1 || null,
    score_blue: r.score_athlete2 || null,
  };
}

const PAIRING_TABLE: Record<Discipline, string> = {
  kyorugi: 'kyorugi_match_pairings',
  poomsae: 'poomsae_match_pairings',
  casse: 'casse_match_pairings',
};

interface KyorugiState {
  red_score: number; blue_score: number;
  red_gam_jeom: number; blue_gam_jeom: number;
  late_special_gam_jeoms: LateSpecialGamJeomEntry[];
  kyorugi_rules_snapshot: KyorugiRuleSet | null;
  red_punch: number; red_kick_body: number; red_kick_head: number;
  blue_punch: number; blue_kick_body: number; blue_kick_head: number;
  round: number; time_remaining: number; is_running: boolean;
  winner: BoutWinner; decision: DecisionType; notes: string;
}

interface PoomsaeScore {
  athlete_name: string; club: string; poomsae_name: string;
  accuracy: number; presentation: number; deduction: number;
}

interface CasseAttempt {
  athlete_name: string; club: string; technique: string;
  board_thickness: string; boards_broken: number; boards_attempted: number;
  power_score: number; technique_score: number; success: boolean; notes: string;
}

interface LiveScoreDraftValue<T> {
  payload: T;
  pairingBaseline: PairingScoreSnapshot | null;
}

function liveScoreDraftScope(
  userId: string,
  competitionId: string,
  discipline: Discipline,
  pairing: MatchPairing | null,
): ScoreDraftScope | null {
  if (!userId || !competitionId) return null;
  return {
    userId,
    competitionId,
    slotId: `live:${discipline}:${pairing?.id ?? 'free-entry'}`,
    discipline,
    tatamiNumber: pairing?.tatami_number ?? null,
    tatamiLabel: pairing?.tatami_number ? `Tatami ${pairing.tatami_number}` : null,
    categoryName: pairing?.category_name || 'Saisie libre',
    roundName: pairing?.round_name || 'Saisie libre',
    matchId: pairing?.id ?? 'free-entry',
  };
}

// ─── Constants ────────────────────────────────────────────────────────────────
const GAM_JEOM_DISQ = 10;
const PUNCH_PTS = 1;
const KICK_BODY_PTS = 2;
const KICK_HEAD_PTS = 3;

const DECISION_LABELS: Record<DecisionType, string> = {
  points: 'Points', gam_jeom: 'Gam-Jeom',
  superiority: 'Supériorité technique', disqualification: 'Disqualification',
  withdrawal: 'Abandon', knockout: 'KO / Blessure',
};

const TECHNIQUES_CASSE = [
  'Coup de pied retourné', 'Coup de pied sauté', 'Coup de pied retourné sauté',
  'Coup de pied 540°', 'Coup de pied axe', 'Coup de pied latéral',
  'Coup de pied circulaire', 'Coup de poing', 'Coup de tranchant',
];
const BOARD_THICKNESSES = ['1 cm', '1.5 cm', '2 cm', '2.5 cm', '3 cm'];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function defaultKyorugi(rulesSnapshot: KyorugiRuleSet | null = null): KyorugiState {
  return {
    red_score: 0, blue_score: 0, red_gam_jeom: 0, blue_gam_jeom: 0,
    late_special_gam_jeoms: [],
    kyorugi_rules_snapshot: rulesSnapshot,
    red_punch: 0, red_kick_body: 0, red_kick_head: 0,
    blue_punch: 0, blue_kick_body: 0, blue_kick_head: 0,
    round: 1, time_remaining: 120, is_running: false,
    winner: 'none', decision: 'points', notes: '',
  };
}

function defaultPoomsae(): PoomsaeScore {
  return { athlete_name: '', club: '', poomsae_name: '', accuracy: 0, presentation: 0, deduction: 0 };
}

function defaultCasse(): CasseAttempt {
  return {
    athlete_name: '', club: '', technique: TECHNIQUES_CASSE[0],
    board_thickness: BOARD_THICKNESSES[0], boards_broken: 0, boards_attempted: 1,
    power_score: 0, technique_score: 0, success: false, notes: '',
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function NumInput({ label, value, onChange, min = 0, max, step = 1, disabled }: {
  label: string; value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number; disabled?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs sm:text-sm font-semibold text-slate-500 uppercase tracking-wide text-center leading-tight">{label}</span>
      <div className="flex items-center gap-2">
        <button onClick={() => onChange(Math.max(min, value - step))} disabled={disabled || value <= min}
          aria-label={`${label} moins`}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-slate-200 hover:bg-slate-300 active:bg-slate-400 text-slate-700 flex items-center justify-center font-bold disabled:opacity-40 touch-manipulation select-none transition-colors">
          <Minus size={20} />
        </button>
        <span className="w-10 sm:w-12 text-center text-2xl sm:text-3xl font-black text-slate-800 tabular-nums">{value}</span>
        <button onClick={() => onChange(max !== undefined ? Math.min(max, value + step) : value + step)} disabled={disabled}
          aria-label={`${label} plus`}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-slate-700 hover:bg-slate-800 active:bg-slate-900 text-white flex items-center justify-center font-bold disabled:opacity-40 touch-manipulation select-none transition-colors">
          <Plus size={20} />
        </button>
      </div>
    </div>
  );
}

function LiveScoreDraftRecovery<T>({
  recovery,
  conflict,
  onRestore,
  onDiscard,
}: {
  recovery: ScoreDraftRecovery<LiveScoreDraftValue<T>>;
  conflict: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  if (recovery.status === 'none') return null;
  const draft = recovery.status === 'available' ? recovery.draft : null;
  return (
    <div role="alert" className={`rounded-xl border p-3 ${conflict ? 'border-red-300 bg-red-50 text-red-900' : 'border-amber-300 bg-amber-50 text-amber-950'}`}>
      <p className="text-sm font-bold">
        {conflict ? 'Le combat a changé depuis ce brouillon.' : 'Un brouillon local a été retrouvé.'}
      </p>
      {draft ? (
        <p className="mt-1 text-xs">
          Enregistré le {new Date(draft.savedAt).toLocaleString('fr-FR')}. Il ne sera pas envoyé sans votre action.
        </p>
      ) : (
        <p className="mt-1 text-xs">{recovery.status === 'error' ? recovery.message : 'Le brouillon n’est pas disponible.'}</p>
      )}
      {conflict && <p className="mt-1 text-xs">Le score serveur reste inchangé. Supprimez ce brouillon après vérification pour reprendre la saisie actuelle.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {draft && !conflict && (
          <button type="button" onClick={onRestore} className="min-h-11 rounded-lg bg-[#1e3a5f] px-3 py-2 text-xs font-bold text-white hover:bg-[#2d5a8e]">
            Restaurer le brouillon
          </button>
        )}
        {draft && (
          <button type="button" onClick={onDiscard} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
            Supprimer le brouillon
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Kyorugi Panel ────────────────────────────────────────────────────────────
function KyorugiPanel({ pairing, scope, onSubmit, saving, rules, ruleProfileError }: {
  pairing: MatchPairing | null;
  scope: ScoreDraftScope | null;
  onSubmit: (data: KyorugiState) => Promise<boolean>;
  saving: boolean;
  rules: KyorugiRuleSet;
  ruleProfileError: string | null;
}) {
  const [state, setState] = useState<KyorugiState>(() => defaultKyorugi(rules));
  const [hasEdited, setHasEdited] = useState(false);
  const [lateGamJeomReasonBySide, setLateGamJeomReasonBySide] = useState<Record<'red' | 'blue', LateSpecialGamJeomReason>>({
    red: 'boundary_crossing',
    blue: 'boundary_crossing',
  });
  const [draftBaseline, setDraftBaseline] = useState(() => snapshotPairingForScoreDraft(pairing));
  const [showConfirm, setShowConfirm] = useState(false);
  const [autoAlert, setAutoAlert] = useState<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const currentPairingSnapshot = useMemo(() => snapshotPairingForScoreDraft(pairing), [pairing]);
  const draftValue = useMemo<LiveScoreDraftValue<KyorugiState>>(
    () => ({ payload: state, pairingBaseline: draftBaseline }),
    [state, draftBaseline],
  );
  const scoreDraft = useScoreDraft(scope, draftValue, hasEdited);
  useUnsavedWork(
    `arbitre-live-kyorugi-${scope?.userId ?? 'anonymous'}-${scope?.competitionId ?? 'none'}-${scope?.slotId ?? 'none'}`,
    'Score Kyorugi en cours',
    hasEdited && !scoreDraft.isPersisted,
  );

  const syncScore = useCallback((s: KyorugiState): KyorugiState => ({
    ...s,
    kyorugi_rules_snapshot: s.kyorugi_rules_snapshot ?? rules,
    red_score: s.red_punch * PUNCH_PTS + s.red_kick_body * KICK_BODY_PTS + s.red_kick_head * KICK_HEAD_PTS,
    blue_score: s.blue_punch * PUNCH_PTS + s.blue_kick_body * KICK_BODY_PTS + s.blue_kick_head * KICK_HEAD_PTS,
    late_special_gam_jeoms: Array.isArray(s.late_special_gam_jeoms)
      ? s.late_special_gam_jeoms.map(entry => ({
        ...entry,
        awardedPoints: Number.isFinite(entry.awardedPoints) ? entry.awardedPoints : rules.penalties.lastTenSecondsSpecialGamJeomPoints,
      }))
      : [],
  }), [rules]);

  const update = useCallback((patch: Partial<KyorugiState>) => {
    if (!hasEdited) setDraftBaseline(currentPairingSnapshot);
    setHasEdited(true);
    setState(prev => {
      const next = syncScore({ ...prev, ...patch });
      const activeRules = next.kyorugi_rules_snapshot ?? rules;
      const lateRedCount = next.late_special_gam_jeoms.filter(entry => entry.side === 'red').length;
      const lateBlueCount = next.late_special_gam_jeoms.filter(entry => entry.side === 'blue').length;
      next.red_gam_jeom = Math.max(next.red_gam_jeom, lateRedCount);
      next.blue_gam_jeom = Math.max(next.blue_gam_jeom, lateBlueCount);
      // Auto disqualification
      if (next.red_gam_jeom >= activeRules.penalties.disqualificationAtGamJeom) {
        setAutoAlert(`🔴 Rouge disqualifié — ${activeRules.penalties.disqualificationAtGamJeom} Gam-Jeom atteints`);
        return { ...next, winner: 'blue', decision: 'disqualification' };
      }
      if (next.blue_gam_jeom >= activeRules.penalties.disqualificationAtGamJeom) {
        setAutoAlert(`🔵 Bleu disqualifié — ${activeRules.penalties.disqualificationAtGamJeom} Gam-Jeom atteints`);
        return { ...next, winner: 'red', decision: 'disqualification' };
      }
      // Technical superiority
      const redAward = gamJeomAwardPointsForEntries(
        activeRules, next.blue_gam_jeom, next.late_special_gam_jeoms.filter(entry => entry.side === 'blue'),
      );
      const blueAward = gamJeomAwardPointsForEntries(
        activeRules, next.red_gam_jeom, next.late_special_gam_jeoms.filter(entry => entry.side === 'red'),
      );
      const effectiveRed = effectiveKyorugiScore(next.red_score, redAward);
      const effectiveBlue = effectiveKyorugiScore(next.blue_score, blueAward);
      const gap = Math.abs(effectiveRed - effectiveBlue);
      if (gap >= activeRules.penalties.pointGap) {
        const w: BoutWinner = effectiveRed > effectiveBlue ? 'red' : 'blue';
        setAutoAlert(`Supériorité technique — écart de ${gap} points`);
        return { ...next, winner: w, decision: 'superiority' };
      }
      return next;
    });
  }, [syncScore, hasEdited, currentPairingSnapshot, rules]);

  const activeRules = state.kyorugi_rules_snapshot ?? rules;
  const redLateGamJeomCount = state.late_special_gam_jeoms.filter(entry => entry.side === 'red').length;
  const blueLateGamJeomCount = state.late_special_gam_jeoms.filter(entry => entry.side === 'blue').length;
  const redPenaltyPoints = gamJeomAwardPointsForEntries(
    activeRules, state.blue_gam_jeom, state.late_special_gam_jeoms.filter(entry => entry.side === 'blue'),
  );
  const bluePenaltyPoints = gamJeomAwardPointsForEntries(
    activeRules, state.red_gam_jeom, state.late_special_gam_jeoms.filter(entry => entry.side === 'red'),
  );
  const effectiveRedScore = effectiveKyorugiScore(state.red_score, redPenaltyPoints);
  const effectiveBlueScore = effectiveKyorugiScore(state.blue_score, bluePenaltyPoints);

  const addLateSpecialGamJeom = (side: 'red' | 'blue') => {
    if (!isKyorugiLastTenSeconds(state.time_remaining)) return;
    const currentCount = side === 'red' ? state.red_gam_jeom : state.blue_gam_jeom;
    if (currentCount >= activeRules.penalties.disqualificationAtGamJeom) return;
    const entry: LateSpecialGamJeomEntry = {
      id: createOfflineActionId(),
      side,
      reason: lateGamJeomReasonBySide[side],
      timeRemainingSeconds: state.time_remaining,
      awardedPoints: gamJeomAwardPoints(activeRules, true, true),
    };
    const lateSpecials = [...state.late_special_gam_jeoms, entry];
    if (side === 'red') update({ red_gam_jeom: currentCount + 1, late_special_gam_jeoms: lateSpecials });
    else update({ blue_gam_jeom: currentCount + 1, late_special_gam_jeoms: lateSpecials });
  };

  const removeLateSpecialGamJeom = (entry: LateSpecialGamJeomEntry) => {
    const lateSpecials = state.late_special_gam_jeoms.filter(item => item.id !== entry.id);
    if (entry.side === 'red') update({ red_gam_jeom: Math.max(0, state.red_gam_jeom - 1), late_special_gam_jeoms: lateSpecials });
    else update({ blue_gam_jeom: Math.max(0, state.blue_gam_jeom - 1), late_special_gam_jeoms: lateSpecials });
  };

  useEffect(() => {
    if (state.is_running) {
      timerRef.current = setInterval(() => {
        setState(prev => {
          if (prev.time_remaining <= 0) {
            clearInterval(timerRef.current!);
            return { ...prev, is_running: false };
          }
          return { ...prev, time_remaining: prev.time_remaining - 1 };
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [state.is_running]);

  const savedBaseline = scoreDraft.recovery.status === 'available'
    ? scoreDraft.recovery.draft.value.pairingBaseline
    : draftBaseline;
  const pairingConflict = (hasEdited || scoreDraft.recovery.status === 'available')
    && hasPairingScoreConflict(savedBaseline, currentPairingSnapshot);
  const discardDraft = () => {
    if (!scoreDraft.discard()) return;
    setState(defaultKyorugi(rules));
    setDraftBaseline(currentPairingSnapshot);
    setHasEdited(false);
    setAutoAlert(null);
    setShowConfirm(false);
  };
  const restoreDraft = () => {
    if (scoreDraft.recovery.status !== 'available' || pairingConflict) return;
    setState(syncScore({ ...scoreDraft.recovery.draft.value.payload, is_running: false }));
    setDraftBaseline(scoreDraft.recovery.draft.value.pairingBaseline);
    setHasEdited(true);
    scoreDraft.markRestored();
  };
  const confirmSubmit = async () => {
    setShowConfirm(false);
    if (!await onSubmit(state)) return;
    scoreDraft.clearAfterSubmit();
    setState(defaultKyorugi(rules));
    setDraftBaseline(currentPairingSnapshot);
    setHasEdited(false);
    setAutoAlert(null);
  };

  const redName = pairing?.athlete_red || 'Rouge';
  const blueName = pairing?.athlete_blue || 'Bleu';
  const timerColor = state.time_remaining <= 30 ? 'text-red-500' : state.time_remaining <= 60 ? 'text-amber-500' : 'text-white';
  const inLateGamJeomWindow = isKyorugiLastTenSeconds(state.time_remaining);
  const reasonLabel = (reason: LateSpecialGamJeomReason) =>
    LATE_SPECIAL_GAMJEOM_REASONS.find(item => item.value === reason)?.label ?? reason;

  if (scoreDraft.recovery.status === 'available') {
    return (
      <div className="space-y-3">
        <LiveScoreDraftRecovery
          recovery={scoreDraft.recovery}
          conflict={pairingConflict}
          onRestore={restoreDraft}
          onDiscard={discardDraft}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {ruleProfileError && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          Profil WT non chargé ({ruleProfileError}). Les valeurs programmées sont utilisées; vérifiez le profil de la compétition avant de confirmer.
        </div>
      )}
      {scoreDraft.storageError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {scoreDraft.storageError}
        </div>
      )}
      {scoreDraft.recovery.status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {scoreDraft.recovery.message} Le contenu illisible reste conservé sans modification.
        </div>
      )}
      {pairingConflict && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-bold">Conflit : l’état du combat a changé depuis cette saisie.</p>
          <p className="mt-1 text-xs">Le résultat serveur ne sera pas remplacé. Supprimez le brouillon après vérification avant de continuer.</p>
          <button type="button" onClick={discardDraft} className="mt-3 min-h-11 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white">
            Abandonner ce brouillon
          </button>
        </div>
      )}
      {autoAlert && (
        <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-300 rounded-xl">
          <AlertTriangle size={16} className="text-amber-600 flex-shrink-0" />
          <span className="text-sm font-bold text-amber-800 flex-1">{autoAlert}</span>
          <button onClick={() => setAutoAlert(null)} className="p-1 rounded-lg hover:bg-amber-100 text-amber-500 touch-manipulation"><X size={14} /></button>
        </div>
      )}

      {/* Timer */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-4 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-4">
          <div className="bg-slate-700/60 rounded-xl px-3 py-2">
            <div className="text-xs font-semibold text-slate-400 mb-0.5">Round</div>
            <div className="flex items-center gap-1.5">
              <button onClick={() => update({ round: Math.max(1, state.round - 1) })} aria-label="Round précédent" className="w-11 h-11 rounded-lg bg-slate-600/60 text-slate-200 hover:text-white flex items-center justify-center touch-manipulation select-none"><Minus size={18} /></button>
              <span className="text-white font-black text-2xl w-7 text-center">{state.round}</span>
              <button onClick={() => update({ round: Math.min(4, state.round + 1) })} aria-label="Round suivant" className="w-11 h-11 rounded-lg bg-slate-600/60 text-slate-200 hover:text-white flex items-center justify-center touch-manipulation select-none"><Plus size={18} /></button>
            </div>
          </div>
          <div>
            <div className={`text-5xl sm:text-6xl font-black tabular-nums tracking-tight ${timerColor}`}>{formatTime(state.time_remaining)}</div>
            <div className="text-xs text-slate-500 mt-0.5">Temps restant</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => update({ is_running: !state.is_running })}
            aria-label={state.is_running ? 'Pause' : 'Démarrer'}
            className={`h-16 w-16 sm:h-20 sm:w-20 rounded-2xl flex items-center justify-center font-bold transition-all touch-manipulation select-none shadow-md ${state.is_running ? 'bg-amber-500 hover:bg-amber-400 text-white' : 'bg-emerald-500 hover:bg-emerald-400 text-white'}`}>
            {state.is_running ? <Pause size={28} /> : <Play size={28} />}
          </button>
          <button onClick={() => update({ time_remaining: 120, is_running: false })}
            aria-label="Réinitialiser le chrono"
            className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-slate-700 hover:bg-slate-600 text-slate-300 flex items-center justify-center touch-manipulation select-none transition-colors">
            <RotateCcw size={22} />
          </button>
        </div>
      </div>
      {inLateGamJeomWindow && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          Dernières 10 secondes : franchissement de la ligne, chute ou fuite/évitement = un Gam-Jeom et {activeRules.penalties.lastTenSecondsSpecialGamJeomPoints} points pour l’adversaire.
        </div>
      )}

      {/* Scoreboard */}
      <div className="grid grid-cols-1 min-[560px]:grid-cols-3 gap-3">
        {/* Red */}
        <div className="bg-gradient-to-b from-red-50 to-red-100/50 border border-red-200 rounded-2xl p-4 space-y-3">
          <div className="text-center">
            <div className="text-xs font-bold text-red-500 uppercase tracking-wide mb-1 truncate">🔴 {redName}</div>
            <div className="text-5xl font-black text-red-600 tabular-nums">{effectiveRedScore}</div>
            <div className="text-[10px] text-red-400">Effectif · {state.red_score} technique + {redPenaltyPoints} pénalité</div>
            <div className="text-xs text-red-400 mt-1 font-semibold">GJ: {state.red_gam_jeom}</div>
          </div>
          <div className="space-y-2 pt-2 border-t border-red-200">
            <div className="text-xs font-bold text-red-500 text-center">Frappes</div>
            <NumInput label={`Poing +${PUNCH_PTS}pt`} value={state.red_punch} onChange={v => update({ red_punch: v })} />
            <NumInput label={`Corps +${KICK_BODY_PTS}pts`} value={state.red_kick_body} onChange={v => update({ red_kick_body: v })} />
            <NumInput label={`Tête +${KICK_HEAD_PTS}pts`} value={state.red_kick_head} onChange={v => update({ red_kick_head: v })} />
          </div>
          <div className="pt-2 border-t border-red-200">
            <div className="text-xs font-bold text-red-500 text-center mb-1">Gam-Jeom</div>
            <NumInput label="Pénalités" value={state.red_gam_jeom} onChange={v => update({ red_gam_jeom: Math.max(v, redLateGamJeomCount) })} max={activeRules.penalties.disqualificationAtGamJeom} />
            <label className="mt-2 block text-[10px] font-semibold text-red-700">Motif du Gam-Jeom tardif</label>
            <select
              value={lateGamJeomReasonBySide.red}
              onChange={e => setLateGamJeomReasonBySide(prev => ({ ...prev, red: e.target.value as LateSpecialGamJeomReason }))}
              className="mt-1 w-full rounded-lg border border-red-200 bg-white px-2 py-2 text-xs text-slate-700"
            >
              {LATE_SPECIAL_GAMJEOM_REASONS.map(reason => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
            </select>
            <button
              type="button"
              onClick={() => addLateSpecialGamJeom('red')}
              disabled={!inLateGamJeomWindow || state.red_gam_jeom >= activeRules.penalties.disqualificationAtGamJeom || saving || pairingConflict}
              className="mt-2 min-h-11 w-full rounded-lg border border-red-300 bg-red-50 px-2 py-2 text-xs font-bold text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Ajouter un Gam-Jeom tardif (+{activeRules.penalties.lastTenSecondsSpecialGamJeomPoints} pts)
            </button>
            {state.late_special_gam_jeoms.filter(entry => entry.side === 'red').map(entry => (
              <button
                key={entry.id}
                type="button"
                onClick={() => removeLateSpecialGamJeom(entry)}
                aria-label={`Annuler le Gam-Jeom tardif: ${reasonLabel(entry.reason)}`}
                className="mt-1 flex min-h-10 w-full items-center justify-between gap-2 rounded-lg bg-red-100 px-2 py-1.5 text-left text-[10px] text-red-800"
              >
                <span>{reasonLabel(entry.reason)} · {formatTime(entry.timeRemainingSeconds)} · +{entry.awardedPoints}</span>
                <X size={12} />
              </button>
            ))}
          </div>
        </div>

        {/* Center */}
        <div className="flex flex-col items-center justify-center gap-3">
          <div className="text-xl font-black text-slate-300">VS</div>
          <div className="w-full space-y-1.5">
            <div className="text-xs font-semibold text-slate-500 text-center">Vainqueur</div>
            {(['red', 'blue', 'draw'] as BoutWinner[]).map(w => (
              <button key={w} onClick={() => update({ winner: w })}
                className={`w-full min-h-[48px] py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all touch-manipulation select-none ${state.winner === w
                  ? w === 'red' ? 'bg-red-500 text-white border-red-500 shadow-md' : w === 'blue' ? 'bg-blue-500 text-white border-blue-500 shadow-md' : 'bg-slate-600 text-white border-slate-600 shadow-md'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                {w === 'red' ? '🔴 Rouge' : w === 'blue' ? '🔵 Bleu' : '🤝 Nul'}
              </button>
            ))}
          </div>
          <div className="w-full">
            <div className="text-xs font-semibold text-slate-500 text-center mb-1">Décision</div>
            <select value={state.decision} onChange={e => update({ decision: e.target.value as DecisionType })}
              className="w-full min-h-[48px] px-2 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300">
              {Object.entries(DECISION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>

        {/* Blue */}
        <div className="bg-gradient-to-b from-blue-50 to-blue-100/50 border border-blue-200 rounded-2xl p-4 space-y-3">
          <div className="text-center">
            <div className="text-xs font-bold text-blue-500 uppercase tracking-wide mb-1 truncate">🔵 {blueName}</div>
            <div className="text-5xl font-black text-blue-600 tabular-nums">{effectiveBlueScore}</div>
            <div className="text-[10px] text-blue-400">Effectif · {state.blue_score} technique + {bluePenaltyPoints} pénalité</div>
            <div className="text-xs text-blue-400 mt-1 font-semibold">GJ: {state.blue_gam_jeom}</div>
          </div>
          <div className="space-y-2 pt-2 border-t border-blue-200">
            <div className="text-xs font-bold text-blue-500 text-center">Frappes</div>
            <NumInput label={`Poing +${PUNCH_PTS}pt`} value={state.blue_punch} onChange={v => update({ blue_punch: v })} />
            <NumInput label={`Corps +${KICK_BODY_PTS}pts`} value={state.blue_kick_body} onChange={v => update({ blue_kick_body: v })} />
            <NumInput label={`Tête +${KICK_HEAD_PTS}pts`} value={state.blue_kick_head} onChange={v => update({ blue_kick_head: v })} />
          </div>
          <div className="pt-2 border-t border-blue-200">
            <div className="text-xs font-bold text-blue-500 text-center mb-1">Gam-Jeom</div>
            <NumInput label="Pénalités" value={state.blue_gam_jeom} onChange={v => update({ blue_gam_jeom: Math.max(v, blueLateGamJeomCount) })} max={activeRules.penalties.disqualificationAtGamJeom} />
            <label className="mt-2 block text-[10px] font-semibold text-blue-700">Motif du Gam-Jeom tardif</label>
            <select
              value={lateGamJeomReasonBySide.blue}
              onChange={e => setLateGamJeomReasonBySide(prev => ({ ...prev, blue: e.target.value as LateSpecialGamJeomReason }))}
              className="mt-1 w-full rounded-lg border border-blue-200 bg-white px-2 py-2 text-xs text-slate-700"
            >
              {LATE_SPECIAL_GAMJEOM_REASONS.map(reason => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
            </select>
            <button
              type="button"
              onClick={() => addLateSpecialGamJeom('blue')}
              disabled={!inLateGamJeomWindow || state.blue_gam_jeom >= activeRules.penalties.disqualificationAtGamJeom || saving || pairingConflict}
              className="mt-2 min-h-11 w-full rounded-lg border border-blue-300 bg-blue-50 px-2 py-2 text-xs font-bold text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Ajouter un Gam-Jeom tardif (+{activeRules.penalties.lastTenSecondsSpecialGamJeomPoints} pts)
            </button>
            {state.late_special_gam_jeoms.filter(entry => entry.side === 'blue').map(entry => (
              <button
                key={entry.id}
                type="button"
                onClick={() => removeLateSpecialGamJeom(entry)}
                aria-label={`Annuler le Gam-Jeom tardif: ${reasonLabel(entry.reason)}`}
                className="mt-1 flex min-h-10 w-full items-center justify-between gap-2 rounded-lg bg-blue-100 px-2 py-1.5 text-left text-[10px] text-blue-800"
              >
                <span>{reasonLabel(entry.reason)} · {formatTime(entry.timeRemainingSeconds)} · +{entry.awardedPoints}</span>
                <X size={12} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Notes */}
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Notes arbitre</label>
        <textarea rows={2} value={state.notes} onChange={e => update({ notes: e.target.value })}
          placeholder="Observations, incidents, protestations..."
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none bg-white" />
      </div>

      <button onClick={() => setShowConfirm(true)} disabled={saving || state.winner === 'none' || pairingConflict}
        className="w-full min-h-[60px] py-4 rounded-2xl bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-xl transition-all touch-manipulation">
        {saving ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
        Soumettre le résultat Kyorugi
      </button>

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
                  <Flag size={18} className="text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Confirmer la soumission</h3>
                  <p className="text-xs text-slate-500">Résultat Kyorugi — Round {state.round}</p>
                </div>
              </div>
              <button onClick={() => setShowConfirm(false)} className="p-2.5 rounded-xl hover:bg-slate-100 text-slate-400 touch-manipulation"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl p-4">
                <div className="text-center">
                  <div className="text-xs font-semibold text-red-600 mb-1 truncate">🔴 {redName}</div>
                  <div className="text-3xl font-black text-red-600">{effectiveRedScore}</div>
                  <div className="text-[10px] text-slate-500">{state.red_score} technique + {redPenaltyPoints} pénalité</div>
                  {state.red_gam_jeom > 0 && <div className="text-xs text-red-400">GJ: {state.red_gam_jeom}</div>}
                </div>
                <div className="flex items-center justify-center"><span className="text-2xl font-black text-slate-300">—</span></div>
                <div className="text-center">
                  <div className="text-xs font-semibold text-blue-600 mb-1 truncate">🔵 {blueName}</div>
                  <div className="text-3xl font-black text-blue-600">{effectiveBlueScore}</div>
                  <div className="text-[10px] text-slate-500">{state.blue_score} technique + {bluePenaltyPoints} pénalité</div>
                  {state.blue_gam_jeom > 0 && <div className="text-xs text-blue-400">GJ: {state.blue_gam_jeom}</div>}
                </div>
              </div>
              <div className={`rounded-xl p-3 text-center border ${state.winner === 'red' ? 'bg-red-50 border-red-200' : state.winner === 'blue' ? 'bg-blue-50 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-center gap-2">
                  <Crown size={16} className={state.winner === 'red' ? 'text-red-500' : state.winner === 'blue' ? 'text-blue-500' : 'text-slate-400'} />
                  <span className={`font-bold text-sm ${state.winner === 'red' ? 'text-red-700' : state.winner === 'blue' ? 'text-blue-700' : 'text-slate-600'}`}>
                    {state.winner === 'red' ? redName : state.winner === 'blue' ? blueName : 'Match nul'} — {DECISION_LABELS[state.decision]}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setShowConfirm(false)} className="flex-1 min-h-[56px] py-3.5 rounded-xl border border-slate-200 text-base font-semibold text-slate-600 hover:bg-slate-50 touch-manipulation">Annuler</button>
              <button onClick={confirmSubmit} disabled={saving || pairingConflict}
                className="flex-1 min-h-[56px] py-3.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold hover:bg-[#2d5a8e] disabled:opacity-50 flex items-center justify-center gap-2 touch-manipulation">
                {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Poomsae Panel ────────────────────────────────────────────────────────────
function PoomsaePanel({ pairing, onSubmit, saving }: {
  pairing: MatchPairing | null; onSubmit: (scores: PoomsaeScore[]) => void; saving: boolean;
}) {
  const [athletes, setAthletes] = useState<PoomsaeScore[]>([defaultPoomsae()]);
  const [errors, setErrors] = useState<string[]>([]);

  const updateAthlete = (idx: number, patch: Partial<PoomsaeScore>) =>
    setAthletes(prev => prev.map((a, i) => i === idx ? { ...a, ...patch } : a));

  const handleSubmit = () => {
    const allErrors: string[] = [];
    athletes.forEach((a, i) => {
      if (!a.athlete_name.trim()) allErrors.push(`Athlète ${i + 1}: Nom requis`);
      if (a.accuracy < 0 || a.accuracy > 10) allErrors.push(`Athlète ${i + 1}: Précision entre 0 et 10`);
      if (a.presentation < 0 || a.presentation > 10) allErrors.push(`Athlète ${i + 1}: Présentation entre 0 et 10`);
    });
    if (allErrors.length > 0) { setErrors(allErrors); return; }
    setErrors([]);
    onSubmit(athletes);
  };

  const inputCls = 'w-full min-h-[48px] px-3 py-2.5 rounded-xl border border-slate-200 text-base text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-300 bg-white';

  return (
    <div className="space-y-4">
      {athletes.map((a, idx) => {
        const finalScore = a.accuracy + a.presentation - a.deduction;
        return (
          <div key={idx} className="bg-gradient-to-b from-purple-50 to-purple-100/30 border border-purple-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-purple-600 text-white text-xs font-black flex items-center justify-center">{idx + 1}</div>
                <span className="text-sm font-bold text-purple-800">Athlète {idx + 1}</span>
              </div>
              {athletes.length > 1 && (
                <button onClick={() => setAthletes(prev => prev.filter((_, i) => i !== idx))}
                  className="w-11 h-11 rounded-xl hover:bg-purple-200 text-purple-500 flex items-center justify-center touch-manipulation"><X size={18} /></button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nom *</label>
                <input className={inputCls} placeholder="Nom complet" value={a.athlete_name}
                  onChange={e => updateAthlete(idx, { athlete_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club</label>
                <input className={inputCls} placeholder="Club" value={a.club}
                  onChange={e => updateAthlete(idx, { club: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Poomsae exécuté</label>
              <input className={inputCls} placeholder="ex: Taegeuk 5, Koryo, Keumgang..." value={a.poomsae_name}
                onChange={e => updateAthlete(idx, { poomsae_name: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Précision (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.accuracy || ''} onChange={e => updateAthlete(idx, { accuracy: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Présentation (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.presentation || ''} onChange={e => updateAthlete(idx, { presentation: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Déduction</label>
                <input type="number" step="0.1" min="0" className={inputCls} placeholder="0.0"
                  value={a.deduction || ''} onChange={e => updateAthlete(idx, { deduction: parseFloat(e.target.value) || 0 })} />
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 flex items-center justify-between border border-purple-200">
              <span className="text-xs font-semibold text-purple-600">Score final</span>
              <span className={`text-2xl font-black ${finalScore >= 0 ? 'text-purple-700' : 'text-red-600'}`}>{finalScore.toFixed(2)}</span>
            </div>
          </div>
        );
      })}

      <button onClick={() => setAthletes(prev => [...prev, defaultPoomsae()])}
        className="w-full min-h-[56px] py-3 rounded-xl border-2 border-dashed border-purple-300 text-purple-600 text-base font-semibold hover:bg-purple-50 flex items-center justify-center gap-2 touch-manipulation transition-colors">
        <Plus size={16} /> Ajouter un athlète
      </button>

      {errors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1">
          {errors.map((e, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-red-700">
              <AlertTriangle size={12} className="flex-shrink-0" />{e}
            </div>
          ))}
        </div>
      )}

      <button onClick={handleSubmit} disabled={saving}
        className="w-full min-h-[60px] py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-purple-800 text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-xl transition-all touch-manipulation">
        {saving ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
        Soumettre les scores Poomsae
      </button>
    </div>
  );
}

// ─── Casse Panel ──────────────────────────────────────────────────────────────
function CassePanel({ pairing, scope, onSubmit, saving }: {
  pairing: MatchPairing | null;
  scope: ScoreDraftScope | null;
  onSubmit: (attempts: CasseAttempt[]) => Promise<boolean>;
  saving: boolean;
}) {
  const [attempts, setAttempts] = useState<CasseAttempt[]>([defaultCasse()]);
  const [hasEdited, setHasEdited] = useState(false);
  const [draftBaseline, setDraftBaseline] = useState(() => snapshotPairingForScoreDraft(pairing));
  const [errors, setErrors] = useState<string[]>([]);
  const currentPairingSnapshot = useMemo(() => snapshotPairingForScoreDraft(pairing), [pairing]);
  const draftValue = useMemo<LiveScoreDraftValue<CasseAttempt[]>>(
    () => ({ payload: attempts, pairingBaseline: draftBaseline }),
    [attempts, draftBaseline],
  );
  const scoreDraft = useScoreDraft(scope, draftValue, hasEdited);
  useUnsavedWork(
    `arbitre-live-casse-${scope?.userId ?? 'anonymous'}-${scope?.competitionId ?? 'none'}-${scope?.slotId ?? 'none'}`,
    'Scores Casse en cours',
    hasEdited && !scoreDraft.isPersisted,
  );

  const markEdited = () => {
    if (!hasEdited) setDraftBaseline(currentPairingSnapshot);
    setHasEdited(true);
  };

  const updateAttempt = (idx: number, patch: Partial<CasseAttempt>) => {
    markEdited();
    setAttempts(prev => prev.map((a, i) => i === idx ? { ...a, ...patch } : a));
  };

  const handleSubmit = async () => {
    const allErrors: string[] = [];
    attempts.forEach((a, i) => {
      if (!a.athlete_name.trim()) allErrors.push(`Tentative ${i + 1}: Nom requis`);
      if (a.boards_broken > a.boards_attempted) allErrors.push(`Tentative ${i + 1}: Planches cassées > tentées`);
      if (a.power_score < 0 || a.power_score > 10) allErrors.push(`Tentative ${i + 1}: Score puissance entre 0 et 10`);
      if (a.technique_score < 0 || a.technique_score > 10) allErrors.push(`Tentative ${i + 1}: Score technique entre 0 et 10`);
    });
    if (allErrors.length > 0) { setErrors(allErrors); return; }
    setErrors([]);
    if (!await onSubmit(attempts)) return;
    scoreDraft.clearAfterSubmit();
    setAttempts([defaultCasse()]);
    setDraftBaseline(currentPairingSnapshot);
    setHasEdited(false);
  };

  const savedBaseline = scoreDraft.recovery.status === 'available'
    ? scoreDraft.recovery.draft.value.pairingBaseline
    : draftBaseline;
  const pairingConflict = (hasEdited || scoreDraft.recovery.status === 'available')
    && hasPairingScoreConflict(savedBaseline, currentPairingSnapshot);
  const discardDraft = () => {
    if (!scoreDraft.discard()) return;
    setAttempts([defaultCasse()]);
    setDraftBaseline(currentPairingSnapshot);
    setHasEdited(false);
    setErrors([]);
  };
  const restoreDraft = () => {
    if (scoreDraft.recovery.status !== 'available' || pairingConflict) return;
    setAttempts(scoreDraft.recovery.draft.value.payload);
    setDraftBaseline(scoreDraft.recovery.draft.value.pairingBaseline);
    setHasEdited(true);
    scoreDraft.markRestored();
  };

  if (scoreDraft.recovery.status === 'available') {
    return (
      <div className="space-y-3">
        <LiveScoreDraftRecovery
          recovery={scoreDraft.recovery}
          conflict={pairingConflict}
          onRestore={restoreDraft}
          onDiscard={discardDraft}
        />
      </div>
    );
  }

  const inputCls = 'w-full min-h-[48px] px-3 py-2.5 rounded-xl border border-slate-200 text-base text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-orange-300 bg-white';
  const selectCls = 'w-full min-h-[48px] px-3 py-2.5 rounded-xl border border-slate-200 text-base text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-orange-300';

  return (
    <div className="space-y-4">
      {scoreDraft.storageError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {scoreDraft.storageError}
        </div>
      )}
      {scoreDraft.recovery.status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {scoreDraft.recovery.message} Le contenu illisible reste conservé sans modification.
        </div>
      )}
      {pairingConflict && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-bold">Conflit : l’état du combat a changé depuis cette saisie.</p>
          <p className="mt-1 text-xs">Le résultat serveur ne sera pas remplacé. Abandonnez le brouillon après vérification.</p>
          <button type="button" onClick={discardDraft} className="mt-3 min-h-11 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white">
            Abandonner ce brouillon
          </button>
        </div>
      )}
      {attempts.map((a, idx) => {
        const totalScore = a.power_score + a.technique_score;
        const breakRate = a.boards_attempted > 0 ? Math.round((a.boards_broken / a.boards_attempted) * 100) : 0;
        return (
          <div key={idx} className="bg-gradient-to-b from-orange-50 to-orange-100/30 border border-orange-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-orange-600 text-white text-xs font-black flex items-center justify-center">{idx + 1}</div>
                <span className="text-sm font-bold text-orange-800">Tentative {idx + 1}</span>
              </div>
              {attempts.length > 1 && (
                <button onClick={() => { markEdited(); setAttempts(prev => prev.filter((_, i) => i !== idx)); }}
                  className="w-11 h-11 rounded-xl hover:bg-orange-200 text-orange-500 flex items-center justify-center touch-manipulation"><X size={18} /></button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nom *</label>
                <input className={inputCls} placeholder="Nom complet" value={a.athlete_name}
                  onChange={e => updateAttempt(idx, { athlete_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club</label>
                <input className={inputCls} placeholder="Club" value={a.club}
                  onChange={e => updateAttempt(idx, { club: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Technique</label>
                <select className={selectCls} value={a.technique} onChange={e => updateAttempt(idx, { technique: e.target.value })}>
                  {TECHNIQUES_CASSE.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Épaisseur planches</label>
                <select className={selectCls} value={a.board_thickness} onChange={e => updateAttempt(idx, { board_thickness: e.target.value })}>
                  {BOARD_THICKNESSES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Planches tentées</label>
                <input type="number" min="1" max="10" className={inputCls} value={a.boards_attempted}
                  onChange={e => updateAttempt(idx, { boards_attempted: parseInt(e.target.value) || 1 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Planches cassées</label>
                <input type="number" min="0" max={a.boards_attempted} className={inputCls} value={a.boards_broken}
                  onChange={e => updateAttempt(idx, { boards_broken: parseInt(e.target.value) || 0 })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Score Puissance (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.power_score || ''} onChange={e => updateAttempt(idx, { power_score: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Score Technique (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.technique_score || ''} onChange={e => updateAttempt(idx, { technique_score: parseFloat(e.target.value) || 0 })} />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-3 cursor-pointer min-h-[48px]">
                <input type="checkbox" checked={a.success} onChange={e => updateAttempt(idx, { success: e.target.checked })}
                  className="w-7 h-7 rounded border-slate-300 text-orange-600 focus:ring-orange-300" />
                <span className="text-base font-semibold text-slate-700">Tentative réussie</span>
              </label>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
              <input className={inputCls} placeholder="Observations..." value={a.notes}
                onChange={e => updateAttempt(idx, { notes: e.target.value })} />
            </div>
            <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-3 border border-orange-200">
              <div className="text-center">
                <div className="text-xs font-semibold text-orange-600">Score total</div>
                <div className="text-2xl font-black text-orange-700">{totalScore.toFixed(1)}</div>
              </div>
              <div className="text-center">
                <div className="text-xs font-semibold text-orange-600">Taux de casse</div>
                <div className={`text-2xl font-black ${breakRate === 100 ? 'text-emerald-600' : breakRate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>{breakRate}%</div>
              </div>
            </div>
          </div>
        );
      })}

      <button onClick={() => { markEdited(); setAttempts(prev => [...prev, defaultCasse()]); }}
        className="w-full min-h-[56px] py-3 rounded-xl border-2 border-dashed border-orange-300 text-orange-600 text-base font-semibold hover:bg-orange-50 flex items-center justify-center gap-2 touch-manipulation transition-colors">
        <Plus size={16} /> Ajouter une tentative
      </button>

      {errors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1">
          {errors.map((e, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-red-700">
              <AlertTriangle size={12} className="flex-shrink-0" />{e}
            </div>
          ))}
        </div>
      )}

      <button onClick={handleSubmit} disabled={saving || pairingConflict}
        className="w-full min-h-[60px] py-4 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-700 text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-xl transition-all touch-manipulation">
        {saving ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
        Soumettre les scores Casse
      </button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ArbitreLiveScoringPage() {
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { user, profile } = useAuth();
  const { activeCompetition } = useActiveCompetition();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [discipline, setDiscipline] = useState<Discipline>('kyorugi');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const { kyorugiRules, error: kyorugiRuleProfileError } = useCompetitionRuleSnapshot(selectedCompId || null);
  const [pairings, setPairings] = useState<MatchPairing[]>([]);
  const [selectedPairing, setSelectedPairing] = useState<MatchPairing | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingPairings, setLoadingPairings] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [submittedCount, setSubmittedCount] = useState(0);
  const [showSuccess, setShowSuccess] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [queuedScores, setQueuedScores] = useState<QueuedScore[]>([]);
  const [archivingConflictId, setArchivingConflictId] = useState<string | null>(null);
  const [scoreConflictArchiveUnavailable, setScoreConflictArchiveUnavailable] = useState(false);
  const queueSummary = useMemo(() => summarizeOfflineScoreQueue(queuedScores), [queuedScores]);
  const [localScoreDrafts, setLocalScoreDrafts] = useState<StoredScoreDraft[]>([]);
  const [scoreDraftListError, setScoreDraftListError] = useState('');
  const [cachedPairingsAt, setCachedPairingsAt] = useState<string | null>(null);
  const [hasLegacyQueue, setHasLegacyQueue] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  const refreshPending = useCallback(() => {
    if (!user?.id) {
      setQueuedScores([]);
      setPendingCount(0);
      return;
    }
    try {
      const queue = getQueue(user.id);
      setQueuedScores(queue);
      setPendingCount(queue.filter(item => item.status !== 'synced' && item.status !== 'archived').length);
    } catch (err) {
      setQueuedScores([]);
      setPendingCount(0);
      showToast(err instanceof Error ? err.message : 'Impossible de lire les scores en attente.', 'error');
    }
  }, [user?.id, showToast]);

  // Online status
  useEffect(() => {
    setIsOnline(navigator.onLine);
    refreshPending();
    setHasLegacyQueue(hasUnassignedLegacyScoreQueue());
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
  }, [refreshPending]);

  useEffect(() => {
    if (!user?.id) {
      setLocalScoreDrafts([]);
      setScoreDraftListError('');
      return;
    }
    const refreshDrafts = () => {
      try {
        const result = listScoreDrafts(user.id);
        setLocalScoreDrafts(result.drafts.filter(draft => draft.slotId.startsWith('live:')));
        setScoreDraftListError('');
      } catch (error) {
        setScoreDraftListError(error instanceof Error ? error.message : 'Impossible de lire les brouillons locaux.');
      }
    };
    refreshDrafts();
    return subscribeToScoreDrafts(user.id, refreshDrafts);
  }, [user?.id]);

  // Load competitions (falls back to the local cache when offline)
  useEffect(() => {
    const load = async () => {
      setLoadingComps(true);
      const applyList = (list: Competition[]) => {
        setCompetitions(list);
        if (activeCompetition?.id) {
          setSelectedCompId(previous => {
            const hasUnpersistedScore = getUnsavedWork().some(item => item.id.startsWith('arbitre-live-'));
            if (previous !== activeCompetition.id && hasUnpersistedScore) {
              return previous;
            }
            return activeCompetition.id;
          });
        } else if (list.length > 0) {
          setSelectedCompId(previous => {
            if (previous) return previous;
            if (getUnsavedWork().some(item => item.id.startsWith('arbitre-live-'))) return previous;
            return list[0].id;
          });
        }
      };
      try {
        const { data, error } = await supabase
          .from('competitions')
          .select('id, name')
          .order('created_at', { ascending: false })
          .limit(20);
        if (error) throw error;
        if (data) {
          if (user?.id) {
            try { cacheCompetitions(user.id, data); }
            catch (cacheError) {
              showToast(cacheError instanceof Error ? cacheError.message : 'Impossible de conserver les compétitions hors ligne.', 'error');
            }
          }
          applyList(data);
        }
      } catch {
        applyList(user?.id ? readCachedCompetitions<Competition>(user.id) : []);
      } finally {
        setLoadingComps(false);
      }
    };
    load();
  }, [activeCompetition, user?.id]);

  // Load pairings based on discipline + competition (real pairing columns)
  const fetchPairings = useCallback(async (silent = false) => {
    if (!selectedCompId) { setPairings([]); return; }
    if (!silent) setLoadingPairings(true);
    const applyPairings = (mapped: MatchPairing[]) => {
      setPairings(mapped);
      setSelectedPairing(prev => (prev ? mapped.find(m => m.id === prev.id) ?? prev : null));
    };
    try {
      const { data, error } = await supabase
        .from(PAIRING_TABLE[discipline])
        .select('*')
        .eq('competition_id', selectedCompId)
        .eq('is_bye', false)
        .order('round_number', { ascending: true })
        .order('match_number', { ascending: true })
        .limit(200);
      if (error) throw error;
      const mapped = ((data ?? []) as PairingRow[]).map(r => mapPairingRow(r, discipline));
      if (user?.id) {
        try {
          cachePairings(user.id, selectedCompId, discipline, mapped);
          setCachedPairingsAt(new Date().toISOString());
        } catch (cacheError) {
          showToast(cacheError instanceof Error ? cacheError.message : 'Impossible de conserver les combats hors ligne.', 'error');
        }
      }
      applyPairings(mapped);
    } catch {
      const cached = user?.id ? readCachedPairingsRecord<MatchPairing>(user.id, selectedCompId, discipline) : null;
      if (cached) {
        applyPairings(cached.pairings);
        setCachedPairingsAt(cached.savedAt);
      }
    } finally {
      if (!silent) setLoadingPairings(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discipline, selectedCompId, user?.id, showToast]);

  useEffect(() => {
    setSelectedPairing(null);
    fetchPairings();
  }, [fetchPairings]);

  // Realtime: every referee/judge on the same competition sees match status changes instantly
  useEffect(() => {
    if (!selectedCompId) return;
    const channel = supabase
      .channel(`arbitre-live-scoring-${discipline}-${selectedCompId}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: PAIRING_TABLE[discipline], filter: `competition_id=eq.${selectedCompId}` },
        () => { fetchPairings(true); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discipline, selectedCompId, fetchPairings]);

  const officialName = profile?.fullName || user?.email || null;
  const hasLiveDraft = (kind: Discipline, pairingId: string | null) => localScoreDrafts.some(draft =>
    draft.userId === user?.id
    && draft.competitionId === selectedCompId
    && draft.slotId === `live:${kind}:${pairingId ?? 'free-entry'}`,
  );
  const confirmLeavingUnpersistedLiveScore = () => {
    if (!getUnsavedWork().some(item => item.id.startsWith('arbitre-live-'))) return true;
    return window.confirm('La saisie n’a pas été conservée localement. Changer de match ou de discipline peut la perdre. Continuer ?');
  };

  // Publish a result to the pairing row so the bracket and public results page update instantly
  const publishPairingResult = async (
    kind: Discipline,
    pairing: MatchPairing | null,
    patch: {
      status: 'in_progress' | 'completed';
      winner_name?: string | null;
      score_athlete1?: string;
      score_athlete2?: string;
    }
  ) => {
    if (!pairing) return;
    const table = PAIRING_TABLE[kind];
    const { data: current, error: readError } = await supabase
      .from(table)
      .select('id, status, winner_name, score_athlete1, score_athlete2, athlete1_name, athlete2_name')
      .eq('id', pairing.id)
      .maybeSingle();
    if (readError) throw readError;
    if (!current) throw new OfflineScoreConflictError('Le combat n’existe plus sur le serveur. Le score reste en attente de vérification.');

    const sameValue = (left: unknown, right: unknown) => String(left ?? '') === String(right ?? '');
    const targetMatches = sameValue(current.status, patch.status)
      && (patch.winner_name === undefined || sameValue(current.winner_name, patch.winner_name))
      && (patch.score_athlete1 === undefined || sameValue(current.score_athlete1, patch.score_athlete1))
      && (patch.score_athlete2 === undefined || sameValue(current.score_athlete2, patch.score_athlete2));
    if (targetMatches) {
      throw new OfflineScoreConflictError('Un résultat identique existe déjà sur le serveur; sa provenance doit être vérifiée avant de clôturer cette action.');
    }

    const baseMatches = sameValue(current.status, pairing.status)
      && sameValue(current.winner_name, pairing.winner_name)
      && sameValue(current.score_athlete1, pairing.score_red)
      && sameValue(current.score_athlete2, pairing.score_blue)
      && sameValue(current.athlete1_name, pairing.athlete_red)
      && sameValue(current.athlete2_name, pairing.athlete_blue);
    if (!baseMatches) {
      throw new OfflineScoreConflictError('Un autre arbitre a modifié ce combat. Le score local a été conservé sans remplacer le résultat serveur.');
    }

    let update = supabase.from(table).update(patch).eq('id', pairing.id);
    for (const [field, value] of [
      ['status', current.status],
      ['winner_name', current.winner_name],
      ['score_athlete1', current.score_athlete1],
      ['score_athlete2', current.score_athlete2],
    ] as const) {
      update = value == null ? update.is(field, null) : update.eq(field, value);
    }
    const { data: updated, error } = await update.select('id').maybeSingle();
    if (error) throw error;
    if (!updated) {
      throw new OfflineScoreConflictError('Le résultat du combat a changé pendant la synchronisation. Le score local reste conservé.');
    }
  };

  const ensurePairingCanWrite = async (
    kind: Discipline,
    actionId: string,
    pairing: MatchPairing | null,
    patch: {
      status: 'in_progress' | 'completed';
      winner_name?: string | null;
      score_athlete1?: string;
      score_athlete2?: string;
    },
  ) => {
    if (!pairing) return;
    const { data: actionBout, error: boutError } = await supabase
      .from('referee_bouts')
      .select('id')
      .eq('id', actionId)
      .maybeSingle();
    if (boutError) throw boutError;

    const { data: current, error } = await supabase
      .from(PAIRING_TABLE[kind])
      .select('id, status, winner_name, score_athlete1, score_athlete2, athlete1_name, athlete2_name')
      .eq('id', pairing.id)
      .maybeSingle();
    if (error) throw error;
    if (!current) throw new OfflineScoreConflictError('Le combat n’existe plus. Le score local reste conservé.');

    const sameValue = (left: unknown, right: unknown) => String(left ?? '') === String(right ?? '');
    const targetMatches = sameValue(current.status, patch.status)
      && (patch.winner_name === undefined || sameValue(current.winner_name, patch.winner_name))
      && (patch.score_athlete1 === undefined || sameValue(current.score_athlete1, patch.score_athlete1))
      && (patch.score_athlete2 === undefined || sameValue(current.score_athlete2, patch.score_athlete2));
    if (targetMatches && actionBout?.id) return;

    const baseMatches = sameValue(current.status, pairing.status)
      && sameValue(current.winner_name, pairing.winner_name)
      && sameValue(current.score_athlete1, pairing.score_red)
      && sameValue(current.score_athlete2, pairing.score_blue)
      && sameValue(current.athlete1_name, pairing.athlete_red)
      && sameValue(current.athlete2_name, pairing.athlete_blue);
    if (!baseMatches) {
      throw new OfflineScoreConflictError('Un résultat plus récent existe pour ce combat. Le score local reste conservé pour vérification.');
    }
  };

  const createBout = async (
    actionId: string,
    boutType: Discipline,
    competitionId: string,
    pairing: MatchPairing | null,
    extra: Record<string, unknown>
  ): Promise<string> => {
    const { data: existing, error: lookupError } = await supabase
      .from('referee_bouts')
      .select('id')
      .eq('id', actionId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing?.id) return String(existing.id);

    const { data, error } = await supabase
      .from('referee_bouts')
      .insert({
        id: actionId,
        competition_id: competitionId || null,
        bout_type: boutType,
        bout_status: 'completed',
        tatami_number: pairing?.tatami_number ?? 1,
        category_name: pairing?.category_name || null,
        round_name: pairing?.round_name || null,
        referee_id: user?.id || null,
        referee_name: officialName,
        ended_at: new Date().toISOString(),
        ...extra,
      })
      .select('id')
      .maybeSingle();
    if (error) {
      // A concurrent retry can insert the same action first; fetch it rather than creating a second bout.
      const { data: retry, error: retryError } = await supabase
        .from('referee_bouts')
        .select('id')
        .eq('id', actionId)
        .maybeSingle();
      if (retryError || !retry?.id) throw error;
      return String(retry.id);
    }
    if (!data?.id) throw new Error('Supabase n’a confirmé aucun combat enregistré.');
    return (data as { id: string }).id;
  };

  const ensureScoreRows = async (
    table: 'referee_poomsae_scores' | 'referee_casse_scores',
    boutId: string,
    rows: Record<string, unknown>[],
    compareFields: string[],
  ) => {
    const { data: existing, error: lookupError } = await supabase
      .from(table)
      .select(compareFields.join(','))
      .eq('bout_id', boutId);
    if (lookupError) throw lookupError;
    if (!existing || existing.length === 0) {
      const { error } = await supabase.from(table).insert(rows);
      if (error) throw error;
      return;
    }

    const normalizeRows = (items: Record<string, unknown>[]) => items
      .map((row) => compareFields.map((field) => String(row[field] ?? '')).join('\u001f'))
      .sort();
    if (
      existing.length !== rows.length
      || normalizeRows(existing as unknown as Record<string, unknown>[]).join('\u001e')
        !== normalizeRows(rows).join('\u001e')
    ) {
      throw new OfflineScoreConflictError('Des scores différents existent déjà pour ce combat. Aucun score n’a été remplacé.');
    }
  };

  const notifySuccess = (count: number, message: string) => {
    setSubmittedCount(c => c + count);
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 3000);
    showToast(message, 'success');
  };

  const notifyError = (err: unknown) => {
    const msg = err instanceof Error ? err.message
      : (err as { message?: string })?.message || 'Erreur lors de la soumission';
    showToast(msg, 'error');
  };

  const pickWinner = (t1: number | null, t2: number | null, pairing: MatchPairing): string | null => {
    if (t1 !== null && t2 !== null) {
      return t1 === t2 ? null : t1 > t2 ? pairing.athlete_red ?? null : pairing.athlete_blue ?? null;
    }
    if (t1 !== null) return pairing.athlete_red ?? null;
    if (t2 !== null) return pairing.athlete_blue ?? null;
    return null;
  };

  // Persist helpers: each one is self-contained so queued items can be replayed later
  const persistKyorugi = async (actionId: string, competitionId: string, pairing: MatchPairing | null, state: KyorugiState) => {
    const scoringRules = state.kyorugi_rules_snapshot ?? kyorugiRules;
    const lateSpecials = Array.isArray(state.late_special_gam_jeoms) ? state.late_special_gam_jeoms : [];
    const redLateSpecials = lateSpecials.filter(entry => entry.side === 'red');
    const blueLateSpecials = lateSpecials.filter(entry => entry.side === 'blue');
    const effectiveRed = effectiveKyorugiScore(
      state.red_score,
      gamJeomAwardPointsForEntries(scoringRules, state.blue_gam_jeom, blueLateSpecials),
    );
    const effectiveBlue = effectiveKyorugiScore(
      state.blue_score,
      gamJeomAwardPointsForEntries(scoringRules, state.red_gam_jeom, redLateSpecials),
    );
    const winnerName = pairing
      ? state.winner === 'red' ? pairing.athlete_red
        : state.winner === 'blue' ? pairing.athlete_blue : null
      : null;
    const pairingPatch = {
      status: 'completed' as const,
      winner_name: winnerName ?? null,
      score_athlete1: String(effectiveRed),
      score_athlete2: String(effectiveBlue),
    };
    await ensurePairingCanWrite('kyorugi', actionId, pairing, pairingPatch);
    const boutId = await createBout(actionId, 'kyorugi', competitionId, pairing, {
      red_athlete_name: pairing?.athlete_red || null,
      blue_athlete_name: pairing?.athlete_blue || null,
      red_club: pairing?.club || null,
      red_score: state.red_score,
      blue_score: state.blue_score,
      red_gam_jeom: state.red_gam_jeom,
      blue_gam_jeom: state.blue_gam_jeom,
      winner: state.winner,
      time_remaining_secs: state.time_remaining,
      notes: [`Round ${state.round}`, DECISION_LABELS[state.decision], state.notes].filter(Boolean).join(' — '),
    });
    if (lateSpecials.length > 0) {
      const { data: existingEvents, error: existingEventsError } = await supabase
        .from('bout_events')
        .select('side, note, round_clock_secs')
        .eq('bout_id', boutId)
        .eq('event_type', 'gam_jeom_late_special');
      if (existingEventsError) throw existingEventsError;

      const eventKey = (side: string, note: string, seconds: number) => JSON.stringify([side, note, seconds]);
      const existingCounts = new Map<string, number>();
      for (const event of (existingEvents || []) as { side: string | null; note: string | null; round_clock_secs: number | null }[]) {
        if (event.side && event.note && event.round_clock_secs !== null) {
          const key = eventKey(event.side, event.note, event.round_clock_secs);
          existingCounts.set(key, (existingCounts.get(key) ?? 0) + 1);
        }
      }
      const persistedCounts = new Map<string, number>();
      for (const entry of lateSpecials) {
        const reason = LATE_SPECIAL_GAMJEOM_REASONS.find(item => item.value === entry.reason);
        const note = `${reason?.label ?? entry.reason} — ${entry.awardedPoints} points à l’adversaire`;
        const key = eventKey(entry.side, note, entry.timeRemainingSeconds);
        const occurrence = persistedCounts.get(key) ?? 0;
        const alreadySaved = existingCounts.get(key) ?? 0;
        persistedCounts.set(key, occurrence + 1);
        if (occurrence < alreadySaved) continue;

        const errorMessage = await insertBoutEvent(
          supabase,
          {
            boutId,
            pairingId: pairing?.id ?? null,
            competitionId: competitionId || null,
            redAthleteName: pairing?.athlete_red ?? null,
            blueAthleteName: pairing?.athlete_blue ?? null,
          },
          {
            event_type: 'gam_jeom_late_special',
            side: entry.side,
            delta: 1,
            round_clock_secs: entry.timeRemainingSeconds,
            red_score: state.red_score,
            blue_score: state.blue_score,
            red_gam_jeom: state.red_gam_jeom,
            blue_gam_jeom: state.blue_gam_jeom,
            note,
          },
          { id: user?.id ?? null, name: officialName },
        );
        if (errorMessage) throw new Error(errorMessage);
      }
    }
    if (pairing) {
      await publishPairingResult('kyorugi', pairing, pairingPatch);
    }
  };

  const persistPoomsae = async (actionId: string, competitionId: string, pairing: MatchPairing | null, scores: PoomsaeScore[]) => {
    const totalFor = (name?: string) => {
      const match = scores.find(s => s.athlete_name.trim().toLowerCase() === (name ?? '').trim().toLowerCase());
      return match ? match.accuracy + match.presentation - match.deduction : null;
    };
    const t1 = pairing ? totalFor(pairing.athlete_red) : null;
    const t2 = pairing ? totalFor(pairing.athlete_blue) : null;
    const both = t1 !== null && t2 !== null;
    const pairingPatch = {
      status: both ? 'completed' as const : 'in_progress' as const,
      winner_name: both && pairing ? pickWinner(t1, t2, pairing) : null,
      score_athlete1: t1 !== null ? t1.toFixed(2) : undefined,
      score_athlete2: t2 !== null ? t2.toFixed(2) : undefined,
    };
    await ensurePairingCanWrite('poomsae', actionId, pairing, pairingPatch);
    const boutId = await createBout(actionId, 'poomsae', competitionId, pairing, {});
    const rows = scores.map(s => ({
      bout_id: boutId,
      athlete_name: s.athlete_name,
      athlete_club: s.club || null,
      poomsae_name: s.poomsae_name || null,
      accuracy_score: s.accuracy,
      presentation_score: s.presentation,
      deduction: s.deduction,
      judge_name: officialName,
    }));
    await ensureScoreRows('referee_poomsae_scores', boutId, rows, [
      'athlete_name', 'athlete_club', 'poomsae_name', 'accuracy_score', 'presentation_score', 'deduction', 'judge_name',
    ]);
    if (pairing) {
      await publishPairingResult('poomsae', pairing, pairingPatch);
    }
  };

  const persistCasse = async (actionId: string, competitionId: string, pairing: MatchPairing | null, attempts: CasseAttempt[]) => {
    const totalFor = (name?: string) => {
      const match = attempts.find(a => a.athlete_name.trim().toLowerCase() === (name ?? '').trim().toLowerCase());
      return match ? match.power_score + match.technique_score : null;
    };
    const t1 = pairing ? totalFor(pairing.athlete_red) : null;
    const t2 = pairing ? totalFor(pairing.athlete_blue) : null;
    const both = t1 !== null && t2 !== null;
    const pairingPatch = {
      status: both ? 'completed' as const : 'in_progress' as const,
      winner_name: both && pairing ? pickWinner(t1, t2, pairing) : null,
      score_athlete1: t1 !== null ? t1.toFixed(2) : undefined,
      score_athlete2: t2 !== null ? t2.toFixed(2) : undefined,
    };
    await ensurePairingCanWrite('casse', actionId, pairing, pairingPatch);
    const boutId = await createBout(actionId, 'casse', competitionId, pairing, {});
    const rows = attempts.map(a => ({
      bout_id: boutId,
      athlete_name: a.athlete_name,
      athlete_club: a.club || null,
      technique_name: `${a.technique} (${a.board_thickness} · ${a.boards_broken}/${a.boards_attempted})`,
      power_score: a.power_score,
      technique_score: a.technique_score,
      judge_name: officialName,
      notes: a.notes || null,
    }));
    await ensureScoreRows('referee_casse_scores', boutId, rows, [
      'athlete_name', 'athlete_club', 'technique_name', 'power_score', 'technique_score', 'judge_name', 'notes',
    ]);
    if (pairing) {
      await publishPairingResult('casse', pairing, pairingPatch);
    }
  };

  const persistItem = async (item: { actionId: string; kind: Discipline; competitionId: string; pairing: MatchPairing | null; payload: unknown }) => {
    if (item.kind === 'kyorugi') return persistKyorugi(item.actionId, item.competitionId, item.pairing, item.payload as KyorugiState);
    if (item.kind === 'poomsae') return persistPoomsae(item.actionId, item.competitionId, item.pairing, item.payload as PoomsaeScore[]);
    return persistCasse(item.actionId, item.competitionId, item.pairing, item.payload as CasseAttempt[]);
  };

  // Replay every queued score once the connection is back
  const syncQueue = useCallback(async (manual = false) => {
    if (syncingRef.current || !user?.id) return;
    let queue: QueuedScore[];
    try {
      queue = getQueue(user.id);
    } catch (err) {
      if (manual) showToast(err instanceof Error ? err.message : 'Impossible de lire la file locale.', 'error');
      return;
    }
    if (queue.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (manual) showToast('Toujours hors ligne — synchronisation impossible', 'error');
      return;
    }
    syncingRef.current = true;
    setSyncing(true);
    let synced = 0;
    let conflicts = 0;
    let failures = 0;
    try {
      for (const item of queue as QueuedScore[]) {
        if (item.status === 'synced' || item.status === 'conflict' || item.status === 'archived') continue;
        try {
          updateQueuedScore(user.id, item.id, {
            status: 'syncing',
            attempts: item.attempts + 1,
            errorMessage: undefined,
          });
        } catch (storageError) {
          showToast(storageError instanceof Error ? storageError.message : 'Impossible de mettre à jour la file locale.', 'error');
          break;
        }
        try {
          await persistItem({
            actionId: item.id,
            kind: item.kind,
            competitionId: item.competitionId,
            pairing: (item.pairing as MatchPairing | null) ?? null,
            payload: item.payload,
          });
          updateQueuedScore(user.id, item.id, { status: 'synced', errorMessage: undefined });
          synced += 1;
        } catch (err) {
          const conflict = err instanceof OfflineScoreConflictError;
          const message = err instanceof Error ? err.message : 'Échec de synchronisation.';
          updateQueuedScore(user.id, item.id, {
            status: conflict ? 'conflict' : 'failed',
            errorMessage: message,
          });
          if (conflict) conflicts += 1;
          else failures += 1;
          if (isNetworkError(err)) break;
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de mettre à jour la file locale.', 'error');
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      refreshPending();
    }
    if (synced > 0) {
      showToast(`${synced} score(s) synchronisé(s)`, 'success');
      fetchPairings(true);
    }
    if (manual && conflicts > 0) {
      showToast(`${conflicts} conflit(s) à vérifier; les résultats serveur n’ont pas été remplacés.`, 'error');
    } else if (manual && failures > 0 && synced === 0) {
      showToast('Échec de synchronisation. Les scores restent conservés sur cet appareil.', 'error');
    } else if (manual && synced === 0 && conflicts === 0 && failures === 0) {
      showToast('Aucun score en attente de synchronisation.', 'info');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, profile, fetchPairings, refreshPending]);

  // Auto-sync as soon as the device is back online
  useEffect(() => {
    if (isOnline && user) syncQueue(false);
  }, [isOnline, user, syncQueue]);

  // Generic submit: save now, or queue locally when offline / network drops
  const submitOrQueue = async (
    kind: Discipline,
    payload: KyorugiState | PoomsaeScore[] | CasseAttempt[],
    count: number,
    successMessage: string
  ): Promise<boolean> => {
    setSaving(true);
    const pairing = selectedPairing;
    const actionId = createOfflineActionId();
    const queueIt = () => {
      if (!user?.id) throw new Error('Connectez-vous pour conserver ce score hors ligne.');
      enqueueScore({
        id: actionId,
        userId: user.id,
        kind,
        competitionId: selectedCompId,
        pairingId: pairing?.id ?? null,
        payload,
        pairing,
      });
      refreshPending();
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      showToast('Score conservé sur cet appareil; il sera envoyé au retour du réseau.', 'success');
    };
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        queueIt();
        return true;
      }
      await persistItem({ actionId, kind, competitionId: selectedCompId, pairing, payload });
      notifySuccess(count, successMessage);
      return true;
    } catch (err: unknown) {
      if (isNetworkError(err)) {
        try {
          queueIt();
          return true;
        } catch (queueError) {
          notifyError(queueError);
        }
      }
      else notifyError(err);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleKyorugiSubmit = (state: KyorugiState) =>
    submitOrQueue('kyorugi', state, 1, 'Résultat Kyorugi soumis avec succès');

  const handlePoomsaeSubmit = (_scores: PoomsaeScore[]) => {
    showToast('La notation Poomsae utilise le jury officiel de 5 ou 7 juges affectés et les inscriptions approuvées. Ouverture du parcours officiel.', 'error');
    window.location.assign('/staff-poomsae-scoring');
  };

  const handleCasseSubmit = (attempts: CasseAttempt[]) =>
    submitOrQueue('casse', attempts, attempts.length, `${attempts.length} tentative(s) Casse soumise(s)`);

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw size={28} className="animate-spin text-[#1e3a5f]" />
          <span className="text-sm font-semibold text-slate-500">Vérification des accès...</span>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  const disciplineTabs: { key: Discipline; label: string; icon: React.ReactNode; color: string; activeColor: string }[] = [
    { key: 'kyorugi', label: 'Kyorugi', icon: <Swords size={16} />, color: 'text-blue-600', activeColor: 'bg-blue-600 text-white' },
    { key: 'poomsae', label: 'Poomsae', icon: <Star size={16} />, color: 'text-purple-600', activeColor: 'bg-purple-600 text-white' },
    { key: 'casse', label: 'Casse', icon: <Zap size={16} />, color: 'text-orange-600', activeColor: 'bg-orange-600 text-white' },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-2xl md:max-w-4xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-5 pb-24">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center shadow-md">
                <Shield size={18} className="text-white" />
              </div>
              <div>
                <h1 className="text-xl font-black text-slate-900 leading-tight">Saisie Scores — Arbitres & Juges</h1>
                <p className="text-xs text-slate-500">Kyorugi · Poomsae · Casse en temps réel</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold ${isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
              {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isOnline ? 'En ligne' : 'Hors ligne'}
            </div>
            {submittedCount > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700">
                <CheckCircle2 size={12} className="text-emerald-500" />
                {submittedCount} soumis
              </div>
            )}
          </div>
        </div>

        <ActiveCompetitionBadge />

        {hasLegacyQueue && user?.id && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-900">
            <p className="text-xs">
              Une ancienne file de scores n’est pas liée à un compte. Elle ne sera pas envoyée automatiquement.
            </p>
            <button
              onClick={() => {
                if (!window.confirm('Confirmez-vous que ces anciens scores appartiennent à votre compte ? Ils seront rattachés à votre compte et synchronisables.')) return;
                try {
                  const count = adoptUnassignedLegacyScoreQueue(user.id);
                  setHasLegacyQueue(false);
                  refreshPending();
                  showToast(`${count} ancien(s) score(s) rattaché(s) à votre compte.`, 'success');
                } catch (error) {
                  showToast(error instanceof Error ? error.message : 'Impossible de récupérer l’ancienne file.', 'error');
                }
              }}
              className="rounded-lg border border-amber-400 bg-white px-3 py-2 text-xs font-bold text-amber-900"
            >
              Rattacher à mon compte
            </button>
          </div>
        )}

        {/* Offline / pending sync banner */}
        {(!isOnline || pendingCount > 0) && (
          <div className={`flex items-center gap-3 p-3.5 rounded-2xl border ${!isOnline ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
            {!isOnline ? <CloudOff size={22} className="text-red-500 flex-shrink-0" /> : <UploadCloud size={22} className="text-amber-600 flex-shrink-0" />}
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-bold ${!isOnline ? 'text-red-800' : 'text-amber-800'}`}>
                {!isOnline
                  ? 'Mode hors ligne actif'
                  : queueSummary.retryable > 0
                    ? 'Scores à synchroniser'
                    : 'Conflits à vérifier'}
              </p>
              <p className={`text-xs ${!isOnline ? 'text-red-600' : 'text-amber-700'}`}>
                {pendingCount > 0
                  ? `${pendingCount} action(s) locale(s) non synchronisée(s) : ${queueSummary.retryable} à envoyer ou réessayer, ${queueSummary.conflict} conflit(s) à vérifier. Aucun conflit n’est appliqué automatiquement.`
                  : 'Vous pouvez saisir un score; il sera conservé localement jusqu’au retour du réseau.'}
                {!isOnline && cachedPairingsAt && (
                  <> Combats mis en cache le {new Date(cachedPairingsAt).toLocaleString('fr-FR')}{Date.now() - Date.parse(cachedPairingsAt) > 24 * 60 * 60 * 1000 ? ' (copie ancienne)' : ''}.</>
                )}
              </p>
            </div>
            {queueSummary.retryable > 0 && (
              <button onClick={() => syncQueue(true)} disabled={syncing || !isOnline}
                className="min-h-[48px] px-4 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50 touch-manipulation select-none flex-shrink-0">
                <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />
                Synchroniser
              </button>
            )}
          </div>
        )}
        {scoreConflictArchiveUnavailable && queueSummary.conflict > 0 && (
          <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-bold">L’historique serveur n’est pas encore activé.</p>
            <p className="mt-1">Les conflits restent conservés sur cet appareil et ne seront pas renvoyés. Actualisez cet écran après l’activation pour réessayer.</p>
          </div>
        )}
        {queuedScores.length > 0 && (
          <div className="space-y-2">
            {queuedScores.map((item) => {
              const status = {
                pending: ['En attente', 'bg-amber-100 text-amber-800'],
                syncing: ['Synchronisation', 'bg-blue-100 text-blue-800'],
                synced: ['Synchronisé', 'bg-emerald-100 text-emerald-800'],
                failed: ['Échec — à réessayer', 'bg-orange-100 text-orange-800'],
                conflict: ['Conflit — vérification requise', 'bg-red-100 text-red-800'],
                archived: ['Archivé localement', 'bg-slate-100 text-slate-600'],
              }[item.status];
              const pairing = item.pairing as MatchPairing | null;
              return (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-800">
                      {item.kind.toUpperCase()} · {pairing?.athlete_red || pairing?.athlete_name || 'Combat sans tableau'}
                      {pairing?.athlete_blue ? ` / ${pairing.athlete_blue}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {new Date(item.createdAt).toLocaleString('fr-FR')} · compétition {item.competitionId}
                    </p>
                    {item.errorMessage && <p className="mt-1 text-[11px] text-red-700">{item.errorMessage}</p>}
                    {item.status === 'conflict' && (
                      <div className="mt-1 space-y-2">
                        <p className="text-[11px] font-semibold text-red-800">
                          Comparez ce score avec le résultat officiel. Il ne sera pas renvoyé automatiquement.
                        </p>
                        <button
                          type="button"
                          disabled={archivingConflictId === item.id || !isOnline || scoreConflictArchiveUnavailable}
                          onClick={async () => {
                            if (!user?.id) return;
                            if (!isOnline) {
                              showToast('Connectez-vous au réseau pour inscrire cet archivage dans l’historique serveur.', 'error');
                              return;
                            }
                            const confirmed = window.confirm(
                              'Avez-vous vérifié ce score avec le résultat officiel ? Cette action inscrira l’archivage dans l’historique serveur puis conservera la copie sur cet appareil. Elle ne modifiera pas le résultat officiel et ne renverra pas le score.',
                            );
                            if (!confirmed) return;
                            setArchivingConflictId(item.id);
                            let serverAuditRecorded = false;
                            try {
                              const response = await fetch('/api/competition/score-conflict-archive', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  action_id: item.id,
                                  competition_id: item.competitionId,
                                  pairing_id: item.pairingId,
                                  discipline: item.kind,
                                  score_payload: item.payload,
                                  pairing_snapshot: item.pairing,
                                  verified: true,
                                }),
                              });
                              const result = await response.json().catch(() => null);
                              if (!response.ok || !result?.success) {
                                if (response.status === 503 && typeof result?.error === 'string' && result.error.includes('migration Supabase')) {
                                  setScoreConflictArchiveUnavailable(true);
                                }
                                throw new Error(result?.error || 'Impossible d’enregistrer la trace serveur.');
                              }
                              serverAuditRecorded = true;
                              const archived = archiveQueuedScoreAfterConflictReview(user.id, item.id, {
                                auditId: result.audit_id,
                                archivedAt: result.archived_at,
                              });
                              if (!archived) {
                                refreshPending();
                                showToast('La trace serveur existe, mais la copie locale a changé. Actualisez la file avant de continuer.', 'error');
                                return;
                              }
                              refreshPending();
                              showToast('Archivage inscrit dans l’historique serveur; résultat officiel inchangé.', 'success');
                            } catch (error) {
                              const message = error instanceof Error ? error.message : 'Impossible d’archiver cette copie.';
                              showToast(
                                serverAuditRecorded
                                  ? `Trace serveur enregistrée; actualisation locale à réessayer. ${message}`
                                  : message,
                                'error',
                              );
                            } finally {
                              setArchivingConflictId(null);
                            }
                          }}
                          className="min-h-10 rounded-lg border border-red-300 bg-white px-3 py-2 text-[11px] font-bold text-red-800 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {archivingConflictId === item.id
                            ? 'Enregistrement…'
                            : scoreConflictArchiveUnavailable
                              ? 'Historique serveur indisponible'
                              : isOnline
                                ? 'Archiver après vérification'
                                : 'Connexion requise pour archiver'}
                        </button>
                      </div>
                    )}
                    {item.status === 'archived' && (
                      <p className="mt-1 text-[11px] font-semibold text-slate-600">
                        Copie archivée le {item.archivedAt ? new Date(item.archivedAt).toLocaleString('fr-FR') : '—'} · référence serveur {item.archiveAuditId || 'indisponible'} · résultat officiel non modifié.
                      </p>
                    )}
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] font-semibold text-blue-800">
                        Inspecter le score local conservé
                      </summary>
                      <div className="mt-2 space-y-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">Saisie conservée</p>
                          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-[10px] text-slate-700">
                            {JSON.stringify(item.payload, null, 2)}
                          </pre>
                        </div>
                        {pairing && (
                          <div>
                            <p className="text-[10px] font-bold uppercase text-slate-500">Combat au moment de la saisie</p>
                            <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-[10px] text-slate-700">
                              {JSON.stringify(pairing, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    </details>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${status[1]}`}>{status[0]}</span>
                </div>
              );
            })}
            {queuedScores.some(item => item.status === 'synced') && (
              <button
                onClick={() => {
                  if (!user?.id) return;
                  clearSyncedScores(user.id);
                  refreshPending();
                }}
                className="text-xs font-semibold text-slate-500 underline underline-offset-2"
              >
                Effacer les actions synchronisées
              </button>
            )}
          </div>
        )}
        {/* Success banner */}
        {showSuccess && (
          <div className="flex items-center gap-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl">
            <CheckCircle2 size={20} className="text-emerald-500 flex-shrink-0" />
            <span className="text-sm font-bold text-emerald-800">Score soumis avec succès !</span>
          </div>
        )}

        {/* Competition selector */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <label className="block text-xs font-bold text-slate-600 uppercase tracking-wide mb-2">Compétition</label>
          {loadingComps ? (
            <div className="h-10 bg-slate-100 rounded-xl animate-pulse" />
          ) : (
            <select value={selectedCompId} onChange={e => {
              if (confirmLeavingUnpersistedLiveScore()) setSelectedCompId(e.target.value);
            }}
              className="w-full min-h-[52px] px-3 py-2.5 rounded-xl border border-slate-200 text-base text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 font-medium">
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>

        {/* Discipline tabs */}
        <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-sm flex gap-1">
          {disciplineTabs.map(tab => (
            <button key={tab.key} onClick={() => {
              if (confirmLeavingUnpersistedLiveScore()) setDiscipline(tab.key);
            }}
              className={`flex-1 min-h-[56px] flex items-center justify-center gap-2 py-3 rounded-xl text-base font-bold transition-all touch-manipulation select-none ${discipline === tab.key ? tab.activeColor + ' shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}>
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.label.slice(0, 3)}</span>
            </button>
          ))}
        </div>

        {/* Pairing selector */}
        {selectedCompId && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Match / Passage</label>
              {loadingPairings && <RefreshCw size={14} className="animate-spin text-slate-400" />}
            </div>
            {scoreDraftListError && (
              <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-800">
                {scoreDraftListError}
              </p>
            )}
            {localScoreDrafts.some(draft => draft.competitionId === selectedCompId && draft.discipline === discipline) && (
              <p className="mb-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                Un ou plusieurs combats portent un brouillon local. Sélectionnez un élément marqué pour le restaurer.
              </p>
            )}
            {pairings.length === 0 && !loadingPairings ? (
              <div className="text-center py-4">
                <Layers size={24} className="text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-400 font-medium">Aucun appariement disponible</p>
                <p className="text-xs text-slate-300 mt-1">Saisie libre possible ci-dessous</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 sm:max-h-80 overflow-y-auto overscroll-contain">
                <button onClick={() => {
                  if (confirmLeavingUnpersistedLiveScore()) setSelectedPairing(null);
                }}
                  className={`w-full min-h-[56px] text-left px-4 py-3 rounded-xl border text-base transition-all touch-manipulation select-none ${!selectedPairing ? 'border-blue-300 bg-blue-50 text-blue-700 font-semibold' : 'border-slate-200 hover:bg-slate-50 text-slate-600'}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">Saisie libre (sans appariement)</span>
                    {hasLiveDraft(discipline, null) && (
                      <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">Brouillon</span>
                    )}
                  </span>
                </button>
                {pairings.map(p => (
                  <button key={p.id} onClick={() => {
                    if (confirmLeavingUnpersistedLiveScore()) setSelectedPairing(p);
                  }}
                    className={`w-full min-h-[64px] text-left px-4 py-3 rounded-xl border text-base transition-all touch-manipulation select-none ${selectedPairing?.id === p.id ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 hover:bg-slate-50 text-slate-600'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          {p.athlete_red && p.athlete_blue ? `${p.athlete_red} vs ${p.athlete_blue}` : p.athlete_name || `Match #${p.id.slice(0, 8)}`}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                          {p.category_name && <span>{p.category_name}</span>}
                          {p.round_name && <span>· {p.round_name}</span>}
                          {p.tatami_number && <span>· Tatami {p.tatami_number}</span>}
                        </div>
                      </div>
                      {p.status && (
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${p.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : p.status === 'in_progress' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                          {p.status === 'completed' ? 'Terminé' : p.status === 'in_progress' ? 'En cours' : 'En attente'}
                        </span>
                      )}
                      {hasLiveDraft(discipline, p.id) && (
                        <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">
                          Brouillon
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Scoring panel */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
            {discipline === 'kyorugi' && <><Swords size={18} className="text-blue-600" /><h2 className="text-base font-black text-slate-800">Saisie Kyorugi</h2></>}
            {discipline === 'poomsae' && <><Star size={18} className="text-purple-600" /><h2 className="text-base font-black text-slate-800">Saisie Poomsae</h2></>}
            {discipline === 'casse' && <><Zap size={18} className="text-orange-600" /><h2 className="text-base font-black text-slate-800">Saisie Casse</h2></>}
            {selectedPairing && (
              <span className="ml-auto text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-1 rounded-lg truncate max-w-[140px]">
                {selectedPairing.category_name || selectedPairing.round_name || 'Match sélectionné'}
              </span>
            )}
          </div>

          {discipline === 'kyorugi' && (
            <KyorugiPanel
              key={`${user?.id ?? 'anonymous'}:${selectedCompId}:${selectedPairing?.id ?? 'free-entry'}`}
              pairing={selectedPairing}
              scope={liveScoreDraftScope(user?.id ?? '', selectedCompId, 'kyorugi', selectedPairing)}
              onSubmit={handleKyorugiSubmit}
              saving={saving}
              rules={kyorugiRules}
              ruleProfileError={kyorugiRuleProfileError}
            />
          )}
          {discipline === 'poomsae' && (
            <PoomsaePanel pairing={selectedPairing} onSubmit={handlePoomsaeSubmit} saving={saving} />
          )}
          {discipline === 'casse' && (
            <CassePanel
              key={`${user?.id ?? 'anonymous'}:${selectedCompId}:${selectedPairing?.id ?? 'free-entry'}`}
              pairing={selectedPairing}
              scope={liveScoreDraftScope(user?.id ?? '', selectedCompId, 'casse', selectedPairing)}
              onSubmit={handleCasseSubmit}
              saving={saving}
            />
          )}
        </div>

        {/* Info footer */}
        <div className="bg-slate-100 rounded-2xl p-4 flex items-start gap-3">
          <Activity size={16} className="text-slate-400 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-600">Arbitre / Juge : {profile?.fullName || user?.email || '—'}</p>
            <p>Les arbitres et les juges utilisent ce même écran de notation. Les scores soumis mettent à jour instantanément le bracket, les résultats de match et la page publique des résultats.</p>
            <p>En cas de litige, contactez le directeur de compétition.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
