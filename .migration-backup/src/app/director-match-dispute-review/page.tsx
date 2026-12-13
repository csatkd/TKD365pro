'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Gavel, Search, RefreshCw, CheckCircle2, Clock, XCircle, FileText, X, ChevronDown, Shield, AlertCircle, Calendar, Upload, Paperclip, Trash2, RotateCcw, ChevronRight, AlertTriangle, Info, Check, Microscope, TrendingDown, Users, Swords, ExternalLink } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type DisputeStatus = 'open' | 'pending' | 'under_review' | 'resolved' | 'rejected' | 'withdrawn' | 'escalated';
type ProtestType = 'score' | 'eligibility' | 'conduct' | 'procedure' | 'other';
type DirectorDecision = 'uphold' | 'reverse' | 'investigate';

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
  evidence_files?: EvidenceFile[];
  discrepancy_flag?: string | null;
  score_ref_id?: string | null;
  escalation_reason?: string | null;
  escalation_target?: string | null;
  escalated_at?: string | null;
  director_decision?: string | null;
  director_rationale?: string | null;
  director_decided_at?: string | null;
  director_investigation_notes?: string | null;
  bracket_rollback_triggered?: boolean;
  bracket_rollback_at?: string | null;
}

interface EvidenceFile {
  path: string;
  name: string;
  size: number;
  type: string;
  uploaded_at: string;
}

interface BracketMatch {
  id: string;
  competition_id: string | null;
  category_name: string | null;
  red_athlete: string | null;
  blue_athlete: string | null;
  winner: string | null;
  status: string | null;
  round_number: number | null;
  match_position: number | null;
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

interface RollbackLog {
  id: string;
  dispute_id: string | null;
  original_winner: string | null;
  new_winner: string | null;
  category_name: string | null;
  rollback_reason: string;
  rolled_back_at: string;
}

interface DecisionForm {
  decision: DirectorDecision | '';
  rationale: string;
  investigation_notes: string;
  new_winner: 'red' | 'blue' | '';
  new_red_score: string;
  new_blue_score: string;
  trigger_rollback: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const statusConfig: Record<DisputeStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  open:         { label: 'Ouvert',       color: 'text-sky-700',    bg: 'bg-sky-50 border border-sky-200',       icon: FileText },
  pending:      { label: 'En attente',   color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200',   icon: Clock },
  under_review: { label: 'En examen',    color: 'text-violet-700', bg: 'bg-violet-50 border border-violet-200', icon: Shield },
  resolved:     { label: 'Résolu',       color: 'text-emerald-700',bg: 'bg-emerald-50 border border-emerald-200',icon: CheckCircle2 },
  rejected:     { label: 'Rejeté',       color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',       icon: XCircle },
  withdrawn:    { label: 'Retiré',       color: 'text-slate-600',  bg: 'bg-slate-50 border border-slate-200',   icon: AlertCircle },
  escalated:    { label: 'Escaladé',     color: 'text-orange-700', bg: 'bg-orange-50 border border-orange-200', icon: AlertTriangle },
};

const protestTypeLabels: Record<ProtestType, string> = {
  score:       'Erreur de score',
  eligibility: 'Éligibilité',
  conduct:     'Comportement',
  procedure:   'Procédure',
  other:       'Autre',
};

const decisionConfig: Record<DirectorDecision, { label: string; color: string; bg: string; border: string; icon: React.ElementType; desc: string }> = {
  uphold:      { label: 'Maintenir',   color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-300', icon: Check,       desc: 'Le résultat original est confirmé. Le litige est rejeté.' },
  reverse:     { label: 'Annuler',     color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-300',     icon: RotateCcw,   desc: 'Le résultat est inversé. Le bracket sera mis à jour automatiquement.' },
  investigate: { label: 'Enquêter',   color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-300',   icon: Microscope,  desc: 'Une enquête approfondie est requise avant toute décision finale.' },
};

const emptyForm = (): DecisionForm => ({
  decision: '',
  rationale: '',
  investigation_notes: '',
  new_winner: '',
  new_red_score: '',
  new_blue_score: '',
  trigger_rollback: true,
});

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function DirectorMatchDisputeReviewPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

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
  const [linkedBracketMatch, setLinkedBracketMatch] = useState<BracketMatch | null>(null);
  const [rollbackLogs, setRollbackLogs] = useState<RollbackLog[]>([]);
  const [form, setForm] = useState<DecisionForm>(emptyForm());
  const [showPanel, setShowPanel] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'evidence' | 'decision' | 'rollback'>('details');

  // Evidence upload state
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadedEvidence, setUploadedEvidence] = useState<EvidenceFile[]>([]);

  // KPIs
  const kpiTotal = disputes.length;
  const kpiPending = disputes.filter(d => d.status === 'open' || d.status === 'pending').length;
  const kpiUnderReview = disputes.filter(d => d.status === 'under_review' || d.status === 'escalated').length;
  const kpiResolved = disputes.filter(d => d.status === 'resolved').length;
  const kpiRollbacks = disputes.filter(d => d.bracket_rollback_triggered).length;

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
    else {
      const parsed = (data || []).map((d: Record<string, unknown>) => ({
        ...d,
        evidence_files: Array.isArray(d.evidence_files) ? d.evidence_files : [],
      })) as Dispute[];
      setDisputes(parsed);
    }
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchDisputes(); }, [fetchDisputes]);

  // ── Fetch rollback logs ─────────────────────────────────────────────────────
  const fetchRollbackLogs = useCallback(async () => {
    const { data } = await supabase
      .from('bracket_rollback_log')
      .select('id, dispute_id, original_winner, new_winner, category_name, rollback_reason, rolled_back_at')
      .order('rolled_back_at', { ascending: false })
      .limit(20);
    if (data) setRollbackLogs(data as RollbackLog[]);
  }, []);

  useEffect(() => { fetchRollbackLogs(); }, [fetchRollbackLogs]);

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

  // ── Fetch linked bracket match ──────────────────────────────────────────────
  useEffect(() => {
    if (!selectedDispute?.competition_id || !selectedDispute?.category_name) {
      setLinkedBracketMatch(null);
      return;
    }
    const fetchBracket = async () => {
      const { data } = await supabase
        .from('bracket_matches')
        .select('id, competition_id, category_name, red_athlete, blue_athlete, winner, status, round_number, match_position')
        .eq('competition_id', selectedDispute.competition_id!)
        .eq('category_name', selectedDispute.category_name!)
        .not('winner', 'is', null)
        .order('round_number', { ascending: false })
        .limit(1)
        .single();
      setLinkedBracketMatch(data as BracketMatch | null);
    };
    fetchBracket();
  }, [selectedDispute]);

  // ── Open review panel ───────────────────────────────────────────────────────
  const openPanel = (dispute: Dispute) => {
    setSelectedDispute(dispute);
    setForm(emptyForm());
    setUploadedEvidence(dispute.evidence_files || []);
    setPendingFiles([]);
    setActiveTab('details');
    setShowPanel(true);
  };

  const closePanel = () => {
    setShowPanel(false);
    setSelectedDispute(null);
    setLinkedScore(null);
    setLinkedBracketMatch(null);
    setForm(emptyForm());
    setUploadedEvidence([]);
    setPendingFiles([]);
  };

  // ── Handle file selection ───────────────────────────────────────────────────
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const valid = files.filter(f => f.size <= 20 * 1024 * 1024); // 20MB limit
    if (valid.length < files.length) addToast({ type: 'error', message: 'Certains fichiers dépassent 20 Mo et ont été ignorés.' });
    setPendingFiles(prev => [...prev, ...valid]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removePendingFile = (idx: number) => {
    setPendingFiles(prev => prev.filter((_, i) => i !== idx));
  };

  // ── Upload evidence files ───────────────────────────────────────────────────
  const uploadEvidence = async (): Promise<EvidenceFile[]> => {
    if (!pendingFiles.length || !selectedDispute) return uploadedEvidence;
    setUploadingFiles(true);
    const newFiles: EvidenceFile[] = [...uploadedEvidence];
    try {
      for (const file of pendingFiles) {
        const ext = file.name.split('.').pop();
        const path = `dispute-evidence/${selectedDispute.id}/${Date.now()}_${file.name}`;
        const { error } = await supabase.storage
          .from('federation-documents')
          .upload(path, file, { upsert: false });
        if (error) {
          addToast({ type: 'error', message: `Erreur upload ${file.name}: ${error.message}` });
        } else {
          newFiles.push({
            path,
            name: file.name,
            size: file.size,
            type: file.type,
            uploaded_at: new Date().toISOString(),
          });
        }
      }
      // Persist evidence_files to DB
      await supabase
        .from('competition_protests')
        .update({ evidence_files: newFiles, updated_at: new Date().toISOString() })
        .eq('id', selectedDispute.id);
      setUploadedEvidence(newFiles);
      setPendingFiles([]);
      addToast({ type: 'success', message: `${pendingFiles.length} fichier(s) téléversé(s) avec succès.` });
    } finally {
      setUploadingFiles(false);
    }
    return newFiles;
  };

  // ── Remove uploaded evidence ────────────────────────────────────────────────
  const removeEvidence = async (idx: number) => {
    if (!selectedDispute) return;
    const file = uploadedEvidence[idx];
    await supabase.storage.from('federation-documents').remove([file.path]);
    const updated = uploadedEvidence.filter((_, i) => i !== idx);
    await supabase
      .from('competition_protests')
      .update({ evidence_files: updated, updated_at: new Date().toISOString() })
      .eq('id', selectedDispute.id);
    setUploadedEvidence(updated);
    addToast({ type: 'success', message: 'Fichier supprimé.' });
  };

  // ── Get signed URL for evidence ─────────────────────────────────────────────
  const getSignedUrl = async (path: string) => {
    const { data } = await supabase.storage
      .from('federation-documents')
      .createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank');
    else addToast({ type: 'error', message: 'Impossible de générer le lien de téléchargement.' });
  };

  // ── Submit decision ─────────────────────────────────────────────────────────
  const submitDecision = async () => {
    if (!selectedDispute || !form.decision || !form.rationale.trim()) {
      addToast({ type: 'error', message: 'Veuillez choisir une décision et rédiger une justification.' });
      return;
    }
    if (form.decision === 'reverse' && !form.new_winner) {
      addToast({ type: 'error', message: 'Veuillez indiquer le nouveau vainqueur pour annuler le résultat.' });
      return;
    }
    setSaving(true);
    try {
      // Upload any pending evidence first
      const finalEvidence = await uploadEvidence();

      // Determine new status
      const newStatus: DisputeStatus =
        form.decision === 'uphold' ? 'resolved' :
        form.decision === 'reverse'? 'resolved' : 'under_review'; // investigate keeps it under_review

      // Update protest
      const updatePayload: Record<string, unknown> = {
        director_decision: form.decision,
        director_rationale: form.rationale,
        director_decided_by: user?.id,
        director_decided_at: new Date().toISOString(),
        status: newStatus,
        resolution_notes: form.rationale,
        resolved_by: form.decision !== 'investigate' ? user?.id : null,
        resolved_at: form.decision !== 'investigate' ? new Date().toISOString() : null,
        evidence_files: finalEvidence,
        updated_at: new Date().toISOString(),
      };

      if (form.decision === 'investigate' && form.investigation_notes.trim()) {
        updatePayload.director_investigation_notes = form.investigation_notes;
      }

      const { error: protestErr } = await supabase
        .from('competition_protests')
        .update(updatePayload)
        .eq('id', selectedDispute.id);
      if (protestErr) throw protestErr;

      // ── Bracket rollback if decision is "reverse" ──────────────────────────
      if (form.decision === 'reverse' && form.trigger_rollback) {
        // Update match_score_summary if linked
        if (linkedScore) {
          const scoreUpdate: Record<string, unknown> = {
            winner: form.new_winner,
            last_updated: new Date().toISOString(),
          };
          if (form.new_red_score !== '') scoreUpdate.red_total_score = parseInt(form.new_red_score);
          if (form.new_blue_score !== '') scoreUpdate.blue_total_score = parseInt(form.new_blue_score);
          await supabase.from('match_score_summary').update(scoreUpdate).eq('id', linkedScore.id);
        }

        // Update bracket_matches if linked
        if (linkedBracketMatch) {
          const newWinnerName = form.new_winner === 'red'
            ? linkedBracketMatch.red_athlete
            : linkedBracketMatch.blue_athlete;
          await supabase
            .from('bracket_matches')
            .update({ winner: newWinnerName, status: 'rollback', updated_at: new Date().toISOString() } as Record<string, unknown>)
            .eq('id', linkedBracketMatch.id);
        }

        // Mark rollback on protest
        await supabase
          .from('competition_protests')
          .update({
            bracket_rollback_triggered: true,
            bracket_rollback_at: new Date().toISOString(),
            bracket_rollback_by: user?.id,
          })
          .eq('id', selectedDispute.id);

        // Insert rollback log
        const newWinnerName = form.new_winner === 'red'
          ? (linkedBracketMatch?.red_athlete || linkedScore?.red_athlete || form.new_winner)
          : (linkedBracketMatch?.blue_athlete || linkedScore?.blue_athlete || form.new_winner);

        await supabase.from('bracket_rollback_log').insert({
          competition_id: selectedDispute.competition_id,
          dispute_id: selectedDispute.id,
          bracket_match_id: linkedBracketMatch?.id || null,
          original_winner: linkedBracketMatch?.winner || linkedScore?.winner || null,
          new_winner: newWinnerName,
          original_red_score: linkedScore?.red_total_score || null,
          original_blue_score: linkedScore?.blue_total_score || null,
          new_red_score: form.new_red_score ? parseInt(form.new_red_score) : null,
          new_blue_score: form.new_blue_score ? parseInt(form.new_blue_score) : null,
          category_name: selectedDispute.category_name,
          rollback_reason: form.rationale,
          rolled_back_by: user?.id,
          rolled_back_at: new Date().toISOString(),
        });

        addToast({ type: 'success', message: 'Résultat annulé — Bracket mis à jour automatiquement.' });
      }

      // Notification to coaches
      await supabase.from('notifications').insert({
        type: 'director_dispute_decision',
        title: form.decision === 'uphold' ?'Litige — Résultat maintenu par le directeur'
          : form.decision === 'reverse' ?'Litige — Résultat annulé par le directeur' :'Litige — Enquête ouverte par le directeur',
        message: `Décision du directeur fédéral sur le litige de ${selectedDispute.athlete_name || 'l\'athlète'} (${selectedDispute.category_name || 'catégorie N/A'}) : ${decisionConfig[form.decision as DirectorDecision].label}.`,
        role_target: 'coach',
        metadata: {
          dispute_id: selectedDispute.id,
          decision: form.decision,
          athlete_name: selectedDispute.athlete_name,
          category_name: selectedDispute.category_name,
          rationale: form.rationale,
        },
        is_read: false,
        created_at: new Date().toISOString(),
      });

      addToast({ type: 'success', message: `Décision "${decisionConfig[form.decision as DirectorDecision].label}" enregistrée avec succès.` });
      fetchDisputes();
      fetchRollbackLogs();
      closePanel();
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la décision.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Filters ─────────────────────────────────────────────────────────────────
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
  const fmtSize = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} Ko` : `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;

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
            <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center shadow-sm">
              <Gavel className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Litiges Résultats — Directeur Fédéral</h1>
              <p className="text-sm text-slate-500 mt-0.5">Examiner les litiges soumis par les coaches, téléverser des preuves, rendre une décision et déclencher le rollback du bracket si nécessaire.</p>
            </div>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-8">
          {[
            { label: 'Total litiges', value: kpiTotal, icon: FileText, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200' },
            { label: 'En attente', value: kpiPending, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
            { label: 'En examen', value: kpiUnderReview, icon: Shield, color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200' },
            { label: 'Résolus', value: kpiResolved, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
            { label: 'Rollbacks', value: kpiRollbacks, icon: RotateCcw, color: 'text-rose-600', bg: 'bg-rose-50', border: 'border-rose-200' },
          ].map(({ label, value, icon, color, bg, border }) => {
            const KpiIcon = icon;
            return (
              <div key={label} className={`rounded-xl border ${border} ${bg} p-4 flex items-center gap-3`}>
                <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center shadow-sm">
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

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* ── Left: Disputes List ── */}
          <div className="lg:col-span-2 space-y-4">

            {/* Filters */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative">
                  <select
                    value={selectedComp}
                    onChange={e => setSelectedComp(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500 min-w-[180px]"
                  >
                    <option value="">Toutes les compétitions</option>
                    {competitions.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher athlète, club, catégorie…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  >
                    <option value="all">Tous statuts</option>
                    <option value="open">Ouvert</option>
                    <option value="pending">En attente</option>
                    <option value="under_review">En examen</option>
                    <option value="escalated">Escaladé</option>
                    <option value="resolved">Résolu</option>
                    <option value="rejected">Rejeté</option>
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
                <button
                  onClick={fetchDisputes}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Disputes */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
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
                  <Gavel className="w-10 h-10 mb-3 opacity-30" />
                  <p className="text-sm font-medium">Aucun litige trouvé</p>
                  <p className="text-xs mt-1">Modifiez les filtres ou sélectionnez une autre compétition</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filtered.map(dispute => {
                    const sc = statusConfig[dispute.status];
                    const StatusIcon = sc.icon;
                    const isSelected = selectedDispute?.id === dispute.id;
                    const hasEvidence = (dispute.evidence_files?.length || 0) > 0;
                    const hasRollback = dispute.bracket_rollback_triggered;
                    return (
                      <div
                        key={dispute.id}
                        onClick={() => openPanel(dispute)}
                        className={`px-6 py-4 cursor-pointer transition-colors ${isSelected ? 'bg-rose-50' : 'hover:bg-slate-50'}`}
                      >
                        <div className="flex items-start gap-3">
                          <div className={`mt-0.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${sc.bg} ${sc.color} whitespace-nowrap shrink-0`}>
                            <StatusIcon className="w-3 h-3" />
                            {sc.label}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="text-sm font-semibold text-slate-800">
                                {dispute.athlete_name || 'Athlète non précisé'}
                              </span>
                              {dispute.club_name && (
                                <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{dispute.club_name}</span>
                              )}
                              {hasEvidence && (
                                <span className="flex items-center gap-1 text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                                  <Paperclip className="w-3 h-3" />
                                  {dispute.evidence_files!.length} preuve{dispute.evidence_files!.length > 1 ? 's' : ''}
                                </span>
                              )}
                              {hasRollback && (
                                <span className="flex items-center gap-1 text-xs text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">
                                  <RotateCcw className="w-3 h-3" />
                                  Rollback
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-slate-500">
                              <span className="flex items-center gap-1">
                                <Swords className="w-3 h-3" />
                                {protestTypeLabels[dispute.protest_type]}
                              </span>
                              {dispute.category_name && (
                                <span className="flex items-center gap-1">
                                  <Users className="w-3 h-3" />
                                  {dispute.category_name}
                                </span>
                              )}
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                {fmt(dispute.created_at)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2">{dispute.description}</p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ── Right: Rollback Log ── */}
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-rose-500" />
                <h3 className="text-sm font-semibold text-slate-700">Historique Rollbacks</h3>
              </div>
              {rollbackLogs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                  <TrendingDown className="w-8 h-8 mb-2 opacity-30" />
                  <p className="text-xs">Aucun rollback effectué</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {rollbackLogs.map(log => (
                    <div key={log.id} className="px-5 py-3">
                      <div className="flex items-start gap-2">
                        <div className="w-6 h-6 rounded-full bg-rose-100 flex items-center justify-center shrink-0 mt-0.5">
                          <RotateCcw className="w-3 h-3 text-rose-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate">{log.category_name || 'Catégorie N/A'}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            <span className="line-through text-red-500">{log.original_winner || '—'}</span>
                            {' → '}
                            <span className="text-emerald-600 font-medium">{log.new_winner || '—'}</span>
                          </p>
                          <p className="text-xs text-slate-400 mt-0.5">{fmt(log.rolled_back_at)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Info card */}
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <div className="flex items-start gap-2">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-amber-800 mb-1">Processus de décision</p>
                  <ul className="text-xs text-amber-700 space-y-1">
                    <li>• <strong>Maintenir</strong> : résultat confirmé, litige rejeté</li>
                    <li>• <strong>Annuler</strong> : résultat inversé + rollback bracket automatique</li>
                    <li>• <strong>Enquêter</strong> : litige mis en attente d&apos;investigation</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Review Panel (Slide-over) ── */}
      {showPanel && selectedDispute && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/40" onClick={closePanel} />
          <div className="w-full max-w-2xl bg-white shadow-2xl flex flex-col overflow-hidden">

            {/* Panel Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center">
                  <Gavel className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Revue du litige</h2>
                  <p className="text-xs text-slate-500">{selectedDispute.athlete_name || 'Athlète'} — {selectedDispute.category_name || 'Catégorie N/A'}</p>
                </div>
              </div>
              <button onClick={closePanel} className="p-2 rounded-lg hover:bg-slate-200 transition-colors">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-200 bg-white">
              {(['details', 'evidence', 'decision', 'rollback'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex-1 py-3 text-xs font-semibold transition-colors ${
                    activeTab === tab
                      ? 'text-rose-600 border-b-2 border-rose-600 bg-rose-50' :'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {tab === 'details' ? 'Détails' :
                   tab === 'evidence' ? `Preuves${uploadedEvidence.length > 0 ? ` (${uploadedEvidence.length})` : ''}` :
                   tab === 'decision'? 'Décision' : 'Rollback'}
                </button>
              ))}
            </div>

            {/* Panel Body */}
            <div className="flex-1 overflow-y-auto p-6">

              {/* ── Tab: Details ── */}
              {activeTab === 'details' && (
                <div className="space-y-5">
                  {/* Status */}
                  <div className="flex items-center gap-3">
                    {(() => {
                      const sc = statusConfig[selectedDispute.status];
                      const StatusIcon = sc.icon;
                      return (
                        <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${sc.bg} ${sc.color}`}>
                          <StatusIcon className="w-3.5 h-3.5" />
                          {sc.label}
                        </span>
                      );
                    })()}
                    <span className="text-xs text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                      {protestTypeLabels[selectedDispute.protest_type]}
                    </span>
                    {selectedDispute.bracket_rollback_triggered && (
                      <span className="flex items-center gap-1 text-xs text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full">
                        <RotateCcw className="w-3 h-3" />
                        Rollback effectué
                      </span>
                    )}
                  </div>

                  {/* Info grid */}
                  <div className="grid grid-cols-2 gap-4">
                    {[
                      { label: 'Athlète', value: selectedDispute.athlete_name || '—' },
                      { label: 'Club', value: selectedDispute.club_name || '—' },
                      { label: 'Catégorie', value: selectedDispute.category_name || '—' },
                      { label: 'Soumis le', value: fmt(selectedDispute.created_at) },
                    ].map(({ label, value }) => (
                      <div key={label} className="bg-slate-50 rounded-lg p-3">
                        <p className="text-xs text-slate-500 mb-0.5">{label}</p>
                        <p className="text-sm font-semibold text-slate-800">{value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Description */}
                  <div>
                    <p className="text-xs font-semibold text-slate-600 mb-2">Description du litige</p>
                    <div className="bg-slate-50 rounded-lg p-4 text-sm text-slate-700 leading-relaxed">
                      {selectedDispute.description || 'Aucune description fournie.'}
                    </div>
                  </div>

                  {/* Evidence notes */}
                  {selectedDispute.evidence_notes && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600 mb-2">Notes de preuves (coach)</p>
                      <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-sm text-blue-800">
                        {selectedDispute.evidence_notes}
                      </div>
                    </div>
                  )}

                  {/* Linked score */}
                  {linkedScore && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600 mb-2">Score de référence</p>
                      <div className="bg-white border border-slate-200 rounded-lg p-4">
                        <div className="grid grid-cols-3 gap-3 text-center">
                          <div>
                            <p className="text-xs text-slate-500 mb-1">Rouge</p>
                            <p className="text-xl font-bold text-red-600">{linkedScore.red_total_score}</p>
                            <p className="text-xs text-slate-400">{linkedScore.red_athlete || '—'}</p>
                          </div>
                          <div className="flex flex-col items-center justify-center">
                            <p className="text-xs text-slate-400 mb-1">Vainqueur</p>
                            <span className={`text-xs font-bold px-2 py-1 rounded-full ${linkedScore.winner === 'red' ? 'bg-red-100 text-red-700' : linkedScore.winner === 'blue' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                              {linkedScore.winner === 'red' ? 'Rouge' : linkedScore.winner === 'blue' ? 'Bleu' : linkedScore.winner || '—'}
                            </span>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 mb-1">Bleu</p>
                            <p className="text-xl font-bold text-blue-600">{linkedScore.blue_total_score}</p>
                            <p className="text-xs text-slate-400">{linkedScore.blue_athlete || '—'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Previous director decision */}
                  {selectedDispute.director_decision && (
                    <div className={`rounded-lg p-4 border ${decisionConfig[selectedDispute.director_decision as DirectorDecision]?.border || 'border-slate-200'} ${decisionConfig[selectedDispute.director_decision as DirectorDecision]?.bg || 'bg-slate-50'}`}>
                      <p className="text-xs font-semibold text-slate-600 mb-1">Décision du directeur</p>
                      <p className={`text-sm font-bold ${decisionConfig[selectedDispute.director_decision as DirectorDecision]?.color || 'text-slate-700'}`}>
                        {decisionConfig[selectedDispute.director_decision as DirectorDecision]?.label || selectedDispute.director_decision}
                      </p>
                      {selectedDispute.director_rationale && (
                        <p className="text-xs text-slate-600 mt-1">{selectedDispute.director_rationale}</p>
                      )}
                      {selectedDispute.director_decided_at && (
                        <p className="text-xs text-slate-400 mt-1">{fmt(selectedDispute.director_decided_at)}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ── Tab: Evidence ── */}
              {activeTab === 'evidence' && (
                <div className="space-y-5">
                  <div>
                    <p className="text-sm font-semibold text-slate-700 mb-1">Téléverser des preuves</p>
                    <p className="text-xs text-slate-500 mb-4">Vidéos, captures d&apos;écran, documents officiels. Max 20 Mo par fichier.</p>

                    {/* Upload zone */}
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center cursor-pointer hover:border-rose-400 hover:bg-rose-50 transition-colors"
                    >
                      <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-600">Cliquer pour sélectionner des fichiers</p>
                      <p className="text-xs text-slate-400 mt-1">PDF, images, vidéos — max 20 Mo</p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/*,application/pdf,.doc,.docx"
                      className="hidden"
                      onChange={handleFileSelect}
                    />
                  </div>

                  {/* Pending files */}
                  {pendingFiles.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600 mb-2">Fichiers en attente ({pendingFiles.length})</p>
                      <div className="space-y-2">
                        {pendingFiles.map((file, idx) => (
                          <div key={idx} className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                            <Paperclip className="w-4 h-4 text-amber-500 shrink-0" />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium text-slate-700 truncate">{file.name}</p>
                              <p className="text-xs text-slate-400">{fmtSize(file.size)}</p>
                            </div>
                            <button onClick={() => removePendingFile(idx)} className="p-1 hover:bg-amber-100 rounded">
                              <Trash2 className="w-3.5 h-3.5 text-amber-600" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <button
                        onClick={uploadEvidence}
                        disabled={uploadingFiles}
                        className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-600 text-white text-sm font-semibold rounded-lg hover:bg-rose-700 disabled:opacity-50 transition-colors"
                      >
                        {uploadingFiles ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {uploadingFiles ? 'Téléversement…' : `Téléverser ${pendingFiles.length} fichier(s)`}
                      </button>
                    </div>
                  )}

                  {/* Uploaded evidence */}
                  {uploadedEvidence.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600 mb-2">Preuves téléversées ({uploadedEvidence.length})</p>
                      <div className="space-y-2">
                        {uploadedEvidence.map((file, idx) => (
                          <div key={idx} className="flex items-center gap-3 bg-white border border-slate-200 rounded-lg px-3 py-2">
                            <Paperclip className="w-4 h-4 text-slate-400 shrink-0" />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium text-slate-700 truncate">{file.name}</p>
                              <p className="text-xs text-slate-400">{fmtSize(file.size)} · {fmt(file.uploaded_at)}</p>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => getSignedUrl(file.path)}
                                className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
                                title="Ouvrir"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                              </button>
                              <button
                                onClick={() => removeEvidence(idx)}
                                className="p-1.5 hover:bg-red-50 rounded-lg transition-colors"
                                title="Supprimer"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {uploadedEvidence.length === 0 && pendingFiles.length === 0 && (
                    <div className="text-center py-8 text-slate-400">
                      <Paperclip className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">Aucune preuve téléversée</p>
                    </div>
                  )}
                </div>
              )}

              {/* ── Tab: Decision ── */}
              {activeTab === 'decision' && (
                <div className="space-y-5">
                  <div>
                    <p className="text-sm font-semibold text-slate-700 mb-3">Choisir une décision</p>
                    <div className="space-y-3">
                      {(Object.entries(decisionConfig) as [DirectorDecision, typeof decisionConfig[DirectorDecision]][]).map(([key, cfg]) => {
                        const DecIcon = cfg.icon;
                        const isSelected = form.decision === key;
                        return (
                          <button
                            key={key}
                            onClick={() => setForm(f => ({ ...f, decision: key }))}
                            className={`w-full flex items-start gap-3 p-4 rounded-xl border-2 text-left transition-all ${
                              isSelected ? `${cfg.border} ${cfg.bg}` : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSelected ? cfg.bg : 'bg-slate-100'}`}>
                              <DecIcon className={`w-4 h-4 ${isSelected ? cfg.color : 'text-slate-500'}`} />
                            </div>
                            <div>
                              <p className={`text-sm font-bold ${isSelected ? cfg.color : 'text-slate-700'}`}>{cfg.label}</p>
                              <p className="text-xs text-slate-500 mt-0.5">{cfg.desc}</p>
                            </div>
                            {isSelected && <Check className={`w-4 h-4 ${cfg.color} ml-auto shrink-0 mt-1`} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Rationale */}
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                      Justification officielle <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      value={form.rationale}
                      onChange={e => setForm(f => ({ ...f, rationale: e.target.value }))}
                      rows={4}
                      placeholder="Rédigez la justification officielle de votre décision…"
                      className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                    />
                  </div>

                  {/* Investigation notes */}
                  {form.decision === 'investigate' && (
                    <div>
                      <label className="text-xs font-semibold text-slate-600 block mb-1.5">Notes d&apos;enquête</label>
                      <textarea
                        value={form.investigation_notes}
                        onChange={e => setForm(f => ({ ...f, investigation_notes: e.target.value }))}
                        rows={3}
                        placeholder="Détails de l'enquête à mener, éléments à vérifier…"
                        className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                      />
                    </div>
                  )}

                  {/* Reverse: new winner + scores */}
                  {form.decision === 'reverse' && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-4">
                      <div className="flex items-center gap-2 mb-1">
                        <AlertTriangle className="w-4 h-4 text-red-600" />
                        <p className="text-sm font-semibold text-red-700">Paramètres du rollback</p>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                          Nouveau vainqueur <span className="text-red-500">*</span>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          {(['red', 'blue'] as const).map(side => {
                            const athleteName = side === 'red'
                              ? (linkedScore?.red_athlete || linkedBracketMatch?.red_athlete || 'Athlète Rouge')
                              : (linkedScore?.blue_athlete || linkedBracketMatch?.blue_athlete || 'Athlète Bleu');
                            return (
                              <button
                                key={side}
                                onClick={() => setForm(f => ({ ...f, new_winner: side }))}
                                className={`p-3 rounded-lg border-2 text-center transition-all ${
                                  form.new_winner === side
                                    ? side === 'red' ? 'border-red-400 bg-red-100' : 'border-blue-400 bg-blue-100' :'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                <p className={`text-xs font-bold ${side === 'red' ? 'text-red-600' : 'text-blue-600'}`}>
                                  {side === 'red' ? 'Rouge' : 'Bleu'}
                                </p>
                                <p className="text-xs text-slate-500 truncate mt-0.5">{athleteName}</p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-600 block mb-1">Nouveau score Rouge</label>
                          <input
                            type="number"
                            min="0"
                            value={form.new_red_score}
                            onChange={e => setForm(f => ({ ...f, new_red_score: e.target.value }))}
                            placeholder={linkedScore ? String(linkedScore.red_total_score) : '0'}
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-600 block mb-1">Nouveau score Bleu</label>
                          <input
                            type="number"
                            min="0"
                            value={form.new_blue_score}
                            onChange={e => setForm(f => ({ ...f, new_blue_score: e.target.value }))}
                            placeholder={linkedScore ? String(linkedScore.blue_total_score) : '0'}
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          id="trigger_rollback"
                          checked={form.trigger_rollback}
                          onChange={e => setForm(f => ({ ...f, trigger_rollback: e.target.checked }))}
                          className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                        />
                        <label htmlFor="trigger_rollback" className="text-xs font-medium text-slate-700">
                          Déclencher le rollback automatique du bracket
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Tab: Rollback ── */}
              {activeTab === 'rollback' && (
                <div className="space-y-4">
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
                    <div className="flex items-start gap-2">
                      <RotateCcw className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-rose-800 mb-1">Rollback automatique du bracket</p>
                        <p className="text-xs text-rose-700">
                          Lorsqu&apos;une décision &quot;Annuler&quot; est rendue, le système met automatiquement à jour le bracket :
                          le score du match est corrigé, le vainqueur est modifié, et un log d&apos;audit est créé.
                          Les coaches et athlètes concernés sont notifiés automatiquement.
                        </p>
                      </div>
                    </div>
                  </div>

                  {selectedDispute.bracket_rollback_triggered ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <p className="text-sm font-semibold text-emerald-800">Rollback effectué</p>
                      </div>
                      <p className="text-xs text-emerald-700">
                        Le bracket a été mis à jour le {selectedDispute.bracket_rollback_at ? fmt(selectedDispute.bracket_rollback_at) : '—'}.
                      </p>
                    </div>
                  ) : (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <p className="text-xs text-slate-500 text-center">Aucun rollback effectué pour ce litige.</p>
                    </div>
                  )}

                  {linkedBracketMatch && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600 mb-2">Match de bracket lié</p>
                      <div className="bg-white border border-slate-200 rounded-lg p-4">
                        <div className="grid grid-cols-3 gap-3 text-center">
                          <div>
                            <p className="text-xs text-slate-500 mb-1">Rouge</p>
                            <p className="text-sm font-semibold text-red-600">{linkedBracketMatch.red_athlete || '—'}</p>
                          </div>
                          <div className="flex flex-col items-center justify-center">
                            <p className="text-xs text-slate-400 mb-1">Vainqueur actuel</p>
                            <span className="text-xs font-bold px-2 py-1 rounded-full bg-slate-100 text-slate-700">
                              {linkedBracketMatch.winner || '—'}
                            </span>
                            <p className="text-xs text-slate-400 mt-1">Round {linkedBracketMatch.round_number || '—'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 mb-1">Bleu</p>
                            <p className="text-sm font-semibold text-blue-600">{linkedBracketMatch.blue_athlete || '—'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Panel Footer */}
            <div className="border-t border-slate-200 px-6 py-4 bg-slate-50 flex items-center justify-between gap-3">
              <button
                onClick={closePanel}
                className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
              >
                Fermer
              </button>
              <div className="flex items-center gap-2">
                {activeTab !== 'decision' && (
                  <button
                    onClick={() => setActiveTab('decision')}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-rose-600 border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors"
                  >
                    <Gavel className="w-4 h-4" />
                    Rendre une décision
                  </button>
                )}
                {activeTab === 'decision' && (
                  <button
                    onClick={submitDecision}
                    disabled={saving || !form.decision || !form.rationale.trim()}
                    className="flex items-center gap-2 px-5 py-2 bg-rose-600 text-white text-sm font-semibold rounded-lg hover:bg-rose-700 disabled:opacity-50 transition-colors"
                  >
                    {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Gavel className="w-4 h-4" />}
                    {saving ? 'Enregistrement…' : 'Confirmer la décision'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
