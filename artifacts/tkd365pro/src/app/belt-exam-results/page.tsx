'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { TaekwondoBeltIcon } from '@/components/TaekwondoIcons';
import { Award, Search, CheckCircle2, XCircle, AlertCircle, Send, Loader2, Star, ClipboardList, Trophy, Users, Lock, Check, Clock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type SessionStatus = 'planifié' | 'en_cours' | 'terminé' | 'annulé';
type CandidateStatus = 'invité' | 'confirmé' | 'absent' | 'reçu' | 'ajourné';
type ExamDecision = 'reçu' | 'ajourné' | 'absent' | null;

interface BeltExamSession {
  id: string;
  title: string;
  exam_date: string;
  exam_time: string | null;
  location: string | null;
  target_belt_id: string;
  belt_category: string;
  age_category: string;
  max_candidates: number;
  status: SessionStatus;
  notes: string | null;
  results_published: boolean;
  results_published_at: string | null;
  candidate_count?: number;
}

interface BeltExamCandidate {
  id: string;
  session_id: string;
  athlete_id: string | null;
  full_name: string;
  email: string | null;
  license_no: string | null;
  club_name: string | null;
  current_belt: string | null;
  age: number | null;
  candidate_status: CandidateStatus;
  exam_score: number | null;
  exam_grade: string | null;
  exam_decision: ExamDecision;
  result_notes: string | null;
  result_published: boolean;
  belt_promoted: boolean;
}

interface CandidateEdit {
  exam_score: string;
  exam_grade: string;
  exam_decision: ExamDecision;
  result_notes: string;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELT_LEVELS = [
  { id: 'blanche', label: 'Blanche', category: 'couleur', hex: '#f8fafc', text: '#1e293b', border: '#cbd5e1', next: 'jaune' },
  { id: 'jaune', label: 'Jaune', category: 'couleur', hex: '#fef9c3', text: '#854d0e', border: '#fde047', next: 'orange' },
  { id: 'orange', label: 'Orange', category: 'couleur', hex: '#fff7ed', text: '#9a3412', border: '#fdba74', next: 'verte' },
  { id: 'verte', label: 'Verte', category: 'couleur', hex: '#f0fdf4', text: '#166534', border: '#86efac', next: 'bleue' },
  { id: 'bleue', label: 'Bleue', category: 'couleur', hex: '#eff6ff', text: '#1e40af', border: '#93c5fd', next: 'rouge' },
  { id: 'rouge', label: 'Rouge', category: 'couleur', hex: '#fef2f2', text: '#991b1b', border: '#fca5a5', next: '1dan' },
  { id: '1dan', label: '1er Dan', category: 'noire', hex: '#1e293b', text: '#f1f5f9', border: '#475569', dan: 1, next: '2dan' },
  { id: '2dan', label: '2e Dan', category: 'noire', hex: '#1e293b', text: '#f1f5f9', border: '#475569', dan: 2, next: '3dan' },
  { id: '3dan', label: '3e Dan', category: 'noire', hex: '#0f172a', text: '#e2e8f0', border: '#334155', dan: 3, next: '4dan' },
  { id: '4dan', label: '4e Dan', category: 'noire', hex: '#0f172a', text: '#e2e8f0', border: '#334155', dan: 4, next: '5dan' },
  { id: '5dan', label: '5e Dan', category: 'noire', hex: '#0f172a', text: '#fde047', border: '#ca8a04', dan: 5, next: '6dan' },
  { id: '6dan', label: '6e Dan', category: 'noire', hex: '#0f172a', text: '#fde047', border: '#ca8a04', dan: 6, next: null },
];

const getBelt = (id: string) => BELT_LEVELS.find((b) => b.id === id) ?? BELT_LEVELS[0];

function BeltBadge({ beltId, size = 'sm' }: { beltId: string; size?: 'xs' | 'sm' | 'md' }) {
  const belt = getBelt(beltId);
  const px = size === 'xs' ? 'px-1.5 py-0.5 text-xs' : size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold border ${px}`}
      style={{ backgroundColor: belt.hex, color: belt.text, borderColor: belt.border }}
    >
      {belt.category === 'noire' && (belt as any).dan && (
        <span className="flex gap-0.5">
          {Array.from({ length: Math.min((belt as any).dan, 3) }).map((_: unknown, i: number) => (
            <Star key={i} size={7} className="fill-current" />
          ))}
        </span>
      )}
      {belt.label}
    </span>
  );
}

const DECISION_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  reçu:    { label: 'Reçu ✓',  color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-300', icon: <CheckCircle2 size={14} /> },
  ajourné: { label: 'Ajourné', color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-300',   icon: <Clock size={14} /> },
  absent:  { label: 'Absent',  color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-300',     icon: <XCircle size={14} /> },
};

const SESSION_STATUS_CONFIG: Record<SessionStatus, { label: string; color: string; bg: string; border: string }> = {
  planifié:  { label: 'Planifié',  color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200' },
  en_cours:  { label: 'En cours',  color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
  terminé:   { label: 'Terminé',   color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200' },
  annulé:    { label: 'Annulé',    color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
};

// ─── Confirm Publish Modal ────────────────────────────────────────────────────

interface ConfirmPublishProps {
  session: BeltExamSession;
  stats: { total: number; reçu: number; ajourné: number; absent: number; pending: number };
  onConfirm: () => void;
  onCancel: () => void;
  publishing: boolean;
}

function ConfirmPublishModal({ session, stats, onConfirm, onCancel, publishing }: ConfirmPublishProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center">
              <Send size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">Publier les résultats officiels</h2>
              <p className="text-xs text-slate-500">{session.title}</p>
            </div>
          </div>
        </div>
        <div className="p-6 space-y-4">
          {stats.pending > 0 && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span><strong>{stats.pending} candidat(s)</strong> sans décision saisie. Ils seront ignorés lors de la publication.</span>
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div className="text-center p-3 bg-emerald-50 rounded-xl border border-emerald-100">
              <p className="text-2xl font-bold text-emerald-700">{stats.reçu}</p>
              <p className="text-xs text-emerald-600 font-medium">Reçus</p>
            </div>
            <div className="text-center p-3 bg-amber-50 rounded-xl border border-amber-100">
              <p className="text-2xl font-bold text-amber-700">{stats.ajourné}</p>
              <p className="text-xs text-amber-600 font-medium">Ajournés</p>
            </div>
            <div className="text-center p-3 bg-red-50 rounded-xl border border-red-100">
              <p className="text-2xl font-bold text-red-700">{stats.absent}</p>
              <p className="text-xs text-red-600 font-medium">Absents</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            Les candidats ayant une adresse email recevront leurs résultats officiels. Les candidats <strong>reçus</strong> verront leur ceinture automatiquement mise à jour vers <BeltBadge beltId={session.target_belt_id} size="xs" />.
          </p>
        </div>
        <div className="flex gap-3 p-6 pt-0">
          <button onClick={onCancel} disabled={publishing} className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50">
            Annuler
          </button>
          <button onClick={onConfirm} disabled={publishing} className="flex-1 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white rounded-xl text-sm font-semibold hover:from-emerald-700 hover:to-emerald-800 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
            {publishing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {publishing ? 'Publication…' : 'Publier & Notifier'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BeltExamResultsPage() {
  useStaffGuard();
  const supabase = createClient();
  const { user } = useAuth();

  const [sessions, setSessions] = useState<BeltExamSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<BeltExamSession | null>(null);
  const [candidates, setCandidates] = useState<BeltExamCandidate[]>([]);
  const [edits, setEdits] = useState<Record<string, CandidateEdit>>({});
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [publishing, setPublishing] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [searchSession, setSearchSession] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | SessionStatus>('all');
  const [expandedSession, setExpandedSession] = useState<string | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  // ─── Load Sessions ──────────────────────────────────────────────────────────

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const { data, error } = await supabase
        .from('belt_exam_sessions')
        .select('*, belt_exam_candidates(count)')
        .order('exam_date', { ascending: false });

      if (error) throw error;

      const mapped = (data ?? []).map((s: any) => ({
        ...s,
        results_published: s.results_published ?? false,
        results_published_at: s.results_published_at ?? null,
        candidate_count: s.belt_exam_candidates?.[0]?.count ?? 0,
      }));
      setSessions(mapped);
    } catch (err) {
      showToast('Erreur lors du chargement des sessions', 'error');
    } finally {
      setLoadingSessions(false);
    }
  }, [supabase]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  // ─── Load Candidates ────────────────────────────────────────────────────────

  const loadCandidates = useCallback(async (sessionId: string) => {
    setLoadingCandidates(true);
    try {
      const { data, error } = await supabase
        .from('belt_exam_candidates')
        .select('*')
        .eq('session_id', sessionId)
        .order('full_name');

      if (error) throw error;

      const mapped = (data ?? []).map((c: any) => ({
        ...c,
        exam_score: c.exam_score ?? null,
        exam_grade: c.exam_grade ?? null,
        exam_decision: c.exam_decision ?? null,
        result_published: c.result_published ?? false,
        belt_promoted: c.belt_promoted ?? false,
      }));
      setCandidates(mapped);

      // Init edits
      const initEdits: Record<string, CandidateEdit> = {};
      mapped.forEach((c: BeltExamCandidate) => {
        initEdits[c.id] = {
          exam_score: c.exam_score?.toString() ?? '',
          exam_grade: c.exam_grade ?? '',
          exam_decision: c.exam_decision,
          result_notes: c.result_notes ?? '',
        };
      });
      setEdits(initEdits);
    } catch (err) {
      showToast('Erreur lors du chargement des candidats', 'error');
    } finally {
      setLoadingCandidates(false);
    }
  }, [supabase]);

  const selectSession = (session: BeltExamSession) => {
    setSelectedSession(session);
    loadCandidates(session.id);
  };

  // ─── Save Single Candidate ──────────────────────────────────────────────────

  const saveCandidate = async (candidateId: string) => {
    const edit = edits[candidateId];
    if (!edit) return;

    setSavingIds((prev) => new Set(prev).add(candidateId));
    try {
      const score = edit.exam_score ? parseFloat(edit.exam_score) : null;
      const payload: any = {
        exam_score: score,
        exam_grade: edit.exam_grade || null,
        exam_decision: edit.exam_decision,
        result_notes: edit.result_notes || null,
        candidate_status: edit.exam_decision ?? 'invité',
      };

      const { error } = await supabase
        .from('belt_exam_candidates')
        .update(payload)
        .eq('id', candidateId);

      if (error) throw error;

      setCandidates((prev) =>
        prev.map((c) => c.id === candidateId ? { ...c, ...payload } : c)
      );
      showToast('Résultat enregistré');
    } catch (err) {
      showToast('Erreur lors de la sauvegarde', 'error');
    } finally {
      setSavingIds((prev) => { const s = new Set(prev); s.delete(candidateId); return s; });
    }
  };

  // ─── Publish Results ────────────────────────────────────────────────────────

  const publishResults = async () => {
    if (!selectedSession) return;
    setPublishing(true);
    try {
      // 1. Get candidates with decisions
      const decided = candidates.filter((c) => c.exam_decision !== null);

      // 2. Promote belt for "reçu" candidates
      const targetBelt = getBelt(selectedSession.target_belt_id);
      for (const c of decided) {
        const shouldPromote = c.exam_decision === 'reçu';
        await supabase
          .from('belt_exam_candidates')
          .update({
            result_published: true,
            belt_promoted: shouldPromote,
            candidate_status: c.exam_decision as CandidateStatus,
          })
          .eq('id', c.id);

        // Update athlete belt if linked
        if (shouldPromote && c.athlete_id) {
          await supabase
            .from('athletes')
            .update({ belt: selectedSession.target_belt_id })
            .eq('id', c.athlete_id);
        }
      }

      // 3. Mark session as published
      await supabase
        .from('belt_exam_sessions')
        .update({
          results_published: true,
          results_published_at: new Date().toISOString(),
          status: 'terminé',
        })
        .eq('id', selectedSession.id);

      // 4. Send result emails
      const emailCandidates = decided
        .filter((c) => c.email)
        .map((c) => ({
          id: c.id,
          fullName: c.full_name,
          email: c.email!,
          currentBelt: c.current_belt ?? '',
          decision: c.exam_decision,
          score: c.exam_score,
          grade: c.exam_grade,
        }));

      if (emailCandidates.length > 0) {
        await fetch('/api/email/belt-exam-results', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: selectedSession.id,
            sessionTitle: selectedSession.title,
            examDate: selectedSession.exam_date,
            examTime: selectedSession.exam_time,
            location: selectedSession.location,
            targetBelt: targetBelt.label,
            targetBeltId: selectedSession.target_belt_id,
            candidates: emailCandidates,
          }),
        });
      }

      showToast(`Résultats publiés — ${decided.filter(c => c.exam_decision === 'reçu').length} candidat(s) promu(s)`);
      setShowPublishModal(false);

      // Refresh
      await loadSessions();
      await loadCandidates(selectedSession.id);
      setSelectedSession((prev) => prev ? { ...prev, results_published: true, status: 'terminé' } : prev);
    } catch (err) {
      showToast('Erreur lors de la publication', 'error');
    } finally {
      setPublishing(false);
    }
  };

  // ─── Computed Stats ─────────────────────────────────────────────────────────

  const stats = {
    total: candidates.length,
    reçu: candidates.filter((c) => c.exam_decision === 'reçu').length,
    ajourné: candidates.filter((c) => c.exam_decision === 'ajourné').length,
    absent: candidates.filter((c) => c.exam_decision === 'absent').length,
    pending: candidates.filter((c) => c.exam_decision === null).length,
  };

  const filteredSessions = sessions.filter((s) => {
    const matchSearch = s.title.toLowerCase().includes(searchSession.toLowerCase()) ||
      s.location?.toLowerCase().includes(searchSession.toLowerCase());
    const matchStatus = filterStatus === 'all' || s.status === filterStatus;
    return matchSearch && matchStatus;
  });

  const canPublish = selectedSession && !selectedSession.results_published &&
    candidates.some((c) => c.exam_decision !== null);

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Toast */}
      {toast && (
        <div className={`fixed top-20 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-medium transition-all ${toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
          {toast.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          {toast.msg}
        </div>
      )}

      {showPublishModal && selectedSession && (
        <ConfirmPublishModal
          session={selectedSession}
          stats={stats}
          onConfirm={publishResults}
          onCancel={() => setShowPublishModal(false)}
          publishing={publishing}
        />
      )}

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center shadow-lg">
              <TaekwondoBeltIcon width={25} height={25} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-800">Résultats d'Examens de Ceinture</h1>
              <p className="text-sm text-slate-500">Saisie des notes, validation et publication officielle</p>
            </div>
          </div>
          <a
            href="/belt-exam-scheduling"
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors shadow-sm"
          >
            <Award size={16} />
            Planification des examens
          </a>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">

          {/* ── Sessions List (left panel) ── */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 space-y-3">
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une session…"
                    value={searchSession}
                    onChange={(e) => setSearchSession(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
                  />
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {(['all', 'planifié', 'en_cours', 'terminé'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setFilterStatus(s)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${filterStatus === s ? 'bg-[#1e3a5f] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                      {s === 'all' ? 'Tous' : SESSION_STATUS_CONFIG[s].label}
                    </button>
                  ))}
                </div>
              </div>

              {loadingSessions ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 size={24} className="animate-spin text-slate-400" />
                </div>
              ) : filteredSessions.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <Award size={32} className="mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Aucune session trouvée</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[calc(100vh-280px)] overflow-y-auto">
                  {filteredSessions.map((session) => {
                    const statusCfg = SESSION_STATUS_CONFIG[session.status];
                    const isSelected = selectedSession?.id === session.id;
                    return (
                      <button
                        key={session.id}
                        onClick={() => selectSession(session)}
                        className={`w-full text-left p-4 hover:bg-slate-50 transition-colors ${isSelected ? 'bg-blue-50 border-l-4 border-l-[#1e3a5f]' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <p className="text-sm font-semibold text-slate-800 leading-tight">{session.title}</p>
                          {session.results_published && (
                            <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-xs font-semibold">
                              <Lock size={10} />
                              Publié
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <BeltBadge beltId={session.target_belt_id} size="xs" />
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium border ${statusCfg.color} ${statusCfg.bg} ${statusCfg.border}`}>
                            {statusCfg.label}
                          </span>
                          <span className="text-xs text-slate-500 flex items-center gap-1">
                            <Users size={11} />
                            {session.candidate_count ?? 0}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          {new Date(session.exam_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                          {session.location ? ` — ${session.location}` : ''}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ── Results Panel (right panel) ── */}
          <div className="lg:col-span-3 space-y-4">
            {!selectedSession ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-20 text-center">
                <ClipboardList size={40} className="text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Sélectionnez une session</p>
                <p className="text-sm text-slate-400 mt-1">pour saisir et valider les résultats</p>
              </div>
            ) : (
              <>
                {/* Session Header */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-800">{selectedSession.title}</h2>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <BeltBadge beltId={selectedSession.target_belt_id} size="sm" />
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${SESSION_STATUS_CONFIG[selectedSession.status].color} ${SESSION_STATUS_CONFIG[selectedSession.status].bg} ${SESSION_STATUS_CONFIG[selectedSession.status].border}`}>
                          {SESSION_STATUS_CONFIG[selectedSession.status].label}
                        </span>
                        {selectedSession.results_published && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-xs font-semibold border border-emerald-200">
                            <Lock size={10} />
                            Résultats publiés
                          </span>
                        )}
                      </div>
                    </div>
                    {canPublish && (
                      <button
                        onClick={() => setShowPublishModal(true)}
                        className="shrink-0 flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white rounded-xl text-sm font-semibold hover:from-emerald-700 hover:to-emerald-800 transition-all shadow-sm"
                      >
                        <Send size={15} />
                        Publier les résultats
                      </button>
                    )}
                  </div>

                  {/* Stats Row */}
                  <div className="grid grid-cols-4 gap-3">
                    {[
                      { label: 'Total', value: stats.total, color: 'text-slate-700', bg: 'bg-slate-50', border: 'border-slate-200' },
                      { label: 'Reçus', value: stats.reçu, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                      { label: 'Ajournés', value: stats.ajourné, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
                      { label: 'Absents', value: stats.absent, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
                    ].map((s) => (
                      <div key={s.label} className={`text-center p-3 rounded-xl border ${s.bg} ${s.border}`}>
                        <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
                        <p className={`text-xs font-medium ${s.color} opacity-80`}>{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {stats.pending > 0 && (
                    <div className="mt-3 flex items-center gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-700">
                      <AlertCircle size={14} className="shrink-0" />
                      <span><strong>{stats.pending}</strong> candidat(s) en attente de décision</span>
                    </div>
                  )}
                </div>

                {/* Candidates Table */}
                {loadingCandidates ? (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex items-center justify-center py-16">
                    <Loader2 size={24} className="animate-spin text-slate-400" />
                  </div>
                ) : candidates.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-16 text-center">
                    <Users size={32} className="text-slate-300 mb-2" />
                    <p className="text-slate-500 text-sm">Aucun candidat inscrit</p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                        <Users size={16} className="text-slate-400" />
                        Candidats ({candidates.length})
                      </h3>
                      {selectedSession.results_published && (
                        <span className="text-xs text-slate-400 flex items-center gap-1">
                          <Lock size={12} />
                          Résultats verrouillés
                        </span>
                      )}
                    </div>

                    <div className="divide-y divide-slate-100 max-h-[calc(100vh-420px)] overflow-y-auto">
                      {candidates.map((candidate) => {
                        const edit = edits[candidate.id] ?? { exam_score: '', exam_grade: '', exam_decision: null, result_notes: '' };
                        const isSaving = savingIds.has(candidate.id);
                        const isPublished = selectedSession.results_published;
                        const decisionCfg = edit.exam_decision ? DECISION_CONFIG[edit.exam_decision] : null;
                        const isDirty =
                          (edit.exam_score !== (candidate.exam_score?.toString() ?? '')) ||
                          (edit.exam_grade !== (candidate.exam_grade ?? '')) ||
                          (edit.exam_decision !== candidate.exam_decision) ||
                          (edit.result_notes !== (candidate.result_notes ?? ''));

                        return (
                          <div key={candidate.id} className="p-4 hover:bg-slate-50/50 transition-colors">
                            {/* Candidate Info */}
                            <div className="flex items-start justify-between gap-2 mb-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="text-sm font-semibold text-slate-800">{candidate.full_name}</p>
                                  {candidate.belt_promoted && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-xs font-semibold">
                                      <Trophy size={10} />
                                      Promu
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                  {candidate.license_no && <span className="text-xs text-slate-400">{candidate.license_no}</span>}
                                  {candidate.club_name && <span className="text-xs text-slate-400">· {candidate.club_name}</span>}
                                  {candidate.current_belt && <BeltBadge beltId={candidate.current_belt} size="xs" />}
                                </div>
                              </div>
                              {decisionCfg && (
                                <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold border ${decisionCfg.color} ${decisionCfg.bg} ${decisionCfg.border}`}>
                                  {decisionCfg.icon}
                                  {decisionCfg.label}
                                </span>
                              )}
                            </div>

                            {/* Grade Entry Row */}
                            <div className="grid grid-cols-12 gap-2 items-end">
                              {/* Score */}
                              <div className="col-span-3">
                                <label className="block text-xs font-medium text-slate-500 mb-1">Note /20</label>
                                <input
                                  type="number"
                                  min="0"
                                  max="20"
                                  step="0.5"
                                  disabled={isPublished}
                                  value={edit.exam_score}
                                  onChange={(e) => setEdits((prev) => ({ ...prev, [candidate.id]: { ...edit, exam_score: e.target.value } }))}
                                  placeholder="—"
                                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-sm text-center focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] disabled:bg-slate-50 disabled:text-slate-400"
                                />
                              </div>

                              {/* Grade */}
                              <div className="col-span-3">
                                <label className="block text-xs font-medium text-slate-500 mb-1">Mention</label>
                                <select
                                  disabled={isPublished}
                                  value={edit.exam_grade}
                                  onChange={(e) => setEdits((prev) => ({ ...prev, [candidate.id]: { ...edit, exam_grade: e.target.value } }))}
                                  className="w-full px-2 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] disabled:bg-slate-50 disabled:text-slate-400"
                                >
                                  <option value="">—</option>
                                  <option value="Passable">Passable</option>
                                  <option value="Assez bien">Assez bien</option>
                                  <option value="Bien">Bien</option>
                                  <option value="Très bien">Très bien</option>
                                  <option value="Excellent">Excellent</option>
                                </select>
                              </div>

                              {/* Decision */}
                              <div className="col-span-4">
                                <label className="block text-xs font-medium text-slate-500 mb-1">Décision *</label>
                                <div className="flex gap-1">
                                  {(['reçu', 'ajourné', 'absent'] as ExamDecision[]).map((d) => {
                                    if (!d) return null;
                                    const cfg = DECISION_CONFIG[d];
                                    const isActive = edit.exam_decision === d;
                                    return (
                                      <button
                                        key={d}
                                        disabled={isPublished}
                                        onClick={() => setEdits((prev) => ({ ...prev, [candidate.id]: { ...edit, exam_decision: isActive ? null : d } }))}
                                        title={cfg.label}
                                        className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${isActive ? `${cfg.bg} ${cfg.color} ${cfg.border}` : 'bg-white text-slate-400 border-slate-200 hover:border-slate-300'}`}
                                      >
                                        {d === 'reçu' ? '✓' : d === 'ajourné' ? '~' : '✗'}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Save */}
                              <div className="col-span-2 flex justify-end">
                                {!isPublished && (
                                  <button
                                    onClick={() => saveCandidate(candidate.id)}
                                    disabled={isSaving}
                                    className="w-full py-2 bg-[#1e3a5f] text-white rounded-lg text-xs font-semibold hover:bg-[#2d5a8e] transition-colors disabled:opacity-50 flex items-center justify-center"
                                  >
                                    {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Notes */}
                            {!isPublished && (
                              <div className="mt-2">
                                <input
                                  type="text"
                                  disabled={isPublished}
                                  value={edit.result_notes}
                                  onChange={(e) => setEdits((prev) => ({ ...prev, [candidate.id]: { ...edit, result_notes: e.target.value } }))}
                                  placeholder="Observations (optionnel)…"
                                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] disabled:bg-slate-50"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Publish Footer */}
                    {!selectedSession.results_published && candidates.length > 0 && (
                      <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-500">
                          {stats.pending > 0
                            ? `${stats.pending} candidat(s) sans décision`
                            : 'Toutes les décisions sont saisies'}
                        </p>
                        <button
                          onClick={() => setShowPublishModal(true)}
                          disabled={!canPublish}
                          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white rounded-xl text-sm font-semibold hover:from-emerald-700 hover:to-emerald-800 transition-all shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Send size={15} />
                          Publier & Notifier les candidats
                        </button>
                      </div>
                    )}

                    {selectedSession.results_published && selectedSession.results_published_at && (
                      <div className="p-4 border-t border-slate-100 bg-emerald-50/50 flex items-center gap-2 text-xs text-emerald-700">
                        <CheckCircle2 size={14} />
                        Résultats publiés le {new Date(selectedSession.results_published_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
