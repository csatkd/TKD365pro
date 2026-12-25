'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Swords, Timer, Crown, AlertTriangle, CheckCircle2, ChevronRight,
  RotateCcw, Zap, Shield, Flag, X, Plus, Minus, Loader2,
  Radio, Star, ArrowRight, Clock, Users, Target, Award
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type Phase = 'rounds' | 'golden_point' | 'arbitre_decision' | 'resolved';
type Side = 'red' | 'blue';
type DecisionType = 'priority' | 'benefit_point' | 'best_of_three_tiebreak';

interface RoundScore {
  round: number;
  red: number;
  blue: number;
  tied: boolean;
}

interface TiedMatchState {
  id?: string;
  competition_id: string;
  match_ref: string;
  red_athlete: string;
  blue_athlete: string;
  red_club: string;
  blue_club: string;
  category: string;
  tatami: number;
  phase: Phase;
  round_scores: RoundScore[];
  golden_point_red: number;
  golden_point_blue: number;
  golden_point_duration_secs: number;
  golden_point_running: boolean;
  arbitre_decision_type: DecisionType | null;
  arbitre_winner: Side | null;
  arbitre_justification: string;
  final_winner: Side | null;
  resolved_at: string | null;
  created_by: string | null;
}

interface Competition {
  id: string;
  name: string;
  kyorugi_match_format?: 'standard' | 'best_of_three';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const PHASE_CONFIG: Record<Phase, { label: string; color: string; bg: string; icon: React.ReactNode; step: number }> = {
  rounds: {
    label: 'Rounds à Score Égal',
    color: 'text-amber-700',
    bg: 'bg-amber-50 border-amber-200',
    icon: <Swords size={16} />,
    step: 1,
  },
  golden_point: {
    label: 'Prolongation Golden Point',
    color: 'text-yellow-700',
    bg: 'bg-yellow-50 border-yellow-200',
    icon: <Zap size={16} />,
    step: 2,
  },
  arbitre_decision: {
    label: 'Décision Arbitre',
    color: 'text-purple-700',
    bg: 'bg-purple-50 border-purple-200',
    icon: <Shield size={16} />,
    step: 3,
  },
  resolved: {
    label: 'Match Résolu',
    color: 'text-green-700',
    bg: 'bg-green-50 border-green-200',
    icon: <CheckCircle2 size={16} />,
    step: 4,
  },
};

// ─── Phase Stepper ────────────────────────────────────────────────────────────
function PhaseStepper({ current }: { current: Phase }) {
  const phases: Phase[] = ['rounds', 'golden_point', 'arbitre_decision', 'resolved'];
  const currentStep = PHASE_CONFIG[current].step;
  return (
    <div className="flex items-center gap-0 w-full">
      {phases.map((p, i) => {
        const cfg = PHASE_CONFIG[p];
        const done = cfg.step < currentStep;
        const active = cfg.step === currentStep;
        return (
          <React.Fragment key={p}>
            <div className={`flex flex-col items-center gap-1 flex-1 ${i === 0 ? '' : ''}`}>
              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all
                ${done ? 'bg-green-500 border-green-500 text-white' : active ? 'bg-[#1e3a5f] border-[#1e3a5f] text-white shadow-lg' : 'bg-white border-slate-200 text-slate-400'}`}>
                {done ? <CheckCircle2 size={16} /> : cfg.step}
              </div>
              <span className={`text-[10px] font-semibold text-center leading-tight max-w-[70px]
                ${active ? 'text-[#1e3a5f]' : done ? 'text-green-600' : 'text-slate-400'}`}>
                {cfg.label}
              </span>
            </div>
            {i < phases.length - 1 && (
              <div className={`h-0.5 flex-1 mx-1 mb-5 transition-all ${done ? 'bg-green-400' : 'bg-slate-200'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Athlete Score Card ───────────────────────────────────────────────────────
function AthleteCard({
  side, name, club, score, onAdd, onSub, disabled, winner, isGolden,
}: {
  side: Side; name: string; club: string; score: number;
  onAdd: () => void; onSub: () => void; disabled: boolean;
  winner?: boolean; isGolden?: boolean;
}) {
  const isRed = side === 'red';
  const colors = isRed
    ? { bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-500', score: 'text-red-600', btn: 'bg-red-500 hover:bg-red-600', sub: 'bg-red-100 hover:bg-red-200 text-red-700' }
    : { bg: 'bg-blue-50', border: 'border-blue-200', dot: 'bg-blue-500', score: 'text-blue-600', btn: 'bg-blue-500 hover:bg-blue-600', sub: 'bg-blue-100 hover:bg-blue-200 text-blue-700' };

  return (
    <div className={`rounded-2xl border-2 p-4 transition-all ${colors.bg} ${colors.border} ${winner ? 'ring-2 ring-offset-1 ring-green-400' : ''}`}>
      <div className="flex items-center gap-2 mb-3">
        <div className={`w-3 h-3 rounded-full ${colors.dot}`} />
        <div className="min-w-0 flex-1">
          <p className="font-bold text-slate-800 text-sm truncate">{name || '—'}</p>
          <p className="text-xs text-slate-500 truncate">{club || '—'}</p>
        </div>
        {winner && <Crown size={16} className="text-green-500 flex-shrink-0" />}
        {isGolden && <Zap size={14} className="text-yellow-500 flex-shrink-0 animate-pulse" />}
      </div>
      <div className={`text-5xl font-black text-center mb-4 ${colors.score}`}>{score}</div>
      <div className="flex gap-2">
        <button
          onClick={onSub}
          disabled={disabled || score === 0}
          className={`flex-1 h-11 rounded-xl font-bold text-lg transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${colors.sub}`}
        >
          <Minus size={18} className="mx-auto" />
        </button>
        <button
          onClick={onAdd}
          disabled={disabled}
          className={`flex-1 h-11 rounded-xl font-bold text-lg text-white transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${colors.btn}`}
        >
          <Plus size={18} className="mx-auto" />
        </button>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function KyorugiTiedMatchWorkflow() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [matchFormat, setMatchFormat] = useState<'standard' | 'best_of_three'>('standard');
  const [matchFormatWarning, setMatchFormatWarning] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<TiedMatchState[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // Match form
  const [matchRef, setMatchRef] = useState('');
  const [redAthlete, setRedAthlete] = useState('');
  const [blueAthlete, setBlueAthlete] = useState('');
  const [redClub, setRedClub] = useState('');
  const [blueClub, setBlueClub] = useState('');
  const [category, setCategory] = useState('');
  const [tatami, setTatami] = useState(1);

  // Phase state
  const [phase, setPhase] = useState<Phase>('rounds');
  const [roundScores, setRoundScores] = useState<RoundScore[]>([
    { round: 1, red: 0, blue: 0, tied: false },
    { round: 2, red: 0, blue: 0, tied: false },
    { round: 3, red: 0, blue: 0, tied: false },
  ]);
  const [gpRed, setGpRed] = useState(0);
  const [gpBlue, setGpBlue] = useState(0);
  const [gpTimer, setGpTimer] = useState(60);
  const [gpRunning, setGpRunning] = useState(false);
  const [decisionType, setDecisionType] = useState<DecisionType | null>(null);
  const [arbitreWinner, setArbitreWinner] = useState<Side | null>(null);
  const [justification, setJustification] = useState('');
  const [finalWinner, setFinalWinner] = useState<Side | null>(null);
  const [currentMatchId, setCurrentMatchId] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // ─── Load competitions ───────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('competitions')
        .select('id, name')
        .order('created_at', { ascending: false })
        .limit(20);
      if (data) setCompetitions(data);
    }
    load();
  }, []);

  // ─── Load history ────────────────────────────────────────────────────────
  const loadHistory = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    try {
      const { data } = await supabase
        .from('kyorugi_tied_match_workflow')
        .select('*')
        .eq('competition_id', selectedComp)
        .order('created_at', { ascending: false })
        .limit(20);
      if (data) setHistory(data as TiedMatchState[]);
    } catch {
      // table may not exist yet
    } finally {
      setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  useEffect(() => {
    if (!selectedComp) {
      setMatchFormat('standard');
      setMatchFormatWarning('');
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('kyorugi_match_format')
        .eq('id', selectedComp)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        setMatchFormat('standard');
        setMatchFormatWarning('Le format WT de la compétition n’est pas disponible. Vérifiez que la migration est appliquée; le mode standard est utilisé pour cet écran.');
      } else {
        setMatchFormat(data?.kyorugi_match_format === 'best_of_three' ? 'best_of_three' : 'standard');
        setMatchFormatWarning('');
      }
    })();
    return () => { cancelled = true; };
  }, [selectedComp]);

  // ─── Golden point timer ──────────────────────────────────────────────────
  useEffect(() => {
    if (gpRunning && gpTimer > 0) {
      timerRef.current = setInterval(() => {
        setGpTimer(t => {
          if (t <= 1) {
            setGpRunning(false);
            clearInterval(timerRef.current!);
            return 0;
          }
          return t - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [gpRunning]);

  // ─── Check if rounds are tied ────────────────────────────────────────────
  const roundsAreTied = useCallback(() => {
    const r1 = roundScores[0];
    const r2 = roundScores[1];
    const r3 = roundScores[2];
    const redTotal = r1.red + r2.red + r3.red;
    const blueTotal = r1.blue + r2.blue + r3.blue;
    return redTotal === blueTotal;
  }, [roundScores]);

  const roundTotal = { red: roundScores.reduce((s, r) => s + r.red, 0), blue: roundScores.reduce((s, r) => s + r.blue, 0) };
  const roundWins = {
    red: roundScores.filter(round => round.red > round.blue).length,
    blue: roundScores.filter(round => round.blue > round.red).length,
    tied: roundScores.filter(round => round.red === round.blue).length,
  };

  // ─── Advance to golden point ─────────────────────────────────────────────
  const advanceToGoldenPoint = useCallback(async () => {
    if (matchFormat === 'best_of_three') {
      showToast('Le format Best-of-Three ne permet pas de 4e round en or.', 'error');
      return;
    }
    if (!roundsAreTied()) {
      showToast('Les scores ne sont pas à égalité — vérifiez les rounds', 'error');
      return;
    }
    setPhase('golden_point');
    setGpTimer(60);
    setGpRed(0);
    setGpBlue(0);
    showToast('Prolongation Golden Point activée', 'success');

    // Persist phase transition
    if (currentMatchId) {
      await supabase
        .from('kyorugi_tied_match_workflow')
        .update({ phase: 'golden_point', round_scores: roundScores })
        .eq('id', currentMatchId);
    }
  }, [matchFormat, roundsAreTied, roundScores, currentMatchId]);

  const advanceBestOfThree = useCallback(async () => {
    if (matchFormat !== 'best_of_three') return;
    if (roundWins.red !== roundWins.blue) {
      const winner: Side = roundWins.red > roundWins.blue ? 'red' : 'blue';
      setFinalWinner(winner);
      setPhase('resolved');
      setGpRunning(false);
      if (currentMatchId) {
        await supabase.from('kyorugi_tied_match_workflow').update({
          phase: 'resolved',
          round_scores: roundScores,
          final_winner: winner,
          resolved_at: new Date().toISOString(),
        }).eq('id', currentMatchId);
      }
      showToast(`Best-of-Three : ${winner === 'red' ? redAthlete : blueAthlete} gagne aux rounds.`, 'success');
      loadHistory();
      return;
    }

    setDecisionType('best_of_three_tiebreak');
    setPhase('arbitre_decision');
    if (currentMatchId) {
      await supabase.from('kyorugi_tied_match_workflow').update({
        phase: 'arbitre_decision',
        round_scores: roundScores,
      }).eq('id', currentMatchId);
    }
  }, [matchFormat, roundWins.red, roundWins.blue, currentMatchId, roundScores, redAthlete, blueAthlete, loadHistory]);

  // ─── Resolve via golden point ────────────────────────────────────────────
  const resolveGoldenPoint = useCallback(async () => {
    if (gpRed === gpBlue) {
      showToast('Toujours à égalité — passez à la décision arbitre', 'info');
      setPhase('arbitre_decision');
      if (currentMatchId) {
        await supabase
          .from('kyorugi_tied_match_workflow')
          .update({ phase: 'arbitre_decision', golden_point_red: gpRed, golden_point_blue: gpBlue })
          .eq('id', currentMatchId);
      }
      return;
    }
    const winner: Side = gpRed > gpBlue ? 'red' : 'blue';
    setFinalWinner(winner);
    setPhase('resolved');
    showToast(`Vainqueur Golden Point : ${winner === 'red' ? redAthlete : blueAthlete}`, 'success');
    if (currentMatchId) {
      await supabase
        .from('kyorugi_tied_match_workflow')
        .update({ phase: 'resolved', golden_point_red: gpRed, golden_point_blue: gpBlue, final_winner: winner, resolved_at: new Date().toISOString() })
        .eq('id', currentMatchId);
    }
    loadHistory();
  }, [gpRed, gpBlue, redAthlete, blueAthlete, currentMatchId]);

  // ─── Arbitre decision ────────────────────────────────────────────────────
  const submitArbitreDecision = useCallback(async () => {
    if (!arbitreWinner || !decisionType) {
      showToast('Sélectionnez le type de décision et le vainqueur', 'error');
      return;
    }
    if (decisionType === 'best_of_three_tiebreak' && !justification.trim()) {
      showToast('Consignez le critère WT appliqué et les éléments examinés.', 'error');
      return;
    }
    setSaving(true);
    try {
      setFinalWinner(arbitreWinner);
      setPhase('resolved');
      if (currentMatchId) {
        await supabase
          .from('kyorugi_tied_match_workflow')
          .update({
            phase: 'resolved',
            arbitre_decision_type: decisionType === 'best_of_three_tiebreak' ? null : decisionType,
            arbitre_winner: arbitreWinner,
            arbitre_justification: justification,
            final_winner: arbitreWinner,
            resolved_at: new Date().toISOString(),
          })
          .eq('id', currentMatchId);
      }
      showToast(`Décision arbitre enregistrée — Vainqueur : ${arbitreWinner === 'red' ? redAthlete : blueAthlete}`, 'success');
      loadHistory();
    } finally {
      setSaving(false);
    }
  }, [arbitreWinner, decisionType, justification, currentMatchId, redAthlete, blueAthlete]);

  // ─── Start new tied match ────────────────────────────────────────────────
  const startTiedMatch = useCallback(async () => {
    if (!selectedComp || !redAthlete || !blueAthlete) {
      showToast('Remplissez la compétition et les noms des athlètes', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        competition_id: selectedComp,
        match_ref: matchRef || `MATCH-${Date.now()}`,
        red_athlete: redAthlete,
        blue_athlete: blueAthlete,
        red_club: redClub,
        blue_club: blueClub,
        category,
        tatami,
        phase: 'rounds' as Phase,
        round_scores: roundScores,
        golden_point_red: 0,
        golden_point_blue: 0,
        golden_point_duration_secs: 60,
        golden_point_running: false,
        arbitre_decision_type: null,
        arbitre_winner: null,
        arbitre_justification: '',
        final_winner: null,
        resolved_at: null,
        created_by: user?.id ?? null,
      };
      const { data, error } = await supabase
        .from('kyorugi_tied_match_workflow')
        .insert(payload)
        .select('id')
        .single();
      if (error) throw error;
      setCurrentMatchId(data.id);
      setPhase('rounds');
      showToast('Match à égalité enregistré — Phase 1 : Rounds', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l\'enregistrement';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [selectedComp, matchRef, redAthlete, blueAthlete, redClub, blueClub, category, tatami, roundScores, user]);

  // ─── Reset ───────────────────────────────────────────────────────────────
  const resetWorkflow = () => {
    setPhase('rounds');
    setRoundScores([
      { round: 1, red: 0, blue: 0, tied: false },
      { round: 2, red: 0, blue: 0, tied: false },
      { round: 3, red: 0, blue: 0, tied: false },
    ]);
    setGpRed(0); setGpBlue(0); setGpTimer(120); setGpRunning(false);
    setDecisionType(null); setArbitreWinner(null); setJustification('');
    setFinalWinner(null); setCurrentMatchId(null);
    if (timerRef.current) clearInterval(timerRef.current);
  };

  const updateRound = (idx: number, side: Side, delta: number) => {
    setRoundScores(prev => prev.map((r, i) => {
      if (i !== idx) return r;
      const updated = { ...r, [side]: Math.max(0, r[side] + delta) };
      updated.tied = updated.red === updated.blue;
      return updated;
    }));
  };

  const winnerName = finalWinner === 'red' ? redAthlete : finalWinner === 'blue' ? blueAthlete : '';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
                <Swords size={18} className="text-white" />
              </div>
              <h1 className="text-xl font-bold text-slate-800">Workflow Matchs à Égalité — Kyorugi</h1>
            </div>
            <p className="text-sm text-slate-500 ml-11">Rounds égaux → Golden Point → Décision Arbitre</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowHistory(h => !h)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-50 transition-all"
            >
              <Clock size={14} />
              Historique
            </button>
            {phase !== 'rounds' || currentMatchId ? (
              <button
                onClick={resetWorkflow}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-50 transition-all"
              >
                <RotateCcw size={14} />
                Nouveau match
              </button>
            ) : null}
          </div>
        </div>

        {/* Phase Stepper */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <PhaseStepper current={phase} />
        </div>

        {/* History panel */}
        {showHistory && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="font-bold text-slate-800 flex items-center gap-2"><Clock size={16} /> Historique des matchs à égalité</h2>
              <button onClick={() => setShowHistory(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"><X size={16} /></button>
            </div>
            {loading ? (
              <div className="flex items-center justify-center py-10"><Loader2 size={24} className="animate-spin text-slate-400" /></div>
            ) : history.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-sm">Aucun match à égalité enregistré</div>
            ) : (
              <div className="divide-y divide-slate-50">
                {history.map(m => (
                  <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 text-sm truncate">{m.red_athlete} <span className="text-slate-400">vs</span> {m.blue_athlete}</p>
                      <p className="text-xs text-slate-500">{m.category} · Tatami {m.tatami} · {m.match_ref}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${PHASE_CONFIG[m.phase as Phase]?.bg ?? ''} ${PHASE_CONFIG[m.phase as Phase]?.color ?? ''}`}>
                        {PHASE_CONFIG[m.phase as Phase]?.label ?? m.phase}
                      </span>
                      {m.final_winner && (
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${m.final_winner === 'red' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                          <Crown size={10} className="inline mr-0.5" />
                          {m.final_winner === 'red' ? m.red_athlete : m.blue_athlete}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Match Setup (only if no active match) */}
        {!currentMatchId && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <h2 className="font-bold text-slate-800 flex items-center gap-2"><Users size={16} /> Configurer le match à égalité</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Compétition *</label>
                <select
                  value={selectedComp}
                  onChange={e => setSelectedComp(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                  data-testid="select-competition-tiebreak"
                >
                  <option value="">— Sélectionner —</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {matchFormatWarning && <p role="alert" className="mt-1 text-xs text-amber-700" data-testid="warning-tiebreak-rule-profile">{matchFormatWarning}</p>}
                {selectedComp && !matchFormatWarning && (
                  <p role="status" className="mt-1 text-xs text-slate-500" data-testid="status-tiebreak-match-format">
                    Format WT : {matchFormat === 'best_of_three' ? 'Best-of-Three, départage aux rounds, sans 4e round en or' : 'standard, round en or de 60 secondes'}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Référence match</label>
                <input
                  value={matchRef}
                  onChange={e => setMatchRef(e.target.value)}
                  placeholder="ex: QF-01"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Athlète Rouge *</label>
                <input
                  value={redAthlete}
                  onChange={e => setRedAthlete(e.target.value)}
                  placeholder="Nom athlète rouge"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Athlète Bleu *</label>
                <input
                  value={blueAthlete}
                  onChange={e => setBlueAthlete(e.target.value)}
                  placeholder="Nom athlète bleu"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club Rouge</label>
                <input
                  value={redClub}
                  onChange={e => setRedClub(e.target.value)}
                  placeholder="Club"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club Bleu</label>
                <input
                  value={blueClub}
                  onChange={e => setBlueClub(e.target.value)}
                  placeholder="Club"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Catégorie</label>
                <input
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  placeholder="ex: -68kg Senior"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tatami</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={tatami}
                  onChange={e => setTatami(Number(e.target.value))}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                />
              </div>
            </div>
            <button
              onClick={startTiedMatch}
              disabled={saving || !selectedComp || !redAthlete || !blueAthlete}
              className="w-full h-11 rounded-xl bg-[#1e3a5f] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#2d5a8e] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Swords size={16} />}
              Démarrer le workflow égalité
            </button>
          </div>
        )}

        {/* ─── PHASE 1: Rounds ─────────────────────────────────────────────── */}
        {currentMatchId && phase === 'rounds' && (
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3">
              <Swords size={20} className="text-amber-600 flex-shrink-0" />
              <div>
                <p className="font-bold text-amber-800 text-sm">Phase 1 — Rounds à Score Égal</p>
                <p className="text-xs text-amber-600">
                  {matchFormat === 'best_of_three'
                    ? 'Saisissez chaque round séparément. Aucun 4e round en or ne sera ajouté.'
                    : 'Saisissez les scores de chaque round. Une égalité à l’issue du format standard mène au round en or de 60 secondes.'}
                </p>
              </div>
            </div>

            {/* Round scores */}
            <div className="space-y-3">
              {roundScores.map((r, idx) => (
                <div key={r.round} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-bold text-slate-700 text-sm">Round {r.round}</span>
                    {r.tied && r.red > 0 && (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 flex items-center gap-1">
                        <AlertTriangle size={10} /> Égalité
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <AthleteCard
                      side="red" name={redAthlete} club={redClub} score={r.red}
                      onAdd={() => updateRound(idx, 'red', 1)}
                      onSub={() => updateRound(idx, 'red', -1)}
                      disabled={false}
                    />
                    <AthleteCard
                      side="blue" name={blueAthlete} club={blueClub} score={r.blue}
                      onAdd={() => updateRound(idx, 'blue', 1)}
                      onSub={() => updateRound(idx, 'blue', -1)}
                      disabled={false}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Total */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <div className="flex items-center justify-between">
                <div className="text-center flex-1">
                  <p className="text-xs font-semibold text-red-600 mb-1">{matchFormat === 'best_of_three' ? 'Rounds gagnés — Rouge' : 'Total Rouge'}</p>
                  <p className="text-4xl font-black text-red-600">{matchFormat === 'best_of_three' ? roundWins.red : roundTotal.red}</p>
                </div>
                <div className="px-4">
                  <div className={`text-lg font-black ${(matchFormat === 'best_of_three' ? roundWins.red === roundWins.blue : roundTotal.red === roundTotal.blue) ? 'text-amber-500' : 'text-slate-300'}`}>
                    {(matchFormat === 'best_of_three' ? roundWins.red === roundWins.blue : roundTotal.red === roundTotal.blue) ? '=' : 'vs'}
                  </div>
                </div>
                <div className="text-center flex-1">
                  <p className="text-xs font-semibold text-blue-600 mb-1">{matchFormat === 'best_of_three' ? 'Rounds gagnés — Bleu' : 'Total Bleu'}</p>
                  <p className="text-4xl font-black text-blue-600">{matchFormat === 'best_of_three' ? roundWins.blue : roundTotal.blue}</p>
                </div>
              </div>
            </div>

            {matchFormat === 'best_of_three' ? (
              <>
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900" data-testid="notice-best-of-three-rules">
                  Rounds à égalité : {roundWins.tied}. En cas d’égalité persistante, consignez le critère WT appliqué.
                </div>
                <button
                  onClick={() => void advanceBestOfThree()}
                  disabled={roundTotal.red === 0 && roundTotal.blue === 0}
                  className="w-full h-12 rounded-xl bg-blue-700 text-white font-bold flex items-center justify-center gap-2 hover:bg-blue-800 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  data-testid="button-resolve-best-of-three"
                >
                  <Shield size={18} /> Appliquer l’issue Best-of-Three <ChevronRight size={16} />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={advanceToGoldenPoint}
                  disabled={!roundsAreTied()}
                  className="w-full h-12 rounded-xl bg-amber-500 text-white font-bold flex items-center justify-center gap-2 hover:bg-amber-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  data-testid="button-advance-to-golden-round"
                >
                  <Zap size={18} /> Égalité confirmée → Round en or (60 s) <ChevronRight size={16} />
                </button>
                {!roundsAreTied() && roundTotal.red !== 0 && (
                  <p className="text-center text-xs text-slate-400">Les scores doivent être à égalité pour activer le round en or.</p>
                )}
              </>
            )}
          </div>
        )}

        {/* ─── PHASE 2: Golden Point ────────────────────────────────────────── */}
        {currentMatchId && phase === 'golden_point' && (
          <div className="space-y-4">
            <div className="bg-yellow-50 border border-yellow-200 rounded-2xl p-4 flex items-center gap-3">
              <Zap size={20} className="text-yellow-600 flex-shrink-0 animate-pulse" />
              <div>
                <p className="font-bold text-yellow-800 text-sm">Phase 2 — Prolongation Golden Point</p>
                <p className="text-xs text-yellow-600">Le premier point marqué désigne le vainqueur. Durée max : 1 minute.</p>
              </div>
            </div>

            {/* Timer */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 text-center">
              <p className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">Chronomètre Golden Point</p>
              <div className={`text-6xl font-black mb-4 font-mono ${gpTimer <= 30 ? 'text-red-500' : 'text-[#1e3a5f]'}`}>
                {formatTime(gpTimer)}
              </div>
              <div className="flex gap-3 justify-center">
                <button
                  onClick={() => setGpRunning(r => !r)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${gpRunning ? 'bg-amber-100 text-amber-700 hover:bg-amber-200' : 'bg-[#1e3a5f] text-white hover:bg-[#2d5a8e]'}`}
                >
                  {gpRunning ? <><Timer size={15} /> Pause</> : <><Radio size={15} className="animate-pulse" /> Démarrer</>}
                </button>
                <button
                  onClick={() => { setGpTimer(60); setGpRunning(false); }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-all"
                >
                  <RotateCcw size={14} /> Reset
                </button>
              </div>
            </div>

            {/* GP Scores */}
            <div className="grid grid-cols-2 gap-3">
              <AthleteCard
                side="red" name={redAthlete} club={redClub} score={gpRed}
                onAdd={() => setGpRed(s => s + 1)}
                onSub={() => setGpRed(s => Math.max(0, s - 1))}
                disabled={false}
                isGolden
              />
              <AthleteCard
                side="blue" name={blueAthlete} club={blueClub} score={gpBlue}
                onAdd={() => setGpBlue(s => s + 1)}
                onSub={() => setGpBlue(s => Math.max(0, s - 1))}
                disabled={false}
                isGolden
              />
            </div>

            <button
              onClick={resolveGoldenPoint}
              className="w-full h-12 rounded-xl bg-yellow-500 text-white font-bold flex items-center justify-center gap-2 hover:bg-yellow-600 transition-all"
            >
              <Flag size={18} />
              Finaliser Golden Point
              <ChevronRight size={16} />
            </button>
          </div>
        )}

        {/* ─── PHASE 3: Arbitre Decision ────────────────────────────────────── */}
        {currentMatchId && phase === 'arbitre_decision' && (
          <div className="space-y-4">
            <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4 flex items-center gap-3">
              <Shield size={20} className="text-purple-600 flex-shrink-0" />
              <div>
                <p className="font-bold text-purple-800 text-sm">Phase 3 — Départage officiel</p>
                <p className="text-xs text-purple-600">
                  {decisionType === 'best_of_three_tiebreak'
                    ? 'Best-of-Three : documentez le critère WT appliqué. Vérifiez les rounds gagnés, points de coups tournants, premier score PSS hors Gam-jeom, touches PSS si aucun point, première touche, puis décision du jury.'
                    : 'Égalité après le round en or. Consignez la décision arbitrale et son fondement.'}
                </p>
              </div>
            </div>

            {/* Decision type */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <p className="font-bold text-slate-800 text-sm">Type de décision arbitre</p>
              {decisionType === 'best_of_three_tiebreak' ? (
                <div className="rounded-xl border-2 border-blue-300 bg-blue-50 p-4 text-sm text-blue-900" data-testid="status-best-of-three-tiebreak">
                  Départage Best-of-Three selon les critères WT. Le vainqueur et le critère appliqué doivent être enregistrés.
                </div>
              ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setDecisionType('priority')}
                  className={`rounded-xl border-2 p-4 text-left transition-all ${decisionType === 'priority' ? 'border-purple-500 bg-purple-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Star size={16} className={decisionType === 'priority' ? 'text-purple-600' : 'text-slate-400'} />
                    <span className="font-bold text-sm text-slate-800">Priorité</span>
                  </div>
                  <p className="text-xs text-slate-500">L'arbitre attribue la victoire à l'athlète ayant montré plus d'initiative offensive</p>
                </button>
                <button
                  onClick={() => setDecisionType('benefit_point')}
                  className={`rounded-xl border-2 p-4 text-left transition-all ${decisionType === 'benefit_point' ? 'border-purple-500 bg-purple-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Award size={16} className={decisionType === 'benefit_point' ? 'text-purple-600' : 'text-slate-400'} />
                    <span className="font-bold text-sm text-slate-800">Point de Bénéfice</span>
                  </div>
                  <p className="text-xs text-slate-500">L'arbitre accorde un point de bénéfice à l'athlète le plus méritant</p>
                </button>
              </div>
              )}

              {/* Winner selection */}
              <div>
                <p className="font-semibold text-slate-700 text-sm mb-2">Désigner le vainqueur</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setArbitreWinner('red')}
                    className={`rounded-xl border-2 p-3 flex items-center gap-2 transition-all ${arbitreWinner === 'red' ? 'border-red-500 bg-red-50' : 'border-slate-200 bg-white hover:border-red-200'}`}
                  >
                    <div className="w-3 h-3 rounded-full bg-red-500 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-800 truncate">{redAthlete || 'Rouge'}</p>
                      <p className="text-xs text-slate-500 truncate">{redClub}</p>
                    </div>
                    {arbitreWinner === 'red' && <Crown size={14} className="text-red-500 ml-auto flex-shrink-0" />}
                  </button>
                  <button
                    onClick={() => setArbitreWinner('blue')}
                    className={`rounded-xl border-2 p-3 flex items-center gap-2 transition-all ${arbitreWinner === 'blue' ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:border-blue-200'}`}
                  >
                    <div className="w-3 h-3 rounded-full bg-blue-500 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-800 truncate">{blueAthlete || 'Bleu'}</p>
                      <p className="text-xs text-slate-500 truncate">{blueClub}</p>
                    </div>
                    {arbitreWinner === 'blue' && <Crown size={14} className="text-blue-500 ml-auto flex-shrink-0" />}
                  </button>
                </div>
              </div>

              {/* Justification */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Justification {decisionType === 'best_of_three_tiebreak' ? '(obligatoire)' : '(facultative)'}
                </label>
                <textarea
                  value={justification}
                  onChange={e => setJustification(e.target.value)}
                  rows={3}
                  placeholder={decisionType === 'best_of_three_tiebreak' ? 'Critère WT appliqué et éléments examinés…' : 'Motif de la décision arbitrale…'}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-200 resize-none"
                  data-testid="input-tiebreak-justification"
                />
              </div>

              <button
                onClick={submitArbitreDecision}
                disabled={saving || !arbitreWinner || !decisionType}
                className="w-full h-12 rounded-xl bg-purple-600 text-white font-bold flex items-center justify-center gap-2 hover:bg-purple-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Shield size={18} />}
                Valider la décision arbitre
              </button>
            </div>
          </div>
        )}

        {/* ─── PHASE 4: Resolved ───────────────────────────────────────────── */}
        {currentMatchId && phase === 'resolved' && finalWinner && (
          <div className="space-y-4">
            <div className="bg-green-50 border-2 border-green-300 rounded-2xl p-6 text-center">
              <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
                <Crown size={32} className={finalWinner === 'red' ? 'text-red-500' : 'text-blue-500'} />
              </div>
              <p className="text-xs font-semibold text-green-600 uppercase tracking-wide mb-1">Match résolu</p>
              <h2 className="text-2xl font-black text-slate-800 mb-1">{winnerName}</h2>
              <p className={`text-sm font-semibold ${finalWinner === 'red' ? 'text-red-600' : 'text-blue-600'}`}>
                {finalWinner === 'red' ? '🔴 Coin Rouge' : '🔵 Coin Bleu'} — Vainqueur
              </p>
              {decisionType && (
                <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-100 text-purple-700 text-xs font-semibold">
                  <Shield size={12} />
                  Décision arbitre : {decisionType === 'priority' ? 'Priorité' : 'Point de Bénéfice'}
                </div>
              )}
              {!decisionType && (
                <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-100 text-yellow-700 text-xs font-semibold">
                  <Zap size={12} />
                  Victoire Golden Point
                </div>
              )}
            </div>

            {/* Summary */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2"><Target size={15} /> Récapitulatif du match</h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                {roundScores.map(r => (
                  <div key={r.round} className="bg-slate-50 rounded-xl p-3">
                    <p className="text-xs text-slate-500 mb-1">Round {r.round}</p>
                    <p className="font-black text-slate-800">{r.red} — {r.blue}</p>
                    {r.tied && <p className="text-[10px] text-amber-500 font-semibold">Égalité</p>}
                  </div>
                ))}
              </div>
              {(gpRed > 0 || gpBlue > 0) && (
                <div className="bg-yellow-50 rounded-xl p-3 text-center">
                  <p className="text-xs text-yellow-600 font-semibold mb-1">Golden Point</p>
                  <p className="font-black text-slate-800">{gpRed} — {gpBlue}</p>
                </div>
              )}
              {justification && (
                <div className="bg-purple-50 rounded-xl p-3">
                  <p className="text-xs text-purple-600 font-semibold mb-1">Justification arbitre</p>
                  <p className="text-sm text-slate-700">{justification}</p>
                </div>
              )}
            </div>

            <button
              onClick={resetWorkflow}
              className="w-full h-11 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-50 transition-all"
            >
              <ArrowRight size={16} />
              Nouveau match à égalité
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
