'use client';
import { applyAppeal } from '@/lib/phase384-appeals';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { AlertTriangle, Search, RefreshCw, ChevronDown, Eye, Flag, CheckCircle2, Clock, XCircle, FileText, Send, X, Shield, Swords, Star, Filter, Plus, Paperclip, MessageSquare, BarChart2, TrendingUp, AlertCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type DisputeStatus = 'open' | 'pending' | 'under_review' | 'resolved' | 'rejected' | 'withdrawn' | 'escalated';
type ProtestType = 'score' | 'eligibility' | 'conduct' | 'procedure' | 'other';
type DiscrepancyFlag = 'score_mismatch' | 'penalty_error' | 'winner_wrong' | 'category_error' | 'other';

interface Competition { id: string; name: string; date_start?: string | null; }

interface ScoreRecord {
  id: string;
  competition_id: string | null;
  match_slot_id: string | null;
  tatami_number: number;
  category_name: string | null;
  red_athlete: string | null;
  blue_athlete: string | null;
  red_total_score: number;
  blue_total_score: number;
  red_total_penalties: number;
  blue_total_penalties: number;
  rounds_completed: number;
  match_status: string;
  winner: string | null;
  decision_type: string | null;
  last_updated: string | null;
  entered_by: string | null;
  bout_id: string | null;
  red_score: number | null;
  blue_score: number | null;
}

interface Dispute {
  id: string;
  competition_id: string | null;
  submitted_by: string | null;
  athlete_name: string | null;
  club_name: string | null;
  category_name: string | null;
  protest_type: ProtestType;
  description: string;
  status: DisputeStatus;
  resolution_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface NewDisputeForm {
  competition_id: string;
  athlete_name: string;
  club_name: string;
  category_name: string;
  protest_type: ProtestType;
  description: string;
  discrepancy_flag: DiscrepancyFlag;
  score_ref_id: string;
  evidence_notes: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const statusConfig: Record<DisputeStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  open:         { label: 'Ouvert',       color: 'text-sky-700',    bg: 'bg-sky-50 border border-sky-200',    icon: FileText },
  pending:      { label: 'En attente',   color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200', icon: Clock },
  under_review: { label: 'En examen',    color: 'text-violet-700', bg: 'bg-violet-50 border border-violet-200', icon: Shield },
  resolved:     { label: 'Résolu',       color: 'text-emerald-700',bg: 'bg-emerald-50 border border-emerald-200', icon: CheckCircle2 },
  rejected:     { label: 'Rejeté',       color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',    icon: XCircle },
  escalated:    { label: 'Escaladé', color: 'text-orange-700', bg: 'bg-orange-50 border border-orange-200', icon: Clock },
  withdrawn:    { label: 'Retiré',       color: 'text-slate-600',  bg: 'bg-slate-50 border border-slate-200', icon: AlertCircle },
};

const protestTypeLabels: Record<ProtestType, string> = {
  score:       'Erreur de score',
  eligibility: 'Éligibilité',
  conduct:     'Comportement',
  procedure:   'Procédure',
  other:       'Autre',
};

const discrepancyLabels: Record<DiscrepancyFlag, string> = {
  score_mismatch: 'Score incorrect',
  penalty_error:  'Pénalité erronée',
  winner_wrong:   'Vainqueur incorrect',
  category_error: 'Erreur de catégorie',
  other:          'Autre incohérence',
};

const winnerLabel = (w: string | null) => {
  if (w === 'red') return { label: 'Rouge', color: 'text-red-600 bg-red-50', dot: 'bg-red-500' };
  if (w === 'blue') return { label: 'Bleu',  color: 'text-blue-600 bg-blue-50', dot: 'bg-blue-500' };
  return { label: 'Nul', color: 'text-slate-600 bg-slate-50', dot: 'bg-slate-400' };
};

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const emptyForm = (): NewDisputeForm => ({
  competition_id: '',
  athlete_name: '',
  club_name: '',
  category_name: '',
  protest_type: 'score',
  description: '',
  discrepancy_flag: 'score_mismatch',
  score_ref_id: '',
  evidence_notes: '',
});

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function CoachScoreDisputeReviewPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [scores, setScores] = useState<ScoreRecord[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [activeTab, setActiveTab] = useState<'scores' | 'disputes'>('scores');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [viewDispute, setViewDispute] = useState<Dispute | null>(null);
  const [viewScore, setViewScore] = useState<ScoreRecord | null>(null);
  const [form, setForm] = useState<NewDisputeForm>(emptyForm());
  const [prefillScore, setPrefillScore] = useState<ScoreRecord | null>(null);

  // ── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  // ── Fetch scores ────────────────────────────────────────────────────────────
  const fetchScores = useCallback(async () => {
    setLoading(true);
    const query = supabase
      .from('match_score_summary')
      .select('*')
      .order('last_updated', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setScores((data as ScoreRecord[]) || []);
    setLoading(false);
  }, [selectedComp]);

  // ── Fetch disputes ──────────────────────────────────────────────────────────
  const fetchDisputes = useCallback(async () => {
    setLoading(true);
    const query = supabase
      .from('competition_protests')
      .select('*')
      .order('created_at', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setDisputes((data as Dispute[]) || []);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchScores(); fetchDisputes(); }, [fetchScores, fetchDisputes]);

  // ── Open dispute modal (optionally pre-filled from a score) ─────────────────
  const openDisputeFromScore = (score: ScoreRecord) => {
    setPrefillScore(score);
    setForm({
      ...emptyForm(),
      competition_id: score.competition_id || selectedComp,
      category_name: score.category_name || '',
      score_ref_id: score.id,
    });
    setShowDisputeModal(true);
  };

  const openBlankDispute = () => {
    setPrefillScore(null);
    setForm({ ...emptyForm(), competition_id: selectedComp });
    setShowDisputeModal(true);
  };

  // ── Submit dispute ──────────────────────────────────────────────────────────
  const submitDispute = async () => {
    if (!form.description.trim()) {
      addToast({ type: 'error', message: 'Veuillez décrire le litige' });
      return;
    }
    if (!form.competition_id) {
      addToast({ type: 'error', message: 'Sélectionnez une compétition' });
      return;
    }
    setSaving(true);
    const fullDescription = [
      form.description,
      form.discrepancy_flag !== 'other' ? `Incohérence: ${discrepancyLabels[form.discrepancy_flag]}` : '',
      form.evidence_notes ? `Preuves: ${form.evidence_notes}` : '',
      form.score_ref_id ? `Réf. score: ${form.score_ref_id}` : '',
    ].filter(Boolean).join('\n\n');

    try {
      await applyAppeal(supabase, { id: crypto.randomUUID(), competition_id: form.competition_id, updated_at: '' }, 'create', {
        athlete_name: form.athlete_name, club_name: form.club_name, category_name: form.category_name,
        protest_type: form.protest_type, description: fullDescription, discrepancy_flag: form.discrepancy_flag,
        score_ref_id: form.score_ref_id || null, evidence_notes: form.evidence_notes,
      });
      addToast({ type: 'success', message: 'Litige soumis avec succès' });
      setShowDisputeModal(false); setForm(emptyForm()); setPrefillScore(null); fetchDisputes();
    } catch (err) { addToast({ type: 'error', message: err instanceof Error ? err.message : 'Litige non confirmé.' }); }
    finally { setSaving(false); }
  };
  const withdrawDispute = async (id: string) => {
    const claim = disputes.find(d => d.id === id);
    if (!claim) return;
    try { await applyAppeal(supabase, claim, 'withdraw', {}); addToast({ type: 'success', message: 'Litige retiré' }); fetchDisputes(); }
    catch (err) { addToast({ type: 'error', message: err instanceof Error ? err.message : 'Retrait non confirmé.' }); }
  };

  // ── Filtered lists ──────────────────────────────────────────────────────────
  const filteredScores = scores.filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      s.category_name?.toLowerCase().includes(q) ||
      s.red_athlete?.toLowerCase().includes(q) ||
      s.blue_athlete?.toLowerCase().includes(q)
    );
  });

  const filteredDisputes = disputes.filter(d => {
    const matchSearch = !search || (
      d.athlete_name?.toLowerCase().includes(search.toLowerCase()) ||
      d.club_name?.toLowerCase().includes(search.toLowerCase()) ||
      d.category_name?.toLowerCase().includes(search.toLowerCase()) ||
      d.description?.toLowerCase().includes(search.toLowerCase())
    );
    const matchStatus = statusFilter === 'all' || d.status === statusFilter;
    return matchSearch && matchStatus;
  });

  // ── KPIs ────────────────────────────────────────────────────────────────────
  const kpis = {
    totalScores: scores.length,
    completedMatches: scores.filter(s => s.match_status === 'completed').length,
    openDisputes: disputes.filter(d => d.status === 'open' || d.status === 'pending').length,
    resolvedDisputes: disputes.filter(d => d.status === 'resolved').length,
  };

  // ── Guard ───────────────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <Shield className="w-12 h-12 text-red-400 mx-auto mb-3" />
          <p className="text-slate-300 font-medium">Accès non autorisé</p>
          <p className="text-slate-500 text-sm mt-1">Réservé aux coaches et staff fédéral</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">

        {/* ── Header ─────────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
                <Flag className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Revue des Scores & Litiges</h1>
            </div>
            <p className="text-slate-400 text-sm">Consultez les scores arbitres, signalez des incohérences et initiez des litiges formels</p>
          </div>
          <button
            onClick={openBlankDispute}
            className="flex items-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold rounded-xl text-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nouveau litige
          </button>
        </div>

        {/* ── KPI Strip ──────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Scores soumis', value: kpis.totalScores, icon: BarChart2, color: 'text-sky-400', bg: 'bg-sky-500/10' },
            { label: 'Matchs terminés', value: kpis.completedMatches, icon: CheckCircle2, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
            { label: 'Litiges ouverts', value: kpis.openDisputes, icon: AlertTriangle, color: 'text-amber-400', bg: 'bg-amber-500/10' },
            { label: 'Litiges résolus', value: kpis.resolvedDisputes, icon: TrendingUp, color: 'text-violet-400', bg: 'bg-violet-500/10' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center flex-shrink-0`}>
                <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
              <div>
                <p className="text-xl font-bold text-white">{kpi.value}</p>
                <p className="text-xs text-slate-400">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Filters ────────────────────────────────────────────────────────── */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-6 flex flex-col sm:flex-row gap-3">
          {/* Competition selector */}
          <div className="relative flex-1">
            <select
              value={selectedComp}
              onChange={e => setSelectedComp(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 appearance-none pr-8 focus:outline-none focus:border-sky-500"
            >
              <option value="">Toutes les compétitions</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          </div>

          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher athlète, catégorie…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Status filter (disputes tab only) */}
          {activeTab === 'disputes' && (
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-8 py-2 text-sm text-slate-200 appearance-none focus:outline-none focus:border-sky-500"
              >
                <option value="all">Tous statuts</option>
                {(Object.keys(statusConfig) as DisputeStatus[]).map(s => (
                  <option key={s} value={s}>{statusConfig[s].label}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>
          )}

          <button
            onClick={() => { fetchScores(); fetchDisputes(); }}
            className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-sm text-slate-300 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* ── Tabs ───────────────────────────────────────────────────────────── */}
        <div className="flex gap-1 mb-5 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit">
          {[
            { key: 'scores', label: 'Scores Arbitres', icon: Swords, count: filteredScores.length },
            { key: 'disputes', label: 'Litiges', icon: Flag, count: filteredDisputes.length },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as 'scores' | 'disputes')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-slate-700 text-white' :'text-slate-400 hover:text-slate-200'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === tab.key ? 'bg-slate-600 text-slate-200' : 'bg-slate-800 text-slate-500'}`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: SCORES
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'scores' && (
          <div className="space-y-3">
            {loading && (
              <div className="flex items-center justify-center py-16">
                <div className="w-6 h-6 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            {!loading && filteredScores.length === 0 && (
              <div className="text-center py-16 text-slate-500">
                <Swords className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucun score soumis trouvé</p>
              </div>
            )}
            {!loading && filteredScores.map(score => {
              const w = winnerLabel(score.winner);
              const isCompleted = score.match_status === 'completed';
              return (
                <div key={score.id} className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-4 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    {/* Match info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className="text-xs font-medium px-2 py-0.5 bg-slate-800 text-slate-300 rounded-full">
                          Tatami {score.tatami_number}
                        </span>
                        {score.category_name && (
                          <span className="text-xs text-slate-400">{score.category_name}</span>
                        )}
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          isCompleted ? 'bg-emerald-900/50 text-emerald-400' : 'bg-amber-900/50 text-amber-400'
                        }`}>
                          {isCompleted ? 'Terminé' : score.match_status === 'in_progress' ? 'En cours' : 'En attente'}
                        </span>
                      </div>

                      {/* Athletes vs */}
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0" />
                          <span className="text-sm font-medium text-slate-200 truncate">{score.red_athlete || 'Rouge'}</span>
                          <span className="text-lg font-bold text-red-400">{score.red_total_score ?? score.red_score ?? 0}</span>
                        </div>
                        <span className="text-slate-600 text-xs font-bold">VS</span>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-lg font-bold text-blue-400">{score.blue_total_score ?? score.blue_score ?? 0}</span>
                          <span className="text-sm font-medium text-slate-200 truncate">{score.blue_athlete || 'Bleu'}</span>
                          <div className="w-2.5 h-2.5 rounded-full bg-blue-500 flex-shrink-0" />
                        </div>
                      </div>

                      {/* Penalties */}
                      {(score.red_total_penalties > 0 || score.blue_total_penalties > 0) && (
                        <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                          <span>Pénalités Rouge: <span className="text-red-400">{score.red_total_penalties}</span></span>
                          <span>Pénalités Bleu: <span className="text-blue-400">{score.blue_total_penalties}</span></span>
                        </div>
                      )}
                    </div>

                    {/* Winner + actions */}
                    <div className="flex items-center gap-3 flex-shrink-0">
                      {score.winner && (
                        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${w.color}`}>
                          <div className={`w-2 h-2 rounded-full ${w.dot}`} />
                          Vainqueur: {w.label}
                        </div>
                      )}
                      <button
                        onClick={() => setViewScore(score)}
                        className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
                        title="Voir détails"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openDisputeFromScore(score)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 rounded-lg text-xs font-medium transition-colors"
                        title="Signaler une incohérence"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Signaler
                      </button>
                    </div>
                  </div>

                  {score.last_updated && (
                    <p className="text-xs text-slate-600 mt-2">
                      Mis à jour: {new Date(score.last_updated).toLocaleString('fr-FR')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: DISPUTES
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'disputes' && (
          <div className="space-y-3">
            {loading && (
              <div className="flex items-center justify-center py-16">
                <div className="w-6 h-6 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            {!loading && filteredDisputes.length === 0 && (
              <div className="text-center py-16 text-slate-500">
                <Flag className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucun litige trouvé</p>
                <button
                  onClick={openBlankDispute}
                  className="mt-4 flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold rounded-xl text-sm transition-colors mx-auto"
                >
                  <Plus className="w-4 h-4" />
                  Initier un litige
                </button>
              </div>
            )}
            {!loading && filteredDisputes.map(dispute => {
              const sc = statusConfig[dispute.status];
              const StatusIcon = sc.icon;
              const canWithdraw = dispute.status === 'open' || dispute.status === 'pending';
              return (
                <div key={dispute.id} className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-4 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className={`flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full ${sc.bg} ${sc.color}`}>
                          <StatusIcon className="w-3 h-3" />
                          {sc.label}
                        </span>
                        <span className="text-xs px-2 py-0.5 bg-slate-800 text-slate-400 rounded-full">
                          {protestTypeLabels[dispute.protest_type]}
                        </span>
                        {dispute.category_name && (
                          <span className="text-xs text-slate-500">{dispute.category_name}</span>
                        )}
                      </div>

                      <p className="text-sm text-slate-200 font-medium mb-1">
                        {dispute.athlete_name || 'Athlète non précisé'}
                        {dispute.club_name && <span className="text-slate-400 font-normal"> — {dispute.club_name}</span>}
                      </p>
                      <p className="text-sm text-slate-400 line-clamp-2">{dispute.description}</p>

                      {dispute.resolution_notes && (
                        <div className="mt-2 p-2 bg-slate-800 rounded-lg border-l-2 border-emerald-500">
                          <p className="text-xs text-emerald-400 font-medium mb-0.5">Résolution</p>
                          <p className="text-xs text-slate-300">{dispute.resolution_notes}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => setViewDispute(dispute)}
                        className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
                        title="Voir détails"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {canWithdraw && (
                        <button
                          onClick={() => withdrawDispute(dispute.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-slate-200 rounded-lg text-xs transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                          Retirer
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 mt-2">
                    Soumis le {new Date(dispute.created_at).toLocaleString('fr-FR')}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════════
          MODAL: Score Detail
      ══════════════════════════════════════════════════════════════════════════ */}
      {viewScore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Swords className="w-4 h-4 text-sky-400" />
                Détail du score
              </h2>
              <button onClick={() => setViewScore(null)} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-800 rounded-lg p-3">
                  <p className="text-xs text-slate-500 mb-1">Tatami</p>
                  <p className="font-semibold text-white">{viewScore.tatami_number}</p>
                </div>
                <div className="bg-slate-800 rounded-lg p-3">
                  <p className="text-xs text-slate-500 mb-1">Catégorie</p>
                  <p className="font-semibold text-white">{viewScore.category_name || '—'}</p>
                </div>
                <div className="bg-red-900/30 border border-red-800/40 rounded-lg p-3">
                  <p className="text-xs text-red-400 mb-1">Rouge — {viewScore.red_athlete || 'N/A'}</p>
                  <p className="text-2xl font-bold text-red-300">{viewScore.red_total_score ?? viewScore.red_score ?? 0}</p>
                  <p className="text-xs text-slate-500 mt-1">Pénalités: {viewScore.red_total_penalties}</p>
                </div>
                <div className="bg-blue-900/30 border border-blue-800/40 rounded-lg p-3">
                  <p className="text-xs text-blue-400 mb-1">Bleu — {viewScore.blue_athlete || 'N/A'}</p>
                  <p className="text-2xl font-bold text-blue-300">{viewScore.blue_total_score ?? viewScore.blue_score ?? 0}</p>
                  <p className="text-xs text-slate-500 mt-1">Pénalités: {viewScore.blue_total_penalties}</p>
                </div>
              </div>
              {viewScore.winner && (
                <div className="flex items-center gap-2 p-3 bg-slate-800 rounded-lg">
                  <Star className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">Vainqueur: <span className="font-semibold text-white">{winnerLabel(viewScore.winner).label}</span></span>
                  {viewScore.decision_type && <span className="text-xs text-slate-500">({viewScore.decision_type})</span>}
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => { setViewScore(null); openDisputeFromScore(viewScore); }}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold rounded-xl text-sm transition-colors"
                >
                  <AlertTriangle className="w-4 h-4" />
                  Signaler une incohérence
                </button>
                <button
                  onClick={() => setViewScore(null)}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          MODAL: Dispute Detail
      ══════════════════════════════════════════════════════════════════════════ */}
      {viewDispute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-400" />
                Détail du litige
              </h2>
              <button onClick={() => setViewDispute(null)} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                {(() => { const sc = statusConfig[viewDispute.status]; const SI = sc.icon; return (
                  <span className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${sc.bg} ${sc.color}`}>
                    <SI className="w-3.5 h-3.5" />
                    {sc.label}
                  </span>
                ); })()}
                <span className="text-xs px-2.5 py-1 bg-slate-800 text-slate-400 rounded-full">
                  {protestTypeLabels[viewDispute.protest_type]}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-slate-500 mb-0.5">Athlète</p>
                  <p className="text-slate-200">{viewDispute.athlete_name || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-0.5">Club</p>
                  <p className="text-slate-200">{viewDispute.club_name || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-0.5">Catégorie</p>
                  <p className="text-slate-200">{viewDispute.category_name || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-0.5">Soumis le</p>
                  <p className="text-slate-200">{new Date(viewDispute.created_at).toLocaleDateString('fr-FR')}</p>
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Description & preuves</p>
                <p className="text-sm text-slate-300 bg-slate-800 rounded-lg p-3 whitespace-pre-wrap">{viewDispute.description}</p>
              </div>
              {viewDispute.resolution_notes && (
                <div>
                  <p className="text-xs text-emerald-400 mb-1">Résolution fédérale</p>
                  <p className="text-sm text-slate-300 bg-emerald-900/20 border border-emerald-800/40 rounded-lg p-3">{viewDispute.resolution_notes}</p>
                </div>
              )}
              <button
                onClick={() => setViewDispute(null)}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          MODAL: New Dispute Form
      ══════════════════════════════════════════════════════════════════════════ */}
      {showDisputeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-800 sticky top-0 bg-slate-900 z-10">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-amber-400" />
                Initier un litige formel
              </h2>
              <button
                onClick={() => { setShowDisputeModal(false); setForm(emptyForm()); setPrefillScore(null); }}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Pre-fill banner */}
              {prefillScore && (
                <div className="flex items-start gap-3 p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl">
                  <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-300">
                    <p className="font-semibold mb-0.5">Score pré-sélectionné</p>
                    <p>Tatami {prefillScore.tatami_number} — {prefillScore.red_athlete} vs {prefillScore.blue_athlete}</p>
                    <p>Score: Rouge {prefillScore.red_total_score} — Bleu {prefillScore.blue_total_score}</p>
                  </div>
                </div>
              )}

              {/* Competition */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Compétition <span className="text-red-400">*</span></label>
                <div className="relative">
                  <select
                    value={form.competition_id}
                    onChange={e => setForm(f => ({ ...f, competition_id: e.target.value }))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 appearance-none pr-8 focus:outline-none focus:border-amber-500"
                  >
                    <option value="">Sélectionner une compétition</option>
                    {competitions.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
              </div>

              {/* Athlete & Club */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Athlète concerné</label>
                  <input
                    type="text"
                    placeholder="Nom de l'athlète"
                    value={form.athlete_name}
                    onChange={e => setForm(f => ({ ...f, athlete_name: e.target.value }))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Club</label>
                  <input
                    type="text"
                    placeholder="Nom du club"
                    value={form.club_name}
                    onChange={e => setForm(f => ({ ...f, club_name: e.target.value }))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Catégorie</label>
                <input
                  type="text"
                  placeholder="Ex: -68kg Seniors Hommes"
                  value={form.category_name}
                  onChange={e => setForm(f => ({ ...f, category_name: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Type + Discrepancy */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Type de litige</label>
                  <div className="relative">
                    <select
                      value={form.protest_type}
                      onChange={e => setForm(f => ({ ...f, protest_type: e.target.value as ProtestType }))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 appearance-none pr-8 focus:outline-none focus:border-amber-500"
                    >
                      {(Object.keys(protestTypeLabels) as ProtestType[]).map(t => (
                        <option key={t} value={t}>{protestTypeLabels[t]}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Incohérence détectée</label>
                  <div className="relative">
                    <select
                      value={form.discrepancy_flag}
                      onChange={e => setForm(f => ({ ...f, discrepancy_flag: e.target.value as DiscrepancyFlag }))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 appearance-none pr-8 focus:outline-none focus:border-amber-500"
                    >
                      {(Object.keys(discrepancyLabels) as DiscrepancyFlag[]).map(d => (
                        <option key={d} value={d}>{discrepancyLabels[d]}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Description du litige <span className="text-red-400">*</span></label>
                <textarea
                  rows={4}
                  placeholder="Décrivez précisément l'incohérence constatée, les scores attendus vs soumis, et tout élément factuel pertinent…"
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>

              {/* Evidence notes */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5" />
                  Preuves & références
                </label>
                <textarea
                  rows={2}
                  placeholder="Vidéo, témoins, numéro de match, timestamp, captures d'écran disponibles…"
                  value={form.evidence_notes}
                  onChange={e => setForm(f => ({ ...f, evidence_notes: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>

              {/* Info banner */}
              <div className="flex items-start gap-2 p-3 bg-sky-500/10 border border-sky-500/20 rounded-xl">
                <MessageSquare className="w-4 h-4 text-sky-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-sky-300">
                  Ce litige sera transmis à la fédération pour examen avant approbation officielle des résultats.
                  Vous serez notifié de la décision.
                </p>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-1">
                <button
                  onClick={submitDispute}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-900 font-semibold rounded-xl text-sm transition-colors"
                >
                  {saving ? (
                    <div className="w-4 h-4 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {saving ? 'Envoi…' : 'Soumettre le litige'}
                </button>
                <button
                  onClick={() => { setShowDisputeModal(false); setForm(emptyForm()); setPrefillScore(null); }}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"
                >
                  Annuler
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
