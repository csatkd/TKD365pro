'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Shield, Search, RefreshCw, CheckCircle2, Clock, XCircle, FileText, X, Eye, ChevronDown, Filter, Swords, Save, AlertCircle, Calendar, Check, Ban, Pencil, ArrowUpCircle, Users } from 'lucide-react';



export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type DisputeStatus = 'open' | 'pending' | 'under_review' | 'resolved' | 'rejected' | 'withdrawn' | 'escalated';
type ProtestType = 'score' | 'eligibility' | 'conduct' | 'procedure' | 'other';
type EscalationTarget = 'federation_director' | 'national_authority' | 'technical_committee' | 'ethics_committee';

interface Competition { id: string; name: string; date_start?: string | null; }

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
  evidence_notes?: string | null;
  discrepancy_flag?: string | null;
  score_ref_id?: string | null;
  escalation_reason?: string | null;
  escalation_target?: EscalationTarget | null;
  escalated_by?: string | null;
  escalated_at?: string | null;
  escalation_notes?: string | null;
}

interface ScoreRecord {
  id: string;
  competition_id: string | null;
  tatami_number: number;
  category_name: string | null;
  red_athlete: string | null;
  blue_athlete: string | null;
  red_total_score: number;
  blue_total_score: number;
  red_total_penalties: number;
  blue_total_penalties: number;
  match_status: string;
  winner: string | null;
  decision_type: string | null;
  last_updated: string | null;
}

interface ReviewForm {
  decision: 'approve' | 'reject' | 'escalate' | '';
  rationale: string;
  update_score: boolean;
  new_red_score: string;
  new_blue_score: string;
  new_winner: 'red' | 'blue' | 'draw' | '';
  new_decision_type: string;
  escalation_target: EscalationTarget | '';
  escalation_reason: string;
  escalation_notes: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const statusConfig: Record<DisputeStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  open:         { label: 'Ouvert',       color: 'text-sky-700',    bg: 'bg-sky-50 border border-sky-200',       icon: FileText },
  pending:      { label: 'En attente',   color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200',   icon: Clock },
  under_review: { label: 'En examen',    color: 'text-violet-700', bg: 'bg-violet-50 border border-violet-200', icon: Shield },
  resolved:     { label: 'Résolu',       color: 'text-emerald-700',bg: 'bg-emerald-50 border border-emerald-200',icon: CheckCircle2 },
  rejected:     { label: 'Rejeté',       color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',       icon: XCircle },
  withdrawn:    { label: 'Retiré',       color: 'text-slate-600',  bg: 'bg-slate-50 border border-slate-200',   icon: AlertCircle },
  escalated:    { label: 'Escaladé',     color: 'text-orange-700', bg: 'bg-orange-50 border border-orange-200', icon: ArrowUpCircle },
};

const protestTypeLabels: Record<ProtestType, string> = {
  score:       'Erreur de score',
  eligibility: 'Éligibilité',
  conduct:     'Comportement',
  procedure:   'Procédure',
  other:       'Autre',
};

const escalationTargetLabels: Record<EscalationTarget, string> = {
  federation_director:  'Directeur Fédéral',
  national_authority:   'Autorité Nationale',
  technical_committee:  'Comité Technique',
  ethics_committee:     'Comité d\'Éthique',
};

const emptyReview = (): ReviewForm => ({
  decision: '',
  rationale: '',
  update_score: false,
  new_red_score: '',
  new_blue_score: '',
  new_winner: '',
  new_decision_type: '',
  escalation_target: '',
  escalation_reason: '',
  escalation_notes: '',
});

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function FederationDisputeReviewPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [selectedDispute, setSelectedDispute] = useState<Dispute | null>(null);
  const [linkedScore, setLinkedScore] = useState<ScoreRecord | null>(null);
  const [reviewForm, setReviewForm] = useState<ReviewForm>(emptyReview());
  const [showReviewPanel, setShowReviewPanel] = useState(false);

  // KPIs
  const kpiOpen = disputes.filter(d => d.status === 'open' || d.status === 'pending').length;
  const kpiUnderReview = disputes.filter(d => d.status === 'under_review').length;
  const kpiResolved = disputes.filter(d => d.status === 'resolved').length;
  const kpiRejected = disputes.filter(d => d.status === 'rejected').length;
  const kpiEscalated = disputes.filter(d => d.status === 'escalated').length;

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

  useEffect(() => { fetchDisputes(); }, [fetchDisputes]);

  // ── Fetch linked score when dispute selected ────────────────────────────────
  useEffect(() => {
    if (!selectedDispute?.score_ref_id) { setLinkedScore(null); return; }
    const fetchScore = async () => {
      const { data } = await supabase
        .from('match_score_summary')
        .select('*')
        .eq('id', selectedDispute.score_ref_id!)
        .single();
      setLinkedScore(data as ScoreRecord | null);
    };
    fetchScore();
  }, [selectedDispute]);

  // ── Open review panel ───────────────────────────────────────────────────────
  const openReview = (dispute: Dispute) => {
    setSelectedDispute(dispute);
    setReviewForm(emptyReview());
    setShowReviewPanel(true);
  };

  const closeReview = () => {
    setShowReviewPanel(false);
    setSelectedDispute(null);
    setLinkedScore(null);
    setReviewForm(emptyReview());
  };

  // ── Mark as under review ────────────────────────────────────────────────────
  const markUnderReview = async (dispute: Dispute) => {
    if (dispute.status !== 'open' && dispute.status !== 'pending') return;
    const { error } = await supabase
      .from('competition_protests')
      .update({ status: 'under_review', updated_at: new Date().toISOString() })
      .eq('id', dispute.id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Litige marqué "En examen"' }); fetchDisputes(); }
  };

  // ── Submit escalation ───────────────────────────────────────────────────────
  const submitEscalation = async () => {
    if (!selectedDispute || !reviewForm.escalation_target || !reviewForm.escalation_reason.trim()) {
      addToast({ type: 'error', message: 'Veuillez sélectionner une autorité et rédiger la raison de l\'escalade.' });
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('competition_protests')
        .update({
          status: 'escalated',
          escalation_reason: reviewForm.escalation_reason,
          escalation_target: reviewForm.escalation_target,
          escalation_notes: reviewForm.escalation_notes || null,
          escalated_by: user?.id,
          escalated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedDispute.id);
      if (error) throw error;

      // Insert notification for escalation target
      await supabase.from('notifications').insert({
        type: 'dispute_escalated',
        title: 'Litige escaladé pour décision finale',
        message: `Un litige (${protestTypeLabels[selectedDispute.protest_type]}) concernant ${selectedDispute.athlete_name || 'un athlète'} a été escaladé vers ${escalationTargetLabels[reviewForm.escalation_target as EscalationTarget]} pour appel final.`,
        role_target: 'federation',
        metadata: {
          dispute_id: selectedDispute.id,
          escalation_target: reviewForm.escalation_target,
          escalation_reason: reviewForm.escalation_reason,
          athlete_name: selectedDispute.athlete_name,
          protest_type: selectedDispute.protest_type,
        },
        is_read: false,
        created_at: new Date().toISOString(),
      });

      addToast({ type: 'success', message: `Litige escaladé vers ${escalationTargetLabels[reviewForm.escalation_target as EscalationTarget]} avec succès.` });
      fetchDisputes();
      closeReview();
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de l\'escalade.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Submit decision ─────────────────────────────────────────────────────────
  const submitDecision = async () => {
    if (reviewForm.decision === 'escalate') {
      await submitEscalation();
      return;
    }
    if (!selectedDispute || !reviewForm.decision || !reviewForm.rationale.trim()) {
      addToast({ type: 'error', message: 'Veuillez choisir une décision et rédiger une justification.' });
      return;
    }
    setSaving(true);
    try {
      const newStatus: DisputeStatus = reviewForm.decision === 'approve' ? 'resolved' : 'rejected';
      const { error: disputeErr } = await supabase
        .from('competition_protests')
        .update({
          status: newStatus,
          resolution_notes: reviewForm.rationale,
          resolved_by: user?.id,
          resolved_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedDispute.id);
      if (disputeErr) throw disputeErr;

      // Update match score if requested
      if (reviewForm.update_score && linkedScore && reviewForm.decision === 'approve') {
        const scoreUpdate: Record<string, unknown> = { last_updated: new Date().toISOString() };
        if (reviewForm.new_red_score !== '') scoreUpdate.red_total_score = parseInt(reviewForm.new_red_score);
        if (reviewForm.new_blue_score !== '') scoreUpdate.blue_total_score = parseInt(reviewForm.new_blue_score);
        if (reviewForm.new_winner) scoreUpdate.winner = reviewForm.new_winner;
        if (reviewForm.new_decision_type) scoreUpdate.decision_type = reviewForm.new_decision_type;
        const { error: scoreErr } = await supabase
          .from('match_score_summary')
          .update(scoreUpdate)
          .eq('id', linkedScore.id);
        if (scoreErr) throw scoreErr;
      }

      addToast({ type: 'success', message: `Litige ${newStatus === 'resolved' ? 'approuvé et résolu' : 'rejeté'} avec succès.` });
      fetchDisputes();
      closeReview();
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la décision.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Filter disputes ─────────────────────────────────────────────────────────
  const filtered = disputes.filter(d => {
    const q = search.toLowerCase();
    const matchSearch = !q ||
      d.athlete_name?.toLowerCase().includes(q) ||
      d.club_name?.toLowerCase().includes(q) ||
      d.category_name?.toLowerCase().includes(q) ||
      d.description?.toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || d.status === statusFilter;
    const matchType = typeFilter === 'all' || d.protest_type === typeFilter;
    return matchSearch && matchStatus && matchType;
  });

  const fmt = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const isDecided = (d: Dispute) => d.status === 'resolved' || d.status === 'rejected' || d.status === 'withdrawn' || d.status === 'escalated';

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <RefreshCw className="w-5 h-5 animate-spin" />
          <span className="text-sm font-medium">Vérification des accès…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-violet-600 flex items-center justify-center shadow-sm">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Revue des Litiges — Staff Fédéral</h1>
              <p className="text-sm text-slate-500 mt-0.5">Examiner, approuver, rejeter ou escalader les litiges vers un directeur fédéral ou autorité nationale.</p>
            </div>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-8">
          {[
            { label: 'En attente', value: kpiOpen, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
            { label: 'En examen', value: kpiUnderReview, icon: Shield, color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200' },
            { label: 'Résolus', value: kpiResolved, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
            { label: 'Rejetés', value: kpiRejected, icon: XCircle, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
            { label: 'Escaladés', value: kpiEscalated, icon: ArrowUpCircle, color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-200' },
          ].map(({ label, value, icon, color, bg, border }) => {
            const KpiIcon = icon;
            return (
            <div key={label} className={`rounded-xl border ${border} ${bg} p-4 flex items-center gap-3`}>
              <div className={`w-9 h-9 rounded-lg bg-white flex items-center justify-center shadow-sm`}>
                <KpiIcon className={`w-4 h-4 ${color}`} />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">{value}</p>
                <p className="text-xs text-slate-500 font-medium">{label}</p>
              </div>
            </div>
            );
          })}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Competition selector */}
            <div className="relative">
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500 min-w-[200px]"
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
                placeholder="Rechercher athlète, club, catégorie…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            {/* Status filter */}
            <div className="relative">
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
              >
                <option value="all">Tous les statuts</option>
                <option value="open">Ouvert</option>
                <option value="pending">En attente</option>
                <option value="under_review">En examen</option>
                <option value="resolved">Résolu</option>
                <option value="rejected">Rejeté</option>
                <option value="withdrawn">Retiré</option>
                <option value="escalated">Escaladé</option>
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>

            {/* Type filter */}
            <div className="relative">
              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
              >
                <option value="all">Tous les types</option>
                <option value="score">Erreur de score</option>
                <option value="eligibility">Éligibilité</option>
                <option value="conduct">Comportement</option>
                <option value="procedure">Procédure</option>
                <option value="other">Autre</option>
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>

            <button
              onClick={fetchDisputes}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Disputes Table ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">
              Litiges soumis
              <span className="ml-2 text-xs font-normal text-slate-400">({filtered.length} résultat{filtered.length !== 1 ? 's' : ''})</span>
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400">
              <RefreshCw className="w-5 h-5 animate-spin mr-2" />
              <span className="text-sm">Chargement…</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Shield className="w-10 h-10 mb-3 opacity-30" />
              <p className="text-sm font-medium">Aucun litige trouvé</p>
              <p className="text-xs mt-1">Modifiez les filtres ou sélectionnez une autre compétition</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map(dispute => {
                const sc = statusConfig[dispute.status];
                const StatusIcon = sc.icon;
                const canReview = dispute.status === 'open' || dispute.status === 'pending' || dispute.status === 'under_review';
                return (
                  <div key={dispute.id} className="px-6 py-4 hover:bg-slate-50 transition-colors">
                    <div className="flex items-start gap-4">
                      {/* Status badge */}
                      <div className={`mt-0.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${sc.bg} ${sc.color} whitespace-nowrap`}>
                        <StatusIcon className="w-3 h-3" />
                        {sc.label}
                      </div>

                      {/* Main info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="text-sm font-semibold text-slate-800">
                            {dispute.athlete_name || 'Athlète non précisé'}
                          </span>
                          {dispute.club_name && (
                            <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{dispute.club_name}</span>
                          )}
                          {dispute.category_name && (
                            <span className="text-xs text-violet-600 bg-violet-50 px-2 py-0.5 rounded-full">{dispute.category_name}</span>
                          )}
                          <span className="text-xs text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full">
                            {protestTypeLabels[dispute.protest_type]}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600 line-clamp-2">{dispute.description}</p>
                        <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-400">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {fmt(dispute.created_at)} à {fmtTime(dispute.created_at)}
                          </span>
                          {dispute.resolved_at && (
                            <span className="flex items-center gap-1 text-emerald-600">
                              <CheckCircle2 className="w-3 h-3" />
                              Résolu le {fmt(dispute.resolved_at)}
                            </span>
                          )}
                          {dispute.escalated_at && (
                            <span className="flex items-center gap-1 text-orange-600">
                              <ArrowUpCircle className="w-3 h-3" />
                              Escaladé le {fmt(dispute.escalated_at)}
                              {dispute.escalation_target && ` → ${escalationTargetLabels[dispute.escalation_target]}`}
                            </span>
                          )}
                        </div>
                        {dispute.resolution_notes && (
                          <div className="mt-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                            <span className="font-medium text-slate-600">Décision : </span>
                            {dispute.resolution_notes}
                          </div>
                        )}
                        {dispute.escalation_reason && (
                          <div className="mt-2 text-xs text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
                            <span className="font-medium">Raison d'escalade : </span>
                            {dispute.escalation_reason}
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 shrink-0">
                        {(dispute.status === 'open' || dispute.status === 'pending') && (
                          <button
                            onClick={() => markUnderReview(dispute)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Examiner
                          </button>
                        )}
                        {canReview && (
                          <button
                            onClick={() => openReview(dispute)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 transition-colors shadow-sm"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Décider
                          </button>
                        )}
                        {!canReview && (
                          <button
                            onClick={() => openReview(dispute)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Voir
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Review Side Panel ── */}
      {showReviewPanel && selectedDispute && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div className="flex-1 bg-black/40 backdrop-blur-sm" onClick={closeReview} />

          {/* Panel */}
          <div className="w-full max-w-xl bg-white shadow-2xl flex flex-col overflow-hidden">
            {/* Panel header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center">
                  <Shield className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Décision sur le litige</h3>
                  <p className="text-xs text-slate-500">Approuver, rejeter ou escalader vers une autorité supérieure</p>
                </div>
              </div>
              <button onClick={closeReview} className="p-1.5 rounded-lg hover:bg-slate-200 transition-colors">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Dispute summary */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Détails du litige</h4>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-slate-400 mb-0.5">Athlète</p>
                    <p className="font-semibold text-slate-800">{selectedDispute.athlete_name || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 mb-0.5">Club</p>
                    <p className="font-semibold text-slate-800">{selectedDispute.club_name || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 mb-0.5">Catégorie</p>
                    <p className="font-semibold text-slate-800">{selectedDispute.category_name || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 mb-0.5">Type</p>
                    <p className="font-semibold text-slate-800">{protestTypeLabels[selectedDispute.protest_type]}</p>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-slate-400 mb-1">Description du litige</p>
                  <p className="text-sm text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">{selectedDispute.description}</p>
                </div>
                {selectedDispute.evidence_notes && (
                  <div>
                    <p className="text-xs text-slate-400 mb-1">Notes de preuves</p>
                    <p className="text-sm text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">{selectedDispute.evidence_notes}</p>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${statusConfig[selectedDispute.status].bg} ${statusConfig[selectedDispute.status].color}`}>
                    {React.createElement(statusConfig[selectedDispute.status].icon, { className: 'w-3 h-3' })}
                    {statusConfig[selectedDispute.status].label}
                  </span>
                  <span className="text-xs text-slate-400">{fmt(selectedDispute.created_at)}</span>
                </div>
              </div>

              {/* Linked score */}
              {linkedScore && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-semibold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Swords className="w-3.5 h-3.5" />
                    Score de match lié
                  </h4>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-red-50 border border-red-200 rounded-lg p-2">
                      <p className="text-xs text-red-500 font-medium mb-0.5">Rouge</p>
                      <p className="text-xl font-bold text-red-700">{linkedScore.red_total_score}</p>
                      {linkedScore.red_total_penalties > 0 && (
                        <p className="text-xs text-red-400">-{linkedScore.red_total_penalties} GJ</p>
                      )}
                    </div>
                    <div className="flex flex-col items-center justify-center">
                      <p className="text-xs text-slate-400 mb-1">Tatami {linkedScore.tatami_number}</p>
                      <p className="text-xs font-semibold text-slate-600">
                        {linkedScore.winner === 'red' ? '🏆 Rouge' : linkedScore.winner === 'blue' ? '🏆 Bleu' : 'Nul'}
                      </p>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-2">
                      <p className="text-xs text-blue-500 font-medium mb-0.5">Bleu</p>
                      <p className="text-xl font-bold text-blue-700">{linkedScore.blue_total_score}</p>
                      {linkedScore.blue_total_penalties > 0 && (
                        <p className="text-xs text-blue-400">-{linkedScore.blue_total_penalties} GJ</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Decision — only if not already decided */}
              {!isDecided(selectedDispute) ? (
                <>
                  {/* Decision buttons: Approve / Reject / Escalate */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-2">Décision *</label>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        onClick={() => setReviewForm(f => ({ ...f, decision: 'approve' }))}
                        className={`flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border-2 text-xs font-semibold transition-all ${
                          reviewForm.decision === 'approve' ?'border-emerald-500 bg-emerald-50 text-emerald-700' :'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        Approuver
                      </button>
                      <button
                        onClick={() => setReviewForm(f => ({ ...f, decision: 'reject' }))}
                        className={`flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border-2 text-xs font-semibold transition-all ${
                          reviewForm.decision === 'reject' ?'border-red-500 bg-red-50 text-red-700' :'border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50'
                        }`}
                      >
                        <Ban className="w-4 h-4" />
                        Rejeter
                      </button>
                      <button
                        onClick={() => setReviewForm(f => ({ ...f, decision: 'escalate' }))}
                        className={`flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border-2 text-xs font-semibold transition-all ${
                          reviewForm.decision === 'escalate' ?'border-orange-500 bg-orange-50 text-orange-700' :'border-slate-200 bg-white text-slate-600 hover:border-orange-300 hover:bg-orange-50'
                        }`}
                      >
                        <ArrowUpCircle className="w-4 h-4" />
                        Escalader
                      </button>
                    </div>
                    {reviewForm.decision === 'escalate' && (
                      <p className="mt-2 text-xs text-orange-600 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        Le litige sera transmis à l'autorité sélectionnée pour appel final. L'athlète et le coach ne seront notifiés qu'après la décision finale.
                      </p>
                    )}
                  </div>

                  {/* Approve / Reject: Rationale */}
                  {(reviewForm.decision === 'approve' || reviewForm.decision === 'reject') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        Justification / Motivation *
                      </label>
                      <textarea
                        rows={4}
                        placeholder="Rédigez la justification officielle de votre décision…"
                        value={reviewForm.rationale}
                        onChange={e => setReviewForm(f => ({ ...f, rationale: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
                      />
                    </div>
                  )}

                  {/* Escalation form */}
                  {reviewForm.decision === 'escalate' && (
                    <div className="border border-orange-200 bg-orange-50 rounded-xl p-4 space-y-4">
                      <div className="flex items-center gap-2 mb-1">
                        <Users className="w-4 h-4 text-orange-600" />
                        <h4 className="text-sm font-semibold text-orange-800">Escalade vers une autorité supérieure</h4>
                      </div>

                      {/* Target authority */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Autorité destinataire *
                        </label>
                        <div className="relative">
                          <select
                            value={reviewForm.escalation_target}
                            onChange={e => setReviewForm(f => ({ ...f, escalation_target: e.target.value as EscalationTarget | '' }))}
                            className="appearance-none w-full pl-3 pr-8 py-2 text-sm border border-orange-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                          >
                            <option value="">Sélectionner une autorité…</option>
                            <option value="federation_director">Directeur Fédéral</option>
                            <option value="national_authority">Autorité Nationale</option>
                            <option value="technical_committee">Comité Technique</option>
                            <option value="ethics_committee">Comité d'Éthique</option>
                          </select>
                          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                        </div>
                      </div>

                      {/* Escalation reason */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Raison de l'escalade *
                        </label>
                        <textarea
                          rows={3}
                          placeholder="Expliquez pourquoi le staff fédéral ne peut pas trancher ce litige et pourquoi une autorité supérieure est nécessaire…"
                          value={reviewForm.escalation_reason}
                          onChange={e => setReviewForm(f => ({ ...f, escalation_reason: e.target.value }))}
                          className="w-full px-3 py-2 text-sm border border-orange-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none bg-white"
                        />
                      </div>

                      {/* Additional notes */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Notes complémentaires <span className="font-normal text-slate-400">(optionnel)</span>
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Informations supplémentaires pour l'autorité destinataire…"
                          value={reviewForm.escalation_notes}
                          onChange={e => setReviewForm(f => ({ ...f, escalation_notes: e.target.value }))}
                          className="w-full px-3 py-2 text-sm border border-orange-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* Update score section — only if approving and linked score exists */}
                  {reviewForm.decision === 'approve' && linkedScore && (
                    <div className="border border-amber-200 bg-amber-50 rounded-xl p-4 space-y-3">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={reviewForm.update_score}
                          onChange={e => setReviewForm(f => ({ ...f, update_score: e.target.checked }))}
                          className="w-4 h-4 rounded accent-violet-600"
                        />
                        <span className="text-sm font-semibold text-amber-800">Mettre à jour le score du match</span>
                      </label>

                      {reviewForm.update_score && (
                        <div className="space-y-3 pt-1">
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Nouveau score Rouge</label>
                              <input
                                type="number"
                                min="0"
                                placeholder={String(linkedScore.red_total_score)}
                                value={reviewForm.new_red_score}
                                onChange={e => setReviewForm(f => ({ ...f, new_red_score: e.target.value }))}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Nouveau score Bleu</label>
                              <input
                                type="number"
                                min="0"
                                placeholder={String(linkedScore.blue_total_score)}
                                value={reviewForm.new_blue_score}
                                onChange={e => setReviewForm(f => ({ ...f, new_blue_score: e.target.value }))}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Nouveau vainqueur</label>
                            <div className="relative">
                              <select
                                value={reviewForm.new_winner}
                                onChange={e => setReviewForm(f => ({ ...f, new_winner: e.target.value as 'red' | 'blue' | 'draw' | '' }))}
                                className="appearance-none w-full pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                              >
                                <option value="">Inchangé</option>
                                <option value="red">Rouge</option>
                                <option value="blue">Bleu</option>
                                <option value="draw">Nul</option>
                              </select>
                              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Type de décision</label>
                            <div className="relative">
                              <select
                                value={reviewForm.new_decision_type}
                                onChange={e => setReviewForm(f => ({ ...f, new_decision_type: e.target.value }))}
                                className="appearance-none w-full pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                              >
                                <option value="">Inchangé</option>
                                <option value="points">Points</option>
                                <option value="superiority">Supériorité technique</option>
                                <option value="disqualification">Disqualification</option>
                                <option value="withdrawal">Abandon</option>
                                <option value="referee_stop">Arrêt arbitre</option>
                              </select>
                              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                /* Already decided — show resolution or escalation info */
                <div className="space-y-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Décision rendue</h4>
                    <div className={`flex items-center gap-2 mb-3 px-3 py-2 rounded-lg ${statusConfig[selectedDispute.status].bg}`}>
                      {React.createElement(statusConfig[selectedDispute.status].icon, { className: `w-4 h-4 ${statusConfig[selectedDispute.status].color}` })}
                      <span className={`text-sm font-semibold ${statusConfig[selectedDispute.status].color}`}>
                        {statusConfig[selectedDispute.status].label}
                      </span>
                      {selectedDispute.resolved_at && (
                        <span className="text-xs text-slate-400 ml-auto">{fmt(selectedDispute.resolved_at)}</span>
                      )}
                      {selectedDispute.escalated_at && (
                        <span className="text-xs text-slate-400 ml-auto">{fmt(selectedDispute.escalated_at)}</span>
                      )}
                    </div>
                    {selectedDispute.resolution_notes && (
                      <p className="text-sm text-slate-700">{selectedDispute.resolution_notes}</p>
                    )}
                  </div>

                  {/* Escalation details */}
                  {selectedDispute.status === 'escalated' && (
                    <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-semibold text-orange-700 uppercase tracking-wider flex items-center gap-1.5">
                        <ArrowUpCircle className="w-3.5 h-3.5" />
                        Détails de l'escalade
                      </h4>
                      {selectedDispute.escalation_target && (
                        <div className="flex items-center gap-2">
                          <Users className="w-4 h-4 text-orange-500" />
                          <div>
                            <p className="text-xs text-orange-500 font-medium">Autorité destinataire</p>
                            <p className="text-sm font-semibold text-orange-800">{escalationTargetLabels[selectedDispute.escalation_target]}</p>
                          </div>
                        </div>
                      )}
                      {selectedDispute.escalation_reason && (
                        <div>
                          <p className="text-xs text-orange-500 font-medium mb-1">Raison de l'escalade</p>
                          <p className="text-sm text-orange-800 bg-white border border-orange-200 rounded-lg px-3 py-2">{selectedDispute.escalation_reason}</p>
                        </div>
                      )}
                      {selectedDispute.escalation_notes && (
                        <div>
                          <p className="text-xs text-orange-500 font-medium mb-1">Notes complémentaires</p>
                          <p className="text-sm text-orange-700 bg-white border border-orange-200 rounded-lg px-3 py-2">{selectedDispute.escalation_notes}</p>
                        </div>
                      )}
                      <p className="text-xs text-orange-500 italic">
                        En attente de décision finale — l'athlète et le coach seront notifiés après la décision de l'autorité supérieure.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Panel footer */}
            {!isDecided(selectedDispute) && (
              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
                <button
                  onClick={closeReview}
                  className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={submitDecision}
                  disabled={
                    saving ||
                    !reviewForm.decision ||
                    (reviewForm.decision !== 'escalate' && !reviewForm.rationale.trim()) ||
                    (reviewForm.decision === 'escalate' && (!reviewForm.escalation_target || !reviewForm.escalation_reason.trim()))
                  }
                  className={`flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed ${
                    reviewForm.decision === 'approve' ?'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : reviewForm.decision === 'reject' ?'bg-red-600 hover:bg-red-700 text-white'
                      : reviewForm.decision === 'escalate' ?'bg-orange-500 hover:bg-orange-600 text-white' :'bg-slate-300 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : reviewForm.decision === 'escalate' ? <ArrowUpCircle className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  {reviewForm.decision === 'approve' ? "Confirmer l'approbation"
                    : reviewForm.decision === 'reject' ?'Confirmer le rejet'
                    : reviewForm.decision === 'escalate'
                    ? "Escalader le litige"
                    : 'Soumettre la décision'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
