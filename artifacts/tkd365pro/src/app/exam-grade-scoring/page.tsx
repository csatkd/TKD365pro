'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useAuth } from '@/contexts/AuthContext';
import { Award, CheckCircle2, XCircle, Clock, Save, RefreshCw, Plus, Trash2, AlertTriangle, Users, ClipboardList, History, Trophy, Minus, Check, X, EyeOff, Zap, Send } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ExamSession {
  id: string;
  title: string;
  exam_date: string;
  location: string | null;
  belt_category: string;
  target_belt_id: string;
  workflow_status: string;
  scoring_open: boolean;
}

interface ExamCandidate {
  id: string;
  full_name: string;
  current_belt: string;
  club_name: string | null;
  licence_no: string | null;
  eligibility_status: string;
  grade_passage_id?: string | null;
}

interface ScoreEntry {
  id?: string;
  judge_name: string;
  technique_score: number;
  presentation_score: number;
  difficulty_score: number;
  total_score?: number;
  notes: string;
}

interface Deduction {
  id?: string;
  deduction_type: string;
  deduction_value: number;
  reason: string;
}

interface RoundAggregate {
  round_number: number;
  judge_count: number;
  avg_technique: number;
  avg_presentation: number;
  avg_difficulty: number;
  avg_total: number;
  total_deductions: number;
  net_score: number;
}

interface FinalRanking {
  candidate_id: string;
  overall_score: number;
  rank_position: number | null;
  decision: 'réussi' | 'échoué' | 'absent' | 'en_attente';
  decision_notes: string | null;
  published: boolean;
}

interface AuditEntry {
  id: string;
  action_type: string;
  action_detail: Record<string, unknown>;
  performed_at: string;
  performed_by: string | null;
}

interface CandidateScoreState {
  candidateId: string;
  roundNumber: number;
  entries: ScoreEntry[];
  deductions: Deduction[];
  aggregate: RoundAggregate | null;
  finalRanking: FinalRanking | null;
  saving: boolean;
  saved: boolean;
}

interface ScoreEntryRow {
  id: string;
  judge_name: string;
  technique_score: number | string;
  presentation_score: number | string;
  difficulty_score: number | string;
  total_score: number | string | null;
  notes: string | null;
}

interface DeductionRow {
  id: string;
  deduction_type: string;
  deduction_value: number | string;
  reason: string | null;
}

type ExamCandidateLabel = Pick<ExamCandidate, 'id' | 'full_name' | 'current_belt'>;
type DeductionIdRow = Pick<Deduction, 'id'> & { id: string };

const DEDUCTION_TYPES = [
  'Chute',
  'Sortie de zone',
  'Faute technique majeure',
  'Comportement',
  'Équipement non conforme',
  'Autre',
];

const BELT_COLORS: Record<string, string> = {
  blanche: 'bg-white border-2 border-slate-300 text-slate-700',
  jaune: 'bg-yellow-100 text-yellow-800',
  orange: 'bg-orange-100 text-orange-800',
  verte: 'bg-green-100 text-green-800',
  bleue: 'bg-blue-100 text-blue-800',
  rouge: 'bg-red-100 text-red-800',
  noire: 'bg-slate-800 text-white',
  '1dan': 'bg-slate-800 text-white',
  '2dan': 'bg-slate-800 text-white',
  '3dan': 'bg-slate-800 text-white',
  '4dan': 'bg-slate-800 text-white',
  '5dan': 'bg-slate-800 text-white',
  '6dan': 'bg-slate-800 text-white',
};

function getBeltColor(belt: string) {
  const key = belt.toLowerCase().replace(/\s+/g, '');
  return BELT_COLORS[key] ?? 'bg-slate-100 text-slate-700';
}

// ─── Score Slider ─────────────────────────────────────────────────────────────

function ScoreSlider({
  label,
  value,
  onChange,
  color,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  color: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">{label}</span>
        <span className={`text-lg font-bold tabular-nums ${color}`}>{value.toFixed(1)}</span>
      </div>
      <input
        type="range"
        min={0}
        max={10}
        step={0.5}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        disabled={disabled}
        className="w-full h-2 rounded-full appearance-none cursor-pointer accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <div className="flex justify-between text-[10px] text-slate-400">
        <span>0</span><span>5</span><span>10</span>
      </div>
    </div>
  );
}

// ─── Score Badge ──────────────────────────────────────────────────────────────

function DecisionBadge({ decision }: { decision: 'réussi' | 'échoué' | 'absent' | 'en_attente' }) {
  if (decision === 'réussi') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
      <Check size={11} /> Réussi
    </span>
  );
  if (decision === 'échoué') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200">
      <X size={11} /> Échoué
    </span>
  );
  if (decision === 'absent') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
      <XCircle size={11} /> Absent
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700 border border-amber-200">
      <Clock size={11} /> En attente
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ExamGradeScoringPage() {
  useStaffGuard();
  const { user } = useAuth();
  const supabase = createClient();

  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<ExamSession | null>(null);
  const [candidates, setCandidates] = useState<ExamCandidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<ExamCandidate | null>(null);
  const [activeRound, setActiveRound] = useState(1);
  const [totalRounds, setTotalRounds] = useState(1);
  const [scoreState, setScoreState] = useState<CandidateScoreState | null>(null);
  const [rankings, setRankings] = useState<(FinalRanking & { full_name: string; current_belt: string })[]>([]);
  const [auditTrail, setAuditTrail] = useState<AuditEntry[]>([]);
  const [showAudit, setShowAudit] = useState(false);
  const [showRankings, setShowRankings] = useState(true);
  const [publishingResults, setPublishingResults] = useState(false);
  const [sendingCertificates, setSendingCertificates] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [loadingScores, setLoadingScores] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  // ── Load sessions ──────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      setLoadingSessions(true);
      const { data } = await supabase
        .from('exam_sessions')
        .select('id, title, exam_date, location, belt_category, target_belt_id, workflow_status, scoring_open')
        .in('workflow_status', ['approuvée', 'en_cours', 'terminée'])
        .order('exam_date', { ascending: false });
      setSessions(data ?? []);
      setLoadingSessions(false);
    }
    load();
  }, []);

  // ── Load candidates when session changes ───────────────────────────────────

  useEffect(() => {
    if (!selectedSession) return;
    async function load() {
      setLoadingCandidates(true);
      const { data } = await supabase
        .from('exam_session_candidates')
        .select('id, full_name, current_belt, club_name, licence_no, eligibility_status, grade_passage_id')
        .eq('session_id', selectedSession!.id)
        .order('full_name');
      setCandidates(data ?? []);
      setSelectedCandidate(null);
      setScoreState(null);
      setLoadingCandidates(false);
    }
    load();
    loadRankings(selectedSession.id);
  }, [selectedSession]);

  // ── Load scores when candidate/round changes ───────────────────────────────

  useEffect(() => {
    if (!selectedSession || !selectedCandidate) return;
    loadScoresForRound(selectedSession.id, selectedCandidate.id, activeRound);
  }, [selectedCandidate, activeRound]);

  // ── Realtime subscription ──────────────────────────────────────────────────

  useEffect(() => {
    if (!selectedSession) return;
    const channel = supabase
      .channel(`exam-scoring-${selectedSession.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'exam_final_rankings',
        filter: `session_id=eq.${selectedSession.id}`,
      }, () => {
        loadRankings(selectedSession.id);
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'exam_candidate_round_aggregates',
        filter: `session_id=eq.${selectedSession.id}`,
      }, () => {
        if (selectedCandidate) {
          loadAggregateForRound(selectedSession.id, selectedCandidate.id, activeRound);
        }
        loadRankings(selectedSession.id);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selectedSession?.id]);

  // ── Loaders ────────────────────────────────────────────────────────────────

  async function loadScoresForRound(sessionId: string, candidateId: string, round: number) {
    setLoadingScores(true);
    const [entriesRes, deductionsRes, aggregateRes, rankingRes] = await Promise.all([
      supabase
        .from('exam_score_entries')
        .select('id, judge_name, technique_score, presentation_score, difficulty_score, total_score, notes')
        .eq('session_id', sessionId)
        .eq('candidate_id', candidateId)
        .eq('round_number', round),
      supabase
        .from('exam_score_deductions')
        .select('id, deduction_type, deduction_value, reason')
        .eq('session_id', sessionId)
        .eq('candidate_id', candidateId)
        .eq('round_number', round),
      supabase
        .from('exam_candidate_round_aggregates')
        .select('*')
        .eq('session_id', sessionId)
        .eq('candidate_id', candidateId)
        .eq('round_number', round)
        .maybeSingle(),
      supabase
        .from('exam_final_rankings')
        .select('*')
        .eq('session_id', sessionId)
        .eq('candidate_id', candidateId)
        .maybeSingle(),
    ]);

    const entries: ScoreEntry[] = ((entriesRes.data ?? []) as ScoreEntryRow[]).map(e => ({
      id: e.id,
      judge_name: e.judge_name,
      technique_score: Number(e.technique_score),
      presentation_score: Number(e.presentation_score),
      difficulty_score: Number(e.difficulty_score),
      total_score: Number(e.total_score),
      notes: e.notes ?? '',
    }));

    const deductions: Deduction[] = ((deductionsRes.data ?? []) as DeductionRow[]).map(d => ({
      id: d.id,
      deduction_type: d.deduction_type,
      deduction_value: Number(d.deduction_value),
      reason: d.reason ?? '',
    }));

    setScoreState({
      candidateId,
      roundNumber: round,
      entries,
      deductions,
      aggregate: aggregateRes.data ? {
        round_number: aggregateRes.data.round_number,
        judge_count: aggregateRes.data.judge_count,
        avg_technique: Number(aggregateRes.data.avg_technique),
        avg_presentation: Number(aggregateRes.data.avg_presentation),
        avg_difficulty: Number(aggregateRes.data.avg_difficulty),
        avg_total: Number(aggregateRes.data.avg_total),
        total_deductions: Number(aggregateRes.data.total_deductions),
        net_score: Number(aggregateRes.data.net_score),
      } : null,
      finalRanking: rankingRes.data ? {
        candidate_id: rankingRes.data.candidate_id,
        overall_score: Number(rankingRes.data.overall_score),
        rank_position: rankingRes.data.rank_position,
        decision: rankingRes.data.decision,
        decision_notes: rankingRes.data.decision_notes,
        published: rankingRes.data.published,
      } : null,
      saving: false,
      saved: false,
    });
    setLoadingScores(false);
  }

  async function loadAggregateForRound(sessionId: string, candidateId: string, round: number) {
    const { data } = await supabase
      .from('exam_candidate_round_aggregates')
      .select('*')
      .eq('session_id', sessionId)
      .eq('candidate_id', candidateId)
      .eq('round_number', round)
      .maybeSingle();
    if (data) {
      setScoreState(prev => prev ? {
        ...prev,
        aggregate: {
          round_number: data.round_number,
          judge_count: data.judge_count,
          avg_technique: Number(data.avg_technique),
          avg_presentation: Number(data.avg_presentation),
          avg_difficulty: Number(data.avg_difficulty),
          avg_total: Number(data.avg_total),
          total_deductions: Number(data.total_deductions),
          net_score: Number(data.net_score),
        },
      } : prev);
    }
  }

  async function loadRankings(sessionId: string) {
    const { data: rankData } = await supabase
      .from('exam_final_rankings')
      .select('candidate_id, overall_score, rank_position, decision, decision_notes, published')
      .eq('session_id', sessionId)
      .order('rank_position', { ascending: true, nullsFirst: false });

    if (!rankData || rankData.length === 0) { setRankings([]); return; }

    const rankingRows = rankData as FinalRanking[];
    const candidateIds = rankingRows.map(r => r.candidate_id);
    const { data: candData } = await supabase
      .from('exam_session_candidates')
      .select('id, full_name, current_belt')
      .in('id', candidateIds);

    const candidateRows = (candData ?? []) as ExamCandidateLabel[];
    const candMap = new Map<string, ExamCandidateLabel>(candidateRows.map(c => [c.id, c]));
    setRankings(rankingRows.map(r => ({
      ...r,
      overall_score: Number(r.overall_score),
      full_name: candMap.get(r.candidate_id)?.full_name ?? '—',
      current_belt: candMap.get(r.candidate_id)?.current_belt ?? '—',
    })));
  }

  async function loadAuditTrail(sessionId: string) {
    const { data } = await supabase
      .from('exam_score_audit_trail')
      .select('id, action_type, action_detail, performed_at, performed_by')
      .eq('session_id', sessionId)
      .order('performed_at', { ascending: false })
      .limit(50);
    setAuditTrail(data ?? []);
  }

  async function deliverGradeCertificates(sessionId: string) {
    const response = await fetch('/api/email/exam-approval-certificates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error(data?.error || 'Les certificats n’ont pas pu être envoyés.');
    }
    return {
      sent: Number(data.sent ?? 0),
      failed: Number(data.failed ?? 0),
      skipped: Number(data.skipped ?? 0),
    };
  }

  async function retryGradeCertificates() {
    if (!selectedSession || sendingCertificates) return;
    setSendingCertificates(true);
    try {
      const result = await deliverGradeCertificates(selectedSession.id);
      showToast(
        `${result.sent} certificat(s) envoyé(s), ${result.skipped} ignoré(s) ou déjà traité(s)${result.failed ? `, ${result.failed} échec(s)` : ''}`,
        result.failed ? 'error' : 'success',
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Échec de l’envoi des certificats.', 'error');
    } finally {
      setSendingCertificates(false);
    }
  }

  // ── Score entry mutations ──────────────────────────────────────────────────

  function addJudgeRow() {
    setScoreState(prev => prev ? {
      ...prev,
      entries: [...prev.entries, {
        judge_name: `Juge ${prev.entries.length + 1}`,
        technique_score: 5,
        presentation_score: 5,
        difficulty_score: 5,
        notes: '',
      }],
    } : prev);
  }

  function removeJudgeRow(idx: number) {
    setScoreState(prev => prev ? {
      ...prev,
      entries: prev.entries.filter((_, i) => i !== idx),
    } : prev);
  }

  function updateEntry(idx: number, field: keyof ScoreEntry, value: string | number) {
    setScoreState(prev => {
      if (!prev) return prev;
      const entries = [...prev.entries];
      entries[idx] = { ...entries[idx], [field]: value };
      return { ...prev, entries };
    });
  }

  function addDeduction() {
    setScoreState(prev => prev ? {
      ...prev,
      deductions: [...prev.deductions, {
        deduction_type: DEDUCTION_TYPES[0],
        deduction_value: 0.5,
        reason: '',
      }],
    } : prev);
  }

  function removeDeduction(idx: number) {
    setScoreState(prev => prev ? {
      ...prev,
      deductions: prev.deductions.filter((_, i) => i !== idx),
    } : prev);
  }

  function updateDeduction(idx: number, field: keyof Deduction, value: string | number) {
    setScoreState(prev => {
      if (!prev) return prev;
      const deductions = [...prev.deductions];
      deductions[idx] = { ...deductions[idx], [field]: value };
      return { ...prev, deductions };
    });
  }

  // ── Save scores ────────────────────────────────────────────────────────────

  async function saveScores() {
    if (!scoreState || !selectedSession || !selectedCandidate || !user) return;
    if (selectedSession.workflow_status === 'terminée' || scoreState.finalRanking?.published) {
      showToast('Les résultats publiés sont verrouillés', 'error');
      return;
    }
    setScoreState(prev => prev ? { ...prev, saving: true } : prev);

    try {
      // Upsert judge entries
      for (const entry of scoreState.entries) {
        if (!entry.judge_name.trim()) continue;
        const payload = {
          session_id: selectedSession.id,
          candidate_id: selectedCandidate.id,
          judge_name: entry.judge_name.trim(),
          round_number: activeRound,
          technique_score: entry.technique_score,
          presentation_score: entry.presentation_score,
          difficulty_score: entry.difficulty_score,
          notes: entry.notes,
          submitted_by: user.id,
        };
        if (entry.id) {
          await supabase.from('exam_score_entries').update(payload).eq('id', entry.id);
        } else {
          const { data: inserted } = await supabase.from('exam_score_entries').upsert(payload, {
            onConflict: 'session_id,candidate_id,judge_name,round_number',
          }).select('id').maybeSingle();
          if (inserted) entry.id = inserted.id;
        }
      }

      // Delete removed deductions, upsert new ones
      const existingDeductionIds = scoreState.deductions.filter(d => d.id).map(d => d.id!);
      const { data: dbDeductions } = await supabase
        .from('exam_score_deductions')
        .select('id')
        .eq('session_id', selectedSession.id)
        .eq('candidate_id', selectedCandidate.id)
        .eq('round_number', activeRound);
      const toDelete = ((dbDeductions ?? []) as DeductionIdRow[])
        .filter(d => !existingDeductionIds.includes(d.id))
        .map(d => d.id);
      if (toDelete.length > 0) {
        await supabase.from('exam_score_deductions').delete().in('id', toDelete);
      }
      for (const ded of scoreState.deductions) {
        const dedPayload = {
          session_id: selectedSession.id,
          candidate_id: selectedCandidate.id,
          round_number: activeRound,
          deduction_type: ded.deduction_type,
          deduction_value: ded.deduction_value,
          reason: ded.reason,
          applied_by: user.id,
        };
        if (ded.id) {
          await supabase.from('exam_score_deductions').update(dedPayload).eq('id', ded.id);
        } else {
          const { data: ins } = await supabase.from('exam_score_deductions').insert(dedPayload).select('id').maybeSingle();
          if (ins) ded.id = ins.id;
        }
      }

      // Audit trail
      await supabase.from('exam_score_audit_trail').insert({
        session_id: selectedSession.id,
        candidate_id: selectedCandidate.id,
        action_type: 'scores_saved',
        action_detail: {
          round: activeRound,
          judge_count: scoreState.entries.length,
          deduction_count: scoreState.deductions.length,
          candidate_name: selectedCandidate.full_name,
        },
        performed_by: user.id,
      });

      setScoreState(prev => prev ? { ...prev, saving: false, saved: true } : prev);
      showToast('Scores enregistrés avec succès');
      setTimeout(() => setScoreState(prev => prev ? { ...prev, saved: false } : prev), 2000);

      // Reload aggregate
      await loadAggregateForRound(selectedSession.id, selectedCandidate.id, activeRound);
      await loadRankings(selectedSession.id);
    } catch {
      setScoreState(prev => prev ? { ...prev, saving: false } : prev);
      showToast('Erreur lors de la sauvegarde', 'error');
    }
  }

  // ── Pass/Fail decision ─────────────────────────────────────────────────────

  async function setDecision(decision: 'réussi' | 'échoué' | 'absent') {
    if (!selectedSession || !selectedCandidate || !user || selectedSession.workflow_status === 'terminée' || scoreState?.finalRanking?.published) return;
    const { error } = await supabase
      .from('exam_final_rankings')
      .upsert({
        session_id: selectedSession.id,
        candidate_id: selectedCandidate.id,
        decision,
        decision_by: user.id,
        decision_at: new Date().toISOString(),
        overall_score: scoreState?.finalRanking?.overall_score ?? 0,
        total_rounds: totalRounds,
      }, { onConflict: 'session_id,candidate_id' });

    if (!error) {
      await supabase.from('exam_score_audit_trail').insert({
        session_id: selectedSession.id,
        candidate_id: selectedCandidate.id,
        action_type: 'decision_recorded',
        action_detail: { decision, candidate_name: selectedCandidate.full_name },
        performed_by: user.id,
      });
      setScoreState(prev => prev ? {
        ...prev,
        finalRanking: prev.finalRanking
          ? { ...prev.finalRanking, decision }
          : { candidate_id: selectedCandidate.id, overall_score: 0, rank_position: null, decision, decision_notes: null, published: false },
      } : prev);
      showToast(`Décision "${decision}" enregistrée`);
      loadRankings(selectedSession.id);
    } else {
      showToast('Erreur lors de la décision', 'error');
    }
  }

  async function handlePublishResults() {
    if (!selectedSession || publishingResults) return;
    setPublishingResults(true);
    const { data, error } = await supabase.rpc('publish_exam_session_results', {
      p_session_id: selectedSession.id,
    });
    setPublishingResults(false);
    if (error) {
      showToast(error.message, 'error');
      return;
    }

    const result = data as { already_published?: boolean; published_count?: number; promoted_count?: number } | null;
    if (result?.already_published) {
      showToast('Les résultats de cette session sont déjà publiés');
    } else {
      setSendingCertificates(true);
      const deliveryMessages: string[] = [];
      let deliveryFailed = false;
      try {
        const emailResponse = await fetch('/api/email/belt-exam-results', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: selectedSession.id }),
        });
        const emailResult = await emailResponse.json().catch(() => null);
        if (!emailResponse.ok || !emailResult?.success || emailResult.failed > 0) {
          deliveryFailed = true;
          deliveryMessages.push(`notifications : ${emailResult?.sent ?? 0} envoyée(s), ${emailResult?.failed ?? 'en erreur'}`);
        } else {
          deliveryMessages.push(`${emailResult.sent ?? 0} notification(s) envoyée(s)`);
        }
      } catch {
        deliveryFailed = true;
        deliveryMessages.push('notifications non confirmées');
      }

      try {
        const certificateResult = await deliverGradeCertificates(selectedSession.id);
        if (certificateResult.failed > 0) deliveryFailed = true;
        deliveryMessages.push(`${certificateResult.sent} certificat(s) envoyé(s), ${certificateResult.failed} échec(s), ${certificateResult.skipped} ignoré(s) ou déjà traité(s)`);
      } catch {
        deliveryFailed = true;
        deliveryMessages.push('certificats non confirmés');
      } finally {
        setSendingCertificates(false);
      }

      showToast(
        `${result?.published_count ?? 0} résultat(s) publié(s) · ${result?.promoted_count ?? 0} ceinture(s) mise(s) à jour · ${deliveryMessages.join(' · ')}`,
        deliveryFailed ? 'error' : 'success',
      );
    }
    const completedSession = { ...selectedSession, workflow_status: 'terminée', scoring_open: false };
    setSelectedSession(completedSession);
    setSessions(current => current.map(session => session.id === completedSession.id ? completedSession : session));
    await loadRankings(completedSession.id);
    await loadAuditTrail(completedSession.id);
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  const totalDeductionSum = scoreState?.deductions.reduce((s, d) => s + d.deduction_value, 0) ?? 0;
  const liveAvgTotal = scoreState?.entries.length
    ? scoreState.entries.reduce((s, e) => s + e.technique_score + e.presentation_score + e.difficulty_score, 0) / scoreState.entries.length
    : 0;
  const liveNetScore = Math.max(0, liveAvgTotal - totalDeductionSum);
  const resultsPublished = selectedSession?.workflow_status === 'terminée';
  const allCandidatesHaveDecisions = candidates.length > 0 && candidates.every(candidate =>
    rankings.some(ranking => ranking.candidate_id === candidate.id && ranking.decision !== 'en_attente')
  );
  const selectedCandidateLocked = resultsPublished || scoreState?.finalRanking?.published === true;

  return (
    <div className="min-h-screen bg-slate-50 font-[DM_Sans,sans-serif]">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-medium transition-all ${toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
          {toast.type === 'success' ? <Check size={15} /> : <AlertTriangle size={15} />}
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center">
              <ClipboardList size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Saisie Scores — Examen de Grade</h1>
              <p className="text-xs text-slate-500">Technique · Présentation · Difficulté par juge, par round</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setShowRankings(v => !v); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors"
            >
              <Trophy size={13} /> Classements
            </button>
            <button
              onClick={() => {
                setShowAudit(v => !v);
                if (!showAudit && selectedSession) loadAuditTrail(selectedSession.id);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors"
            >
              <History size={13} /> Audit Trail
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {/* Session selector */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <Award size={15} className="text-indigo-500" /> Session d&apos;examen
          </h2>
          {loadingSessions ? (
            <div className="flex items-center gap-2 text-slate-400 text-sm"><RefreshCw size={14} className="animate-spin" /> Chargement…</div>
          ) : sessions.length === 0 ? (
            <div className="text-sm text-slate-500 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-2">
              <AlertTriangle size={14} className="text-amber-500" />
              Aucune session approuvée avec notation ouverte. Approuvez une session dans &quot;Sessions d&apos;Examen&quot;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {sessions.map(s => (
                <button
                  key={s.id}
                  onClick={() => setSelectedSession(s)}
                  className={`text-left p-4 rounded-xl border-2 transition-all ${selectedSession?.id === s.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:border-indigo-300'}`}
                >
                  <div className="font-semibold text-sm text-slate-800 truncate">{s.title}</div>
                  <div className="text-xs text-slate-500 mt-1">{s.exam_date} {s.location ? `· ${s.location}` : ''}</div>
                  <div className="flex items-center gap-2 mt-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${getBeltColor(s.target_belt_id)}`}>{s.target_belt_id}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${s.scoring_open ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                      {s.scoring_open ? 'Notation ouverte' : 'Notation fermée'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {selectedSession && (
          <div className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${resultsPublished ? 'border-emerald-200 bg-emerald-50' : 'border-indigo-200 bg-indigo-50'}`}>
            <div>
              <p className={`text-sm font-semibold ${resultsPublished ? 'text-emerald-800' : 'text-indigo-900'}`}>
                {resultsPublished ? 'Résultats officiels publiés' : 'Publication des résultats officiels'}
              </p>
              <p className={`mt-1 text-xs ${resultsPublished ? 'text-emerald-700' : 'text-indigo-700'}`}>
                {resultsPublished
                  ? 'Les demandes liées et les dossiers des athlètes ont été mis à jour. La notation est verrouillée.'
                  : allCandidatesHaveDecisions
                    ? 'Toutes les décisions sont prêtes. La publication mettra à jour les demandes liées et les grades des athlètes reçus.'
                    : 'Enregistrez une décision finale pour chaque candidat avant de publier.'}
              </p>
            </div>
            {resultsPublished ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <CheckCircle2 size={15} /> Publiés
                </span>
                <button
                  onClick={retryGradeCertificates}
                  disabled={sendingCertificates}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  {sendingCertificates ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
                  Renvoyer les certificats manquants
                </button>
              </div>
            ) : (
              <button
                onClick={handlePublishResults}
                disabled={publishingResults || !allCandidatesHaveDecisions}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {publishingResults ? <RefreshCw size={14} className="animate-spin" /> : <Award size={14} />}
                {publishingResults ? 'Publication…' : 'Publier les résultats'}
              </button>
            )}
          </div>
        )}

        {selectedSession && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Candidate list */}
            <div className="lg:col-span-1 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Users size={14} className="text-indigo-500" /> Candidats
                    <span className="ml-1 text-xs font-normal text-slate-400">({candidates.length})</span>
                  </h2>
                  {loadingCandidates && <RefreshCw size={13} className="animate-spin text-slate-400" />}
                </div>
                <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
                  {candidates.length === 0 && !loadingCandidates && (
                    <div className="px-4 py-6 text-center text-sm text-slate-400">Aucun candidat inscrit</div>
                  )}
                  {candidates.map(c => (
                    <button
                      key={c.id}
                      onClick={() => { setSelectedCandidate(c); setActiveRound(1); }}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${selectedCandidate?.id === c.id ? 'bg-indigo-50 border-l-2 border-indigo-500' : ''}`}
                    >
                      <div className="font-medium text-sm text-slate-800">{c.full_name}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${getBeltColor(c.current_belt)}`}>{c.current_belt}</span>
                        {c.club_name && <span className="text-[10px] text-slate-400 truncate">{c.club_name}</span>}
                        {c.grade_passage_id && <span className="text-[10px] text-indigo-600">Demande liée</span>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Round selector */}
              {selectedCandidate && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-semibold text-slate-700">Rounds</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setTotalRounds(v => Math.max(1, v - 1))}
                        className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-colors"
                      >
                        <Minus size={11} />
                      </button>
                      <span className="text-xs font-bold text-slate-700 w-6 text-center">{totalRounds}</span>
                      <button
                        onClick={() => setTotalRounds(v => Math.min(5, v + 1))}
                        className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-colors"
                      >
                        <Plus size={11} />
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {Array.from({ length: totalRounds }, (_, i) => i + 1).map(r => (
                      <button
                        key={r}
                        onClick={() => setActiveRound(r)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeRound === r ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                      >
                        R{r}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Live score preview */}
              {selectedCandidate && scoreState && (
                <div className="bg-gradient-to-br from-indigo-600 to-indigo-700 rounded-2xl p-4 text-white">
                  <div className="flex items-center gap-2 mb-3">
                    <Zap size={14} className="text-indigo-200" />
                    <span className="text-xs font-semibold text-indigo-200 uppercase tracking-wide">Score Live — R{activeRound}</span>
                  </div>
                  <div className="text-4xl font-black tabular-nums mb-1">{liveNetScore.toFixed(2)}</div>
                  <div className="text-xs text-indigo-200 mb-3">Score net (déductions incluses)</div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Tech.', val: scoreState.entries.length ? scoreState.entries.reduce((s, e) => s + e.technique_score, 0) / scoreState.entries.length : 0 },
                      { label: 'Prés.', val: scoreState.entries.length ? scoreState.entries.reduce((s, e) => s + e.presentation_score, 0) / scoreState.entries.length : 0 },
                      { label: 'Diff.', val: scoreState.entries.length ? scoreState.entries.reduce((s, e) => s + e.difficulty_score, 0) / scoreState.entries.length : 0 },
                    ].map(item => (
                      <div key={item.label} className="bg-white/10 rounded-lg p-2 text-center">
                        <div className="text-lg font-bold tabular-nums">{item.val.toFixed(1)}</div>
                        <div className="text-[10px] text-indigo-200">{item.label}</div>
                      </div>
                    ))}
                  </div>
                  {totalDeductionSum > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 bg-red-500/20 rounded-lg px-2.5 py-1.5">
                      <Minus size={11} className="text-red-300" />
                      <span className="text-xs text-red-200 font-medium">Déductions: {totalDeductionSum.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Scoring form */}
            <div className="lg:col-span-2 space-y-4">
              {!selectedCandidate ? (
                <div className="bg-white rounded-2xl border border-slate-200 flex items-center justify-center h-64">
                  <div className="text-center text-slate-400">
                    <Users size={32} className="mx-auto mb-2 opacity-40" />
                    <p className="text-sm">Sélectionnez un candidat</p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Candidate header */}
                  <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-slate-900">{selectedCandidate.full_name}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`text-xs font-bold px-2 py-0.5 rounded ${getBeltColor(selectedCandidate.current_belt)}`}>{selectedCandidate.current_belt}</span>
                        {selectedCandidate.club_name && <span className="text-xs text-slate-500">{selectedCandidate.club_name}</span>}
                        {selectedCandidate.licence_no && <span className="text-xs text-slate-400">#{selectedCandidate.licence_no}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {scoreState?.finalRanking && <DecisionBadge decision={scoreState.finalRanking.decision} />}
                    </div>
                  </div>

                  {loadingScores ? (
                    <div className="bg-white rounded-2xl border border-slate-200 flex items-center justify-center h-40">
                      <RefreshCw size={20} className="animate-spin text-slate-400" />
                    </div>
                  ) : (
                    <>
                      {/* Judge score entries */}
                      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-slate-700">
                            Scores par juge — Round {activeRound}
                          </h3>
                          <button
                            onClick={addJudgeRow}
                            disabled={selectedCandidateLocked}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors disabled:opacity-50"
                          >
                            <Plus size={12} /> Ajouter juge
                          </button>
                        </div>

                        {scoreState?.entries.length === 0 && (
                          <div className="px-5 py-8 text-center text-sm text-slate-400">
                            Aucun juge. Cliquez sur &quot;Ajouter juge&quot; pour commencer.
                          </div>
                        )}

                        <div className="divide-y divide-slate-100">
                          {scoreState?.entries.map((entry, idx) => (
                            <div key={idx} className="px-5 py-4 space-y-4">
                              <div className="flex items-center justify-between">
                                <input
                                  type="text"
                                  value={entry.judge_name}
                                  onChange={e => updateEntry(idx, 'judge_name', e.target.value)}
                                  readOnly={selectedCandidateLocked}
                                  placeholder="Nom du juge"
                                  className="text-sm font-semibold text-slate-800 bg-transparent border-b border-slate-200 focus:border-indigo-400 outline-none pb-0.5 w-40"
                                />
                                <button
                                  onClick={() => removeJudgeRow(idx)}
                                  disabled={selectedCandidateLocked}
                                  className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center hover:bg-red-100 transition-colors disabled:opacity-50"
                                >
                                  <Trash2 size={12} className="text-red-500" />
                                </button>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <ScoreSlider
                                  label="Technique"
                                  value={entry.technique_score}
                                  onChange={v => updateEntry(idx, 'technique_score', v)}
                                  color="text-blue-600"
                                  disabled={selectedCandidateLocked}
                                />
                                <ScoreSlider
                                  label="Présentation"
                                  value={entry.presentation_score}
                                  onChange={v => updateEntry(idx, 'presentation_score', v)}
                                  color="text-purple-600"
                                  disabled={selectedCandidateLocked}
                                />
                                <ScoreSlider
                                  label="Difficulté"
                                  value={entry.difficulty_score}
                                  onChange={v => updateEntry(idx, 'difficulty_score', v)}
                                  color="text-amber-600"
                                  disabled={selectedCandidateLocked}
                                />
                              </div>
                              <div className="flex items-center justify-between">
                                <input
                                  type="text"
                                  value={entry.notes}
                                  onChange={e => updateEntry(idx, 'notes', e.target.value)}
                                  readOnly={selectedCandidateLocked}
                                  placeholder="Notes (optionnel)"
                                  className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-1.5 border border-slate-200 focus:border-indigo-300 outline-none flex-1 mr-3"
                                />
                                <div className="text-right">
                                  <span className="text-xs text-slate-400">Total</span>
                                  <div className="text-xl font-black text-slate-800 tabular-nums">
                                    {(entry.technique_score + entry.presentation_score + entry.difficulty_score).toFixed(1)}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Deductions */}
                      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                            <Minus size={13} className="text-red-500" /> Déductions — Round {activeRound}
                          </h3>
                          <button
                            onClick={addDeduction}
                            disabled={selectedCandidateLocked}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition-colors disabled:opacity-50"
                          >
                            <Plus size={12} /> Ajouter déduction
                          </button>
                        </div>
                        {scoreState?.deductions.length === 0 && (
                          <div className="px-5 py-4 text-xs text-slate-400 text-center">Aucune déduction pour ce round</div>
                        )}
                        <div className="divide-y divide-slate-100">
                          {scoreState?.deductions.map((ded, idx) => (
                            <div key={idx} className="px-5 py-3 flex items-center gap-3">
                              <select
                                value={ded.deduction_type}
                                onChange={e => updateDeduction(idx, 'deduction_type', e.target.value)}
                                disabled={selectedCandidateLocked}
                                className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-700 bg-white focus:border-indigo-300 outline-none"
                              >
                                {DEDUCTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                              </select>
                              <input
                                type="number"
                                min={0}
                                max={10}
                                step={0.5}
                                value={ded.deduction_value}
                                onChange={e => updateDeduction(idx, 'deduction_value', parseFloat(e.target.value))}
                                disabled={selectedCandidateLocked}
                                className="w-16 text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-red-600 font-bold text-center focus:border-red-300 outline-none"
                              />
                              <input
                                type="text"
                                value={ded.reason}
                                onChange={e => updateDeduction(idx, 'reason', e.target.value)}
                                readOnly={selectedCandidateLocked}
                                placeholder="Motif"
                                className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 focus:border-indigo-300 outline-none"
                              />
                              <button
                                onClick={() => removeDeduction(idx)}
                                disabled={selectedCandidateLocked}
                                className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center hover:bg-red-100 transition-colors flex-shrink-0 disabled:opacity-50"
                              >
                                <Trash2 size={11} className="text-red-500" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Save + Decision */}
                      <div className="bg-white rounded-2xl border border-slate-200 p-5">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                          <button
                            onClick={saveScores}
                            disabled={scoreState?.saving || selectedCandidateLocked}
                            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all ${scoreState?.saved ? 'bg-emerald-500 text-white' : 'bg-indigo-600 text-white hover:bg-indigo-700'} disabled:opacity-60`}
                          >
                            {scoreState?.saving ? <RefreshCw size={14} className="animate-spin" /> : scoreState?.saved ? <Check size={14} /> : <Save size={14} />}
                            {scoreState?.saving ? 'Enregistrement…' : scoreState?.saved ? 'Enregistré !' : 'Enregistrer les scores'}
                          </button>

                          <div className="flex items-center gap-2 ml-auto">
                            <span className="text-xs text-slate-500 font-medium">Décision finale :</span>
                            <button
                              onClick={() => setDecision('réussi')}
                              disabled={selectedCandidateLocked}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${scoreState?.finalRanking?.decision === 'réussi' ? 'bg-emerald-500 text-white shadow-sm' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
                            >
                              <CheckCircle2 size={13} /> Réussi
                            </button>
                            <button
                              onClick={() => setDecision('échoué')}
                              disabled={selectedCandidateLocked}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${scoreState?.finalRanking?.decision === 'échoué' ? 'bg-red-500 text-white shadow-sm' : 'bg-red-50 text-red-700 hover:bg-red-100'}`}
                            >
                              <XCircle size={13} /> Échoué
                            </button>
                            <button
                              onClick={() => setDecision('absent')}
                              disabled={selectedCandidateLocked}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${scoreState?.finalRanking?.decision === 'absent' ? 'bg-slate-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                            >
                              <XCircle size={13} /> Absent
                            </button>
                          </div>
                        </div>

                        {/* Aggregate summary */}
                        {scoreState?.aggregate && (
                          <div className="mt-4 pt-4 border-t border-slate-100">
                            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Agrégat sauvegardé — Round {activeRound}</div>
                            <div className="grid grid-cols-4 gap-3">
                              {[
                                { label: 'Technique', val: scoreState.aggregate.avg_technique, color: 'text-blue-600' },
                                { label: 'Présentation', val: scoreState.aggregate.avg_presentation, color: 'text-purple-600' },
                                { label: 'Difficulté', val: scoreState.aggregate.avg_difficulty, color: 'text-amber-600' },
                                { label: 'Net', val: scoreState.aggregate.net_score, color: 'text-indigo-700' },
                              ].map(item => (
                                <div key={item.label} className="bg-slate-50 rounded-xl p-3 text-center">
                                  <div className={`text-xl font-black tabular-nums ${item.color}`}>{item.val.toFixed(2)}</div>
                                  <div className="text-[10px] text-slate-400 mt-0.5">{item.label}</div>
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center gap-3 mt-2 text-xs text-slate-400">
                              <span>{scoreState.aggregate.judge_count} juge(s)</span>
                              {scoreState.aggregate.total_deductions > 0 && (
                                <span className="text-red-500">−{scoreState.aggregate.total_deductions.toFixed(2)} déductions</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Live Rankings */}
        {selectedSession && showRankings && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <Trophy size={14} className="text-amber-500" /> Classements en direct
                <span className="ml-1 text-[10px] font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" /> Live
                </span>
              </h2>
              <button onClick={() => setShowRankings(false)} className="text-slate-400 hover:text-slate-600">
                <EyeOff size={14} />
              </button>
            </div>
            {rankings.length === 0 ? (
              <div className="px-5 py-6 text-center text-sm text-slate-400">Aucun score enregistré pour cette session</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                      <th className="px-4 py-2.5 text-left font-semibold">Rang</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Candidat</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Ceinture</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Score total</th>
                      <th className="px-4 py-2.5 text-center font-semibold">Décision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rankings.map((r, i) => (
                      <tr key={r.candidate_id} className={`hover:bg-slate-50 transition-colors ${i === 0 ? 'bg-amber-50/40' : ''}`}>
                        <td className="px-4 py-3">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ${i === 0 ? 'bg-amber-400 text-white' : i === 1 ? 'bg-slate-300 text-slate-700' : i === 2 ? 'bg-amber-700/30 text-amber-800' : 'bg-slate-100 text-slate-500'}`}>
                            {r.rank_position ?? i + 1}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">{r.full_name}</td>
                        <td className="px-4 py-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${getBeltColor(r.current_belt)}`}>{r.current_belt}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-indigo-700 tabular-nums">{r.overall_score.toFixed(2)}</td>
                        <td className="px-4 py-3 text-center">
                          <DecisionBadge decision={r.decision} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Audit Trail */}
        {selectedSession && showAudit && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <History size={14} className="text-slate-500" /> Audit Trail
              </h2>
              <button onClick={() => setShowAudit(false)} className="text-slate-400 hover:text-slate-600">
                <EyeOff size={14} />
              </button>
            </div>
            {auditTrail.length === 0 ? (
              <div className="px-5 py-6 text-center text-sm text-slate-400">Aucune action enregistrée</div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {auditTrail.map(entry => (
                  <div key={entry.id} className="px-5 py-3 flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <History size={12} className="text-slate-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700 capitalize">{entry.action_type.replace(/_/g, ' ')}</span>
                        <span className="text-[10px] text-slate-400">{new Date(entry.performed_at).toLocaleString('fr-FR')}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {entry.action_detail?.candidate_name ? `Candidat: ${entry.action_detail.candidate_name}` : ''}
                        {entry.action_detail?.round ? ` · Round ${entry.action_detail.round}` : ''}
                        {entry.action_detail?.decision ? ` · Décision: ${entry.action_detail.decision}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
