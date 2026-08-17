'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Crown, Search, RefreshCw, CheckCircle2, Clock, XCircle, FileText, X, ArrowUpCircle, Shield, AlertCircle, Calendar, ChevronDown, Filter, Bell, Send, Swords, Check, Ban, MessageSquare, Info, Upload, Paperclip, Trash2, Download, GitBranch, Activity, Lock, Unlock, Plus, Image, File, Video, AlertTriangle } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type DisputeStatus = 'open' | 'pending' | 'under_review' | 'resolved' | 'rejected' | 'withdrawn' | 'escalated';
type ProtestType = 'score' | 'eligibility' | 'conduct' | 'procedure' | 'other';
type EscalationTarget = 'federation_director' | 'national_authority' | 'technical_committee' | 'ethics_committee';
type FinalDecision = 'upheld' | 'dismissed' | 'partial';

type TimelineEventType =
  | 'appeal_submitted' | 'evidence_uploaded' | 'evidence_removed' |'hearing_scheduled'| 'under_review' | 'decision_rendered' |'bracket_updated' | 'parties_notified' | 'escalated'
  | 'withdrawn' | 'note_added';

interface Competition { id: string; name: string; date_start?: string | null; }

interface EvidenceFile {
  path: string;
  name: string;
  size: number;
  type: string;
  uploaded_at: string;
}

interface TimelineEvent {
  id: string;
  dispute_id: string;
  event_type: TimelineEventType;
  event_label: string;
  event_detail?: string | null;
  actor_name?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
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
  appeal_evidence_files?: EvidenceFile[];
  discrepancy_flag?: string | null;
  score_ref_id?: string | null;
  escalation_reason?: string | null;
  escalation_target?: EscalationTarget | null;
  escalated_by?: string | null;
  escalated_at?: string | null;
  escalation_notes?: string | null;
  director_decision?: FinalDecision | null;
  director_rationale?: string | null;
  director_decided_by?: string | null;
  director_decided_at?: string | null;
  parties_notified?: boolean | null;
  parties_notified_at?: string | null;
  formal_appeal_submitted_at?: string | null;
  appeal_hearing_date?: string | null;
  appeal_outcome_binding?: boolean | null;
  appeal_bracket_match_id?: string | null;
  bracket_state_snapshot?: Record<string, unknown> | null;
}

interface DecisionForm {
  decision: FinalDecision | '';
  rationale: string;
  update_score: boolean;
  new_red_score: string;
  new_blue_score: string;
  new_winner: 'red' | 'blue' | 'draw' | '';
  mark_binding: boolean;
  hearing_date: string;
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

const finalDecisionConfig: Record<FinalDecision, { label: string; color: string; bg: string; border: string }> = {
  upheld:   { label: 'Appel Accepté',      color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  dismissed:{ label: 'Appel Rejeté',       color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200' },
  partial:  { label: 'Décision Partielle', color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200' },
};

const timelineEventConfig: Record<TimelineEventType, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  appeal_submitted:  { label: 'Appel soumis',          color: 'text-sky-700',     bg: 'bg-sky-100',     icon: FileText },
  evidence_uploaded: { label: 'Preuve ajoutée',         color: 'text-violet-700',  bg: 'bg-violet-100',  icon: Paperclip },
  evidence_removed:  { label: 'Preuve supprimée',       color: 'text-slate-600',   bg: 'bg-slate-100',   icon: Trash2 },
  hearing_scheduled: { label: 'Audience planifiée',     color: 'text-indigo-700',  bg: 'bg-indigo-100',  icon: Calendar },
  under_review:      { label: 'Mise en examen',         color: 'text-amber-700',   bg: 'bg-amber-100',   icon: Shield },
  decision_rendered: { label: 'Décision rendue',        color: 'text-emerald-700', bg: 'bg-emerald-100', icon: Crown },
  bracket_updated:   { label: 'Bracket mis à jour',     color: 'text-orange-700',  bg: 'bg-orange-100',  icon: GitBranch },
  parties_notified:  { label: 'Parties notifiées',      color: 'text-teal-700',    bg: 'bg-teal-100',    icon: Bell },
  escalated:         { label: 'Escaladé',               color: 'text-orange-700',  bg: 'bg-orange-100',  icon: ArrowUpCircle },
  withdrawn:         { label: 'Retiré',                 color: 'text-slate-600',   bg: 'bg-slate-100',   icon: XCircle },
  note_added:        { label: 'Note ajoutée',           color: 'text-slate-700',   bg: 'bg-slate-100',   icon: MessageSquare },
};

const emptyForm = (): DecisionForm => ({
  decision: '',
  rationale: '',
  update_score: false,
  new_red_score: '',
  new_blue_score: '',
  new_winner: '',
  mark_binding: true,
  hearing_date: '',
});

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(type: string): React.ElementType {
  if (type.startsWith('image/')) return Image;
  if (type.startsWith('video/')) return Video;
  return File;
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function FederationDirectorAppealsPage() {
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
  const [uploading, setUploading] = useState(false);

  const [search, setSearch] = useState('');
  const [targetFilter, setTargetFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'pending' | 'decided'>('pending');

  const [selectedDispute, setSelectedDispute] = useState<Dispute | null>(null);
  const [linkedScore, setLinkedScore] = useState<ScoreRecord | null>(null);
  const [linkedBracketMatch, setLinkedBracketMatch] = useState<BracketMatch | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [form, setForm] = useState<DecisionForm>(emptyForm());
  const [showPanel, setShowPanel] = useState(false);
  const [panelTab, setPanelTab] = useState<'details' | 'evidence' | 'timeline' | 'decision'>('details');
  const [noteText, setNoteText] = useState('');

  // KPIs
  const kpiEscalated = disputes.filter(d => d.status === 'escalated' && !d.director_decision).length;
  const kpiDecided = disputes.filter(d => !!d.director_decision).length;
  const kpiUpheld = disputes.filter(d => d.director_decision === 'upheld').length;
  const kpiDismissed = disputes.filter(d => d.director_decision === 'dismissed').length;
  const kpiBinding = disputes.filter(d => d.appeal_outcome_binding).length;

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

  // ── Fetch escalated disputes ────────────────────────────────────────────────
  const fetchDisputes = useCallback(async () => {
    setLoading(true);
    const query = supabase
      .from('competition_protests')
      .select('*')
      .eq('status', 'escalated')
      .order('escalated_at', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setDisputes((data as Dispute[]) || []);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchDisputes(); }, [fetchDisputes]);

  // ── Fetch linked score ──────────────────────────────────────────────────────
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
  }, [selectedDispute?.score_ref_id]);

  // ── Fetch linked bracket match ──────────────────────────────────────────────
  useEffect(() => {
    if (!selectedDispute?.appeal_bracket_match_id) { setLinkedBracketMatch(null); return; }
    const fetchBracket = async () => {
      const { data } = await supabase
        .from('bracket_matches')
        .select('id, competition_id, category_name, red_athlete, blue_athlete, winner, status, round_number, match_position')
        .eq('id', selectedDispute.appeal_bracket_match_id!)
        .single();
      setLinkedBracketMatch(data as BracketMatch | null);
    };
    fetchBracket();
  }, [selectedDispute?.appeal_bracket_match_id]);

  // ── Fetch timeline ──────────────────────────────────────────────────────────
  const fetchTimeline = useCallback(async (disputeId: string) => {
    const { data } = await supabase
      .from('formal_appeal_timeline_events')
      .select('*')
      .eq('dispute_id', disputeId)
      .order('created_at', { ascending: true });
    setTimeline((data as TimelineEvent[]) || []);
  }, []);

  useEffect(() => {
    if (selectedDispute?.id) fetchTimeline(selectedDispute.id);
    else setTimeline([]);
  }, [selectedDispute?.id, fetchTimeline]);

  // ── Insert timeline event ───────────────────────────────────────────────────
  const insertTimelineEvent = async (
    disputeId: string,
    competitionId: string | null,
    eventType: TimelineEventType,
    label: string,
    detail?: string,
    metadata?: Record<string, unknown>
  ) => {
    await supabase.from('formal_appeal_timeline_events').insert({
      dispute_id: disputeId,
      competition_id: competitionId,
      event_type: eventType,
      event_label: label,
      event_detail: detail || null,
      actor_id: user?.id || null,
      actor_name: user?.email || null,
      metadata: metadata || {},
    });
  };

  // ── Open panel ──────────────────────────────────────────────────────────────
  const openPanel = (dispute: Dispute) => {
    setSelectedDispute(dispute);
    setForm(emptyForm());
    setPanelTab('details');
    setNoteText('');
    setShowPanel(true);
  };

  const closePanel = () => {
    setShowPanel(false);
    setSelectedDispute(null);
    setLinkedScore(null);
    setLinkedBracketMatch(null);
    setTimeline([]);
    setForm(emptyForm());
    setNoteText('');
  };

  // ── Upload evidence file ────────────────────────────────────────────────────
  const handleEvidenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedDispute || !e.target.files?.length) return;
    const file = e.target.files[0];
    if (file.size > 20 * 1024 * 1024) {
      addToast({ type: 'error', message: 'Fichier trop volumineux (max 20 Mo).' });
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const path = `appeals/${selectedDispute.id}/${Date.now()}_${file.name}`;
      const { error: uploadErr } = await supabase.storage
        .from('federation-documents')
        .upload(path, file, { upsert: false });
      if (uploadErr) throw uploadErr;

      const newFile: EvidenceFile = {
        path,
        name: file.name,
        size: file.size,
        type: file.type,
        uploaded_at: new Date().toISOString(),
      };

      const existing: EvidenceFile[] = selectedDispute.appeal_evidence_files || [];
      const updated = [...existing, newFile];

      const { error: updateErr } = await supabase
        .from('competition_protests')
        .update({ appeal_evidence_files: updated, updated_at: new Date().toISOString() })
        .eq('id', selectedDispute.id);
      if (updateErr) throw updateErr;

      await insertTimelineEvent(
        selectedDispute.id,
        selectedDispute.competition_id,
        'evidence_uploaded',
        `Preuve ajoutée : ${file.name}`,
        `Taille : ${formatBytes(file.size)} — Type : ${file.type}`,
        { file_name: file.name, file_size: file.size }
      );

      setSelectedDispute(prev => prev ? { ...prev, appeal_evidence_files: updated } : prev);
      setDisputes(prev => prev.map(d => d.id === selectedDispute.id ? { ...d, appeal_evidence_files: updated } : d));
      await fetchTimeline(selectedDispute.id);
      addToast({ type: 'success', message: `Preuve "${file.name}" ajoutée avec succès.` });
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors du téléversement.' });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ── Remove evidence file ────────────────────────────────────────────────────
  const removeEvidenceFile = async (filePath: string, fileName: string) => {
    if (!selectedDispute) return;
    setSaving(true);
    try {
      await supabase.storage.from('federation-documents').remove([filePath]);
      const updated = (selectedDispute.appeal_evidence_files || []).filter(f => f.path !== filePath);
      const { error } = await supabase
        .from('competition_protests')
        .update({ appeal_evidence_files: updated, updated_at: new Date().toISOString() })
        .eq('id', selectedDispute.id);
      if (error) throw error;

      await insertTimelineEvent(
        selectedDispute.id,
        selectedDispute.competition_id,
        'evidence_removed',
        `Preuve supprimée : ${fileName}`,
        undefined,
        { file_name: fileName }
      );

      setSelectedDispute(prev => prev ? { ...prev, appeal_evidence_files: updated } : prev);
      setDisputes(prev => prev.map(d => d.id === selectedDispute.id ? { ...d, appeal_evidence_files: updated } : d));
      await fetchTimeline(selectedDispute.id);
      addToast({ type: 'success', message: `Preuve "${fileName}" supprimée.` });
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la suppression.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Download evidence file ──────────────────────────────────────────────────
  const downloadEvidenceFile = async (filePath: string, fileName: string) => {
    const { data, error } = await supabase.storage
      .from('federation-documents')
      .createSignedUrl(filePath, 300);
    if (error || !data?.signedUrl) {
      addToast({ type: 'error', message: 'Impossible de générer le lien de téléchargement.' });
      return;
    }
    const a = document.createElement('a');
    a.href = data.signedUrl;
    a.download = fileName;
    a.target = '_blank';
    a.click();
  };

  // ── Add note ────────────────────────────────────────────────────────────────
  const addNote = async () => {
    if (!selectedDispute || !noteText.trim()) return;
    setSaving(true);
    try {
      await insertTimelineEvent(
        selectedDispute.id,
        selectedDispute.competition_id,
        'note_added',
        'Note ajoutée',
        noteText.trim()
      );
      await fetchTimeline(selectedDispute.id);
      setNoteText('');
      addToast({ type: 'success', message: 'Note ajoutée à la timeline.' });
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Schedule hearing ────────────────────────────────────────────────────────
  const scheduleHearing = async () => {
    if (!selectedDispute || !form.hearing_date) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('competition_protests')
        .update({ appeal_hearing_date: form.hearing_date, updated_at: new Date().toISOString() })
        .eq('id', selectedDispute.id);
      if (error) throw error;

      await insertTimelineEvent(
        selectedDispute.id,
        selectedDispute.competition_id,
        'hearing_scheduled',
        `Audience planifiée`,
        `Date : ${new Date(form.hearing_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}`,
        { hearing_date: form.hearing_date }
      );

      setSelectedDispute(prev => prev ? { ...prev, appeal_hearing_date: form.hearing_date } : prev);
      setDisputes(prev => prev.map(d => d.id === selectedDispute.id ? { ...d, appeal_hearing_date: form.hearing_date } : d));
      await fetchTimeline(selectedDispute.id);
      setForm(f => ({ ...f, hearing_date: '' }));
      addToast({ type: 'success', message: 'Audience planifiée avec succès.' });
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Submit final decision ───────────────────────────────────────────────────
  const submitDecision = async () => {
    if (!selectedDispute || !form.decision || !form.rationale.trim()) {
      addToast({ type: 'error', message: 'Veuillez choisir une décision finale et rédiger une justification.' });
      return;
    }
    setSaving(true);
    try {
      const newStatus: DisputeStatus = form.decision === 'upheld' ? 'resolved' : 'rejected';

      // Snapshot bracket state if linked
      let bracketSnapshot: Record<string, unknown> = {};
      if (linkedBracketMatch) {
        bracketSnapshot = {
          match_id: linkedBracketMatch.id,
          category_name: linkedBracketMatch.category_name,
          red_athlete: linkedBracketMatch.red_athlete,
          blue_athlete: linkedBracketMatch.blue_athlete,
          winner_before: linkedBracketMatch.winner,
          status_before: linkedBracketMatch.status,
          round_number: linkedBracketMatch.round_number,
          snapshot_at: new Date().toISOString(),
        };
      }

      const { error: disputeErr } = await supabase
        .from('competition_protests')
        .update({
          status: newStatus,
          director_decision: form.decision,
          director_rationale: form.rationale,
          director_decided_by: user?.id,
          director_decided_at: new Date().toISOString(),
          resolution_notes: form.rationale,
          resolved_by: user?.id,
          resolved_at: new Date().toISOString(),
          appeal_outcome_binding: form.mark_binding,
          bracket_state_snapshot: Object.keys(bracketSnapshot).length > 0 ? bracketSnapshot : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedDispute.id);
      if (disputeErr) throw disputeErr;

      // Update match score if requested
      if (form.update_score && linkedScore && form.decision === 'upheld') {
        const scoreUpdate: Record<string, unknown> = { last_updated: new Date().toISOString() };
        if (form.new_red_score !== '') scoreUpdate.red_total_score = parseInt(form.new_red_score);
        if (form.new_blue_score !== '') scoreUpdate.blue_total_score = parseInt(form.new_blue_score);
        if (form.new_winner) scoreUpdate.winner = form.new_winner;
        const { error: scoreErr } = await supabase
          .from('match_score_summary')
          .update(scoreUpdate)
          .eq('id', linkedScore.id);
        if (scoreErr) throw scoreErr;
      }

      // Update bracket match winner if applicable
      if (form.update_score && linkedBracketMatch && form.new_winner && form.decision === 'upheld') {
        await supabase
          .from('bracket_matches')
          .update({ winner: form.new_winner, updated_at: new Date().toISOString() })
          .eq('id', linkedBracketMatch.id);

        await insertTimelineEvent(
          selectedDispute.id,
          selectedDispute.competition_id,
          'bracket_updated',
          `Bracket mis à jour — Nouveau vainqueur : ${form.new_winner === 'red' ? 'Rouge' : form.new_winner === 'blue' ? 'Bleu' : 'Match nul'}`,
          `Match ID : ${linkedBracketMatch.id} — Catégorie : ${linkedBracketMatch.category_name || '—'}`,
          { bracket_match_id: linkedBracketMatch.id, new_winner: form.new_winner }
        );
      }

      await insertTimelineEvent(
        selectedDispute.id,
        selectedDispute.competition_id,
        'decision_rendered',
        `Décision finale : ${finalDecisionConfig[form.decision].label}`,
        form.rationale,
        { decision: form.decision, binding: form.mark_binding }
      );

      await fetchTimeline(selectedDispute.id);
      addToast({ type: 'success', message: `Décision finale enregistrée : ${finalDecisionConfig[form.decision].label}${form.mark_binding ? ' (Contraignante)' : ''}` });
      fetchDisputes();
      closePanel();
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la décision.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Notify all parties ──────────────────────────────────────────────────────
  const notifyParties = async (dispute: Dispute) => {
    if (!dispute.director_decision) {
      addToast({ type: 'error', message: 'Aucune décision finale enregistrée pour ce litige.' });
      return;
    }
    setSaving(true);
    try {
      const decisionLabel = finalDecisionConfig[dispute.director_decision].label;
      const bindingNote = dispute.appeal_outcome_binding ? ' Cette décision est contraignante et définitive.' : '';
      const notifMessage = `Décision finale sur votre appel (${protestTypeLabels[dispute.protest_type]}) concernant ${dispute.athlete_name || 'un athlète'} : ${decisionLabel}.${bindingNote} ${dispute.director_rationale || ''}`;

      await supabase.from('notifications').insert({
        type: 'dispute_final_decision',
        title: `Décision Finale — Appel Formel`,
        message: notifMessage,
        role_target: 'coach',
        metadata: { dispute_id: dispute.id, director_decision: dispute.director_decision, binding: dispute.appeal_outcome_binding },
        is_read: false,
        created_at: new Date().toISOString(),
      });

      await supabase.from('notifications').insert({
        type: 'dispute_final_decision',
        title: `Décision Finale — Appel Résolu par Directeur`,
        message: notifMessage,
        role_target: 'federation',
        metadata: { dispute_id: dispute.id, director_decision: dispute.director_decision, binding: dispute.appeal_outcome_binding },
        is_read: false,
        created_at: new Date().toISOString(),
      });

      const { error } = await supabase
        .from('competition_protests')
        .update({ parties_notified: true, parties_notified_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', dispute.id);
      if (error) throw error;

      await insertTimelineEvent(
        dispute.id,
        dispute.competition_id,
        'parties_notified',
        'Toutes les parties notifiées',
        `Décision : ${decisionLabel}${dispute.appeal_outcome_binding ? ' (Contraignante)' : ''}`,
        { decision: dispute.director_decision }
      );

      addToast({ type: 'success', message: 'Toutes les parties ont été notifiées de la décision finale.' });
      fetchDisputes();
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la notification.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Filter ──────────────────────────────────────────────────────────────────
  const filtered = disputes.filter(d => {
    const q = search.toLowerCase();
    const matchSearch = !q ||
      d.athlete_name?.toLowerCase().includes(q) ||
      d.club_name?.toLowerCase().includes(q) ||
      d.category_name?.toLowerCase().includes(q) ||
      d.description?.toLowerCase().includes(q) ||
      d.escalation_reason?.toLowerCase().includes(q);
    const matchTarget = targetFilter === 'all' || d.escalation_target === targetFilter;
    const matchTab = activeTab === 'pending' ? !d.director_decision : !!d.director_decision;
    return matchSearch && matchTarget && matchTab;
  });

  const fmt = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const fmtFull = (iso: string) => `${fmt(iso)} à ${fmtTime(iso)}`;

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
            <div className="w-10 h-10 rounded-xl bg-amber-600 flex items-center justify-center shadow-sm">
              <Crown className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Appels Formels — Directeurs Fédéraux</h1>
              <p className="text-sm text-slate-500 mt-0.5">Examiner les appels formels sur décisions contestées, gérer les preuves, consulter la timeline et rendre des décisions contraignantes liées à l'état du bracket.</p>
            </div>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-8">
          {[
            { label: 'En attente décision', value: kpiEscalated, icon: ArrowUpCircle, color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-200' },
            { label: 'Décisions rendues', value: kpiDecided, icon: Crown, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
            { label: 'Appels acceptés', value: kpiUpheld, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
            { label: 'Appels rejetés', value: kpiDismissed, icon: XCircle, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
            { label: 'Décisions contraignantes', value: kpiBinding, icon: Lock, color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200' },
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

        {/* ── Tabs ── */}
        <div className="flex gap-1 mb-6 bg-slate-100 rounded-xl p-1 w-fit">
          {(['pending', 'decided'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeTab === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab === 'pending' ? `En attente (${kpiEscalated})` : `Décidés (${kpiDecided})`}
            </button>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
            <div className="relative">
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500 min-w-[200px]"
              >
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, catégorie…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="relative">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <select
                value={targetFilter}
                onChange={e => setTargetFilter(e.target.value)}
                className="appearance-none pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">Toutes les autorités</option>
                {(Object.entries(escalationTargetLabels) as [EscalationTarget, string][]).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>

            <button
              onClick={fetchDisputes}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Dispute List ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400">
              <RefreshCw className="w-5 h-5 animate-spin mr-2" />
              <span className="text-sm">Chargement des appels formels…</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Crown className="w-10 h-10 mb-3 opacity-30" />
              <p className="text-sm font-medium">
                {activeTab === 'pending' ? 'Aucun appel formel en attente de décision.' : 'Aucun appel décidé.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map(dispute => {
                const hasDecision = !!dispute.director_decision;
                const decisionCfg = hasDecision ? finalDecisionConfig[dispute.director_decision!] : null;
                const evidenceCount = (dispute.appeal_evidence_files || []).length;

                return (
                  <div key={dispute.id} className="p-5 hover:bg-slate-50 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          {dispute.escalation_target && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-700 border border-orange-200">
                              <Crown className="w-3 h-3" />
                              {escalationTargetLabels[dispute.escalation_target]}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                            <Swords className="w-3 h-3" />
                            {protestTypeLabels[dispute.protest_type]}
                          </span>
                          {decisionCfg && (
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${decisionCfg.bg} ${decisionCfg.color} border ${decisionCfg.border}`}>
                              {dispute.director_decision === 'upheld' ? <Check className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                              {decisionCfg.label}
                            </span>
                          )}
                          {dispute.appeal_outcome_binding && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                              <Lock className="w-3 h-3" />
                              Contraignant
                            </span>
                          )}
                          {evidenceCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Paperclip className="w-3 h-3" />
                              {evidenceCount} preuve{evidenceCount > 1 ? 's' : ''}
                            </span>
                          )}
                          {dispute.parties_notified && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                              <Bell className="w-3 h-3" />
                              Notifié
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700 mb-1">
                          <span className="font-semibold">{dispute.athlete_name || '—'}</span>
                          {dispute.club_name && <span className="text-slate-500">{dispute.club_name}</span>}
                          {dispute.category_name && <span className="text-slate-500">{dispute.category_name}</span>}
                        </div>

                        <p className="text-sm text-slate-600 line-clamp-2 mb-2">{dispute.description}</p>

                        {dispute.escalation_reason && (
                          <div className="flex items-start gap-2 bg-orange-50 border border-orange-100 rounded-lg px-3 py-2 mb-2">
                            <Info className="w-4 h-4 text-orange-500 mt-0.5 shrink-0" />
                            <p className="text-xs text-orange-700"><span className="font-semibold">Raison d'escalade :</span> {dispute.escalation_reason}</p>
                          </div>
                        )}

                        {dispute.director_rationale && (
                          <div className="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mb-2">
                            <MessageSquare className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                            <p className="text-xs text-slate-600"><span className="font-semibold">Décision :</span> {dispute.director_rationale}</p>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                          {dispute.escalated_at && (
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              Escaladé le {fmtFull(dispute.escalated_at)}
                            </span>
                          )}
                          {dispute.appeal_hearing_date && (
                            <span className="flex items-center gap-1 text-indigo-500">
                              <Calendar className="w-3 h-3" />
                              Audience : {fmt(dispute.appeal_hearing_date)}
                            </span>
                          )}
                          {dispute.director_decided_at && (
                            <span className="flex items-center gap-1">
                              <Crown className="w-3 h-3" />
                              Décidé le {fmt(dispute.director_decided_at)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 shrink-0">
                        {!hasDecision ? (
                          <button
                            onClick={() => openPanel(dispute)}
                            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors shadow-sm"
                          >
                            <Crown className="w-4 h-4" />
                            Examiner l'appel
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={() => openPanel(dispute)}
                              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                            >
                              <FileText className="w-4 h-4" />
                              Voir détails
                            </button>
                            {!dispute.parties_notified && (
                              <button
                                onClick={() => notifyParties(dispute)}
                                disabled={saving}
                                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors shadow-sm"
                              >
                                <Send className="w-4 h-4" />
                                Notifier parties
                              </button>
                            )}
                          </>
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

      {/* ── Appeal Review Panel ── */}
      {showPanel && selectedDispute && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/40 backdrop-blur-sm" onClick={closePanel} />

          <div className="w-full max-w-2xl bg-white shadow-2xl flex flex-col overflow-hidden">
            {/* Panel header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-amber-50">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-600 flex items-center justify-center">
                  <Crown className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {selectedDispute.director_decision ? 'Appel Formel — Décision Rendue' : 'Examen de l\'Appel Formel'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selectedDispute.athlete_name || '—'} · {selectedDispute.category_name || '—'}
                    {selectedDispute.appeal_outcome_binding && (
                      <span className="ml-2 inline-flex items-center gap-1 text-violet-600 font-semibold">
                        <Lock className="w-3 h-3" /> Contraignant
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <button onClick={closePanel} className="p-2 rounded-lg hover:bg-slate-100 transition-colors">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {/* Panel tabs */}
            <div className="flex border-b border-slate-200 bg-white">
              {([
                { key: 'details', label: 'Détails', icon: FileText },
                { key: 'evidence', label: `Preuves (${(selectedDispute.appeal_evidence_files || []).length})`, icon: Paperclip },
                { key: 'timeline', label: `Timeline (${timeline.length})`, icon: Activity },
                { key: 'decision', label: 'Décision', icon: Crown },
              ] as { key: typeof panelTab; label: string; icon: React.ElementType }[]).map(({ key, label, icon }) => (
                <button
                  key={key}
                  onClick={() => setPanelTab(key)}
                  className={`flex items-center gap-1.5 px-4 py-3 text-xs font-semibold border-b-2 transition-colors ${
                    panelTab === key
                      ? 'border-amber-500 text-amber-700 bg-amber-50' :'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {React.createElement(icon, { className: "w-3.5 h-3.5" })}
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto">

              {/* ── DETAILS TAB ── */}
              {panelTab === 'details' && (
                <div className="p-6 space-y-5">
                  {/* Dispute summary */}
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-slate-400" />
                      Résumé de l'appel
                    </h3>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Athlète</p>
                        <p className="font-medium text-slate-800">{selectedDispute.athlete_name || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Club</p>
                        <p className="font-medium text-slate-800">{selectedDispute.club_name || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Catégorie</p>
                        <p className="font-medium text-slate-800">{selectedDispute.category_name || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Type de litige</p>
                        <p className="font-medium text-slate-800">{protestTypeLabels[selectedDispute.protest_type]}</p>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400 mb-0.5">Description</p>
                      <p className="text-sm text-slate-700">{selectedDispute.description}</p>
                    </div>
                    {selectedDispute.evidence_notes && (
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Notes de preuves initiales</p>
                        <p className="text-sm text-slate-700">{selectedDispute.evidence_notes}</p>
                      </div>
                    )}
                  </div>

                  {/* Escalation details */}
                  <div className="bg-orange-50 rounded-xl border border-orange-200 p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-orange-800 flex items-center gap-2">
                      <ArrowUpCircle className="w-4 h-4 text-orange-500" />
                      Détails de l'escalade
                    </h3>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-orange-600 mb-0.5">Autorité cible</p>
                        <p className="font-medium text-orange-900">
                          {selectedDispute.escalation_target ? escalationTargetLabels[selectedDispute.escalation_target] : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-orange-600 mb-0.5">Date d'escalade</p>
                        <p className="font-medium text-orange-900">
                          {selectedDispute.escalated_at ? fmt(selectedDispute.escalated_at) : '—'}
                        </p>
                      </div>
                    </div>
                    {selectedDispute.escalation_reason && (
                      <div>
                        <p className="text-xs text-orange-600 mb-0.5">Raison</p>
                        <p className="text-sm text-orange-800">{selectedDispute.escalation_reason}</p>
                      </div>
                    )}
                    {selectedDispute.escalation_notes && (
                      <div>
                        <p className="text-xs text-orange-600 mb-0.5">Notes complémentaires</p>
                        <p className="text-sm text-orange-800">{selectedDispute.escalation_notes}</p>
                      </div>
                    )}
                  </div>

                  {/* Bracket state */}
                  {(linkedBracketMatch || selectedDispute.bracket_state_snapshot) && (
                    <div className="bg-indigo-50 rounded-xl border border-indigo-200 p-4 space-y-3">
                      <h3 className="text-sm font-semibold text-indigo-800 flex items-center gap-2">
                        <GitBranch className="w-4 h-4 text-indigo-500" />
                        État du Bracket lié
                      </h3>
                      {linkedBracketMatch && (
                        <div className="grid grid-cols-2 gap-3 text-sm">
                          <div>
                            <p className="text-xs text-indigo-600 mb-0.5">Catégorie</p>
                            <p className="font-medium text-indigo-900">{linkedBracketMatch.category_name || '—'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-indigo-600 mb-0.5">Round</p>
                            <p className="font-medium text-indigo-900">Round {linkedBracketMatch.round_number ?? '—'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-indigo-600 mb-0.5">Rouge</p>
                            <p className="font-medium text-indigo-900">{linkedBracketMatch.red_athlete || '—'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-indigo-600 mb-0.5">Bleu</p>
                            <p className="font-medium text-indigo-900">{linkedBracketMatch.blue_athlete || '—'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-indigo-600 mb-0.5">Vainqueur actuel</p>
                            <p className={`font-semibold capitalize ${linkedBracketMatch.winner === 'red' ? 'text-red-600' : linkedBracketMatch.winner === 'blue' ? 'text-blue-600' : 'text-slate-600'}`}>
                              {linkedBracketMatch.winner || 'Non déterminé'}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-indigo-600 mb-0.5">Statut</p>
                            <p className="font-medium text-indigo-900 capitalize">{linkedBracketMatch.status || '—'}</p>
                          </div>
                        </div>
                      )}
                      {selectedDispute.bracket_state_snapshot && Object.keys(selectedDispute.bracket_state_snapshot).length > 0 && (
                        <div className="bg-white rounded-lg border border-indigo-200 p-3">
                          <p className="text-xs text-indigo-600 font-semibold mb-1">Snapshot au moment de la décision</p>
                          <p className="text-xs text-indigo-700">
                            Vainqueur avant décision : <span className="font-semibold capitalize">{String(selectedDispute.bracket_state_snapshot.winner_before || '—')}</span>
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Linked score */}
                  {linkedScore && (
                    <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
                      <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2 mb-3">
                        <Swords className="w-4 h-4 text-slate-400" />
                        Score lié — Tatami {linkedScore.tatami_number}
                      </h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-center">
                          <p className="text-xs text-red-500 font-medium mb-1">Rouge</p>
                          <p className="text-lg font-bold text-red-700">{linkedScore.red_total_score}</p>
                          <p className="text-xs text-red-400">{linkedScore.red_athlete || '—'}</p>
                        </div>
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center">
                          <p className="text-xs text-blue-500 font-medium mb-1">Bleu</p>
                          <p className="text-lg font-bold text-blue-700">{linkedScore.blue_total_score}</p>
                          <p className="text-xs text-blue-400">{linkedScore.blue_athlete || '—'}</p>
                        </div>
                      </div>
                      {linkedScore.winner && (
                        <p className="text-xs text-center text-slate-500 mt-2">
                          Vainqueur actuel : <span className="font-semibold capitalize">{linkedScore.winner}</span>
                          {linkedScore.decision_type && ` (${linkedScore.decision_type})`}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Schedule hearing */}
                  {!selectedDispute.director_decision && (
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2 mb-3">
                        <Calendar className="w-4 h-4 text-indigo-500" />
                        Planifier une audience
                      </h3>
                      {selectedDispute.appeal_hearing_date && (
                        <div className="mb-3 flex items-center gap-2 text-sm text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2">
                          <Calendar className="w-4 h-4" />
                          Audience planifiée : {fmt(selectedDispute.appeal_hearing_date)}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="datetime-local"
                          value={form.hearing_date}
                          onChange={e => setForm(f => ({ ...f, hearing_date: e.target.value }))}
                          className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                        <button
                          onClick={scheduleHearing}
                          disabled={saving || !form.hearing_date}
                          className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                        >
                          <Calendar className="w-4 h-4" />
                          Planifier
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── EVIDENCE TAB ── */}
              {panelTab === 'evidence' && (
                <div className="p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <Paperclip className="w-4 h-4 text-violet-500" />
                      Pièces à conviction
                    </h3>
                    {!selectedDispute.director_decision && (
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50 transition-colors"
                      >
                        {uploading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        Ajouter une preuve
                      </button>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                      onChange={handleEvidenceUpload}
                    />
                  </div>

                  {/* Upload zone */}
                  {!selectedDispute.director_decision && (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center cursor-pointer hover:border-violet-300 hover:bg-violet-50 transition-colors"
                    >
                      <Upload className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm text-slate-500 font-medium">Cliquez pour ajouter une pièce à conviction</p>
                      <p className="text-xs text-slate-400 mt-1">Images, vidéos, PDF, documents — max 20 Mo</p>
                    </div>
                  )}

                  {/* Evidence list */}
                  {(selectedDispute.appeal_evidence_files || []).length === 0 ? (
                    <div className="text-center py-8 text-slate-400">
                      <Paperclip className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">Aucune preuve ajoutée pour cet appel.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(selectedDispute.appeal_evidence_files || []).map((file, idx) => {
                        const FileIcon = getFileIcon(file.type);
                        return (
                          <div key={idx} className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl hover:bg-white transition-colors">
                            <div className="w-9 h-9 rounded-lg bg-violet-100 flex items-center justify-center shrink-0">
                              <FileIcon className="w-4 h-4 text-violet-600" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-slate-800 truncate">{file.name}</p>
                              <p className="text-xs text-slate-400">
                                {formatBytes(file.size)} · {fmt(file.uploaded_at)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => downloadEvidenceFile(file.path, file.name)}
                                className="p-1.5 rounded-lg hover:bg-slate-200 transition-colors text-slate-500"
                                title="Télécharger"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                              {!selectedDispute.director_decision && (
                                <button
                                  onClick={() => removeEvidenceFile(file.path, file.name)}
                                  disabled={saving}
                                  className="p-1.5 rounded-lg hover:bg-red-100 transition-colors text-slate-400 hover:text-red-600"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Original evidence files from dispute */}
                  {(selectedDispute.evidence_files || []).length > 0 && (
                    <div className="mt-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Preuves initiales du litige</p>
                      <div className="space-y-2">
                        {(selectedDispute.evidence_files || []).map((file, idx) => {
                          const FileIcon = getFileIcon(file.type);
                          return (
                            <div key={idx} className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                              <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center shrink-0">
                                <FileIcon className="w-3.5 h-3.5 text-amber-600" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-700 truncate">{file.name}</p>
                                <p className="text-xs text-slate-400">{formatBytes(file.size)}</p>
                              </div>
                              <button
                                onClick={() => downloadEvidenceFile(file.path, file.name)}
                                className="p-1.5 rounded-lg hover:bg-amber-200 transition-colors text-amber-600"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── TIMELINE TAB ── */}
              {panelTab === 'timeline' && (
                <div className="p-6 space-y-5">
                  <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-teal-500" />
                    Chronologie de l'appel
                  </h3>

                  {/* Add note */}
                  {!selectedDispute.director_decision && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={noteText}
                        onChange={e => setNoteText(e.target.value)}
                        placeholder="Ajouter une note à la timeline…"
                        className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-400"
                        onKeyDown={e => { if (e.key === 'Enter') addNote(); }}
                      />
                      <button
                        onClick={addNote}
                        disabled={saving || !noteText.trim()}
                        className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 disabled:opacity-50 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        Ajouter
                      </button>
                    </div>
                  )}

                  {/* Auto-generated events from dispute dates */}
                  {timeline.length === 0 && (
                    <div className="space-y-0">
                      {[
                        { date: selectedDispute.created_at, label: 'Litige soumis', type: 'appeal_submitted' as TimelineEventType },
                        ...(selectedDispute.escalated_at ? [{ date: selectedDispute.escalated_at, label: 'Escaladé vers ' + (selectedDispute.escalation_target ? escalationTargetLabels[selectedDispute.escalation_target] : 'autorité'), type: 'escalated' as TimelineEventType }] : []),
                        ...(selectedDispute.appeal_hearing_date ? [{ date: selectedDispute.appeal_hearing_date, label: 'Audience planifiée', type: 'hearing_scheduled' as TimelineEventType }] : []),
                        ...(selectedDispute.director_decided_at ? [{ date: selectedDispute.director_decided_at, label: `Décision rendue : ${selectedDispute.director_decision ? finalDecisionConfig[selectedDispute.director_decision].label : '—'}`, type: 'decision_rendered' as TimelineEventType }] : []),
                        ...(selectedDispute.parties_notified_at ? [{ date: selectedDispute.parties_notified_at, label: 'Parties notifiées', type: 'parties_notified' as TimelineEventType }] : []),
                      ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).map((ev, idx, arr) => {
                        const cfg = timelineEventConfig[ev.type];
                        const EvIcon = cfg.icon;
                        return (
                          <div key={idx} className="flex gap-3">
                            <div className="flex flex-col items-center">
                              <div className={`w-8 h-8 rounded-full ${cfg.bg} flex items-center justify-center shrink-0`}>
                                <EvIcon className={`w-3.5 h-3.5 ${cfg.color}`} />
                              </div>
                              {idx < arr.length - 1 && <div className="w-0.5 flex-1 bg-slate-200 my-1" />}
                            </div>
                            <div className="pb-4 pt-1 flex-1">
                              <p className={`text-sm font-semibold ${cfg.color}`}>{ev.label}</p>
                              <p className="text-xs text-slate-400 mt-0.5">{fmtFull(ev.date)}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* DB timeline events */}
                  {timeline.length > 0 && (
                    <div className="space-y-0">
                      {timeline.map((ev, idx) => {
                        const cfg = timelineEventConfig[ev.event_type] || timelineEventConfig.note_added;
                        const EvIcon = cfg.icon;
                        return (
                          <div key={ev.id} className="flex gap-3">
                            <div className="flex flex-col items-center">
                              <div className={`w-8 h-8 rounded-full ${cfg.bg} flex items-center justify-center shrink-0`}>
                                <EvIcon className={`w-3.5 h-3.5 ${cfg.color}`} />
                              </div>
                              {idx < timeline.length - 1 && <div className="w-0.5 flex-1 bg-slate-200 my-1" />}
                            </div>
                            <div className="pb-4 pt-1 flex-1 min-w-0">
                              <p className={`text-sm font-semibold ${cfg.color}`}>{ev.event_label}</p>
                              {ev.event_detail && (
                                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{ev.event_detail}</p>
                              )}
                              <div className="flex items-center gap-2 mt-1 text-xs text-slate-400">
                                <span>{fmtFull(ev.created_at)}</span>
                                {ev.actor_name && <span>· {ev.actor_name}</span>}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ── DECISION TAB ── */}
              {panelTab === 'decision' && (
                <div className="p-6 space-y-5">
                  {selectedDispute.director_decision ? (
                    /* Already decided */
                    <div className={`rounded-xl border p-5 ${finalDecisionConfig[selectedDispute.director_decision].bg} ${finalDecisionConfig[selectedDispute.director_decision].border}`}>
                      <div className="flex items-center gap-2 mb-3">
                        <Crown className={`w-5 h-5 ${finalDecisionConfig[selectedDispute.director_decision].color}`} />
                        <h3 className={`text-base font-bold ${finalDecisionConfig[selectedDispute.director_decision].color}`}>
                          {finalDecisionConfig[selectedDispute.director_decision].label}
                        </h3>
                        {selectedDispute.appeal_outcome_binding && (
                          <span className="ml-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-100 text-violet-700 border border-violet-200">
                            <Lock className="w-3 h-3" />
                            Décision contraignante
                          </span>
                        )}
                      </div>
                      {selectedDispute.director_rationale && (
                        <p className="text-sm text-slate-700 mb-3">{selectedDispute.director_rationale}</p>
                      )}
                      {selectedDispute.director_decided_at && (
                        <p className="text-xs text-slate-400">
                          Rendue le {fmtFull(selectedDispute.director_decided_at)}
                        </p>
                      )}
                      {selectedDispute.parties_notified && (
                        <div className="mt-3 flex items-center gap-2 text-xs text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
                          <Bell className="w-3.5 h-3.5" />
                          Parties notifiées le {selectedDispute.parties_notified_at ? fmt(selectedDispute.parties_notified_at) : '—'}
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Decision form */
                    <div className="space-y-5">
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                        <p className="text-xs text-amber-700">
                          La décision rendue ici est <strong>finale et officielle</strong>. Elle peut être marquée comme contraignante, ce qui empêchera toute modification ultérieure du résultat du bracket.
                        </p>
                      </div>

                      {/* Decision buttons */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-2">Décision finale <span className="text-red-500">*</span></label>
                        <div className="grid grid-cols-3 gap-3">
                          {(Object.entries(finalDecisionConfig) as [FinalDecision, typeof finalDecisionConfig[FinalDecision]][]).map(([key, cfg]) => (
                            <button
                              key={key}
                              onClick={() => setForm(f => ({ ...f, decision: key }))}
                              className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 transition-all text-sm font-semibold ${
                                form.decision === key
                                  ? `${cfg.bg} ${cfg.color} ${cfg.border} shadow-sm`
                                  : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              {key === 'upheld' ? <Check className="w-5 h-5" /> : key === 'dismissed' ? <Ban className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                              {cfg.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Rationale */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                          Justification officielle <span className="text-red-500">*</span>
                        </label>
                        <textarea
                          rows={4}
                          value={form.rationale}
                          onChange={e => setForm(f => ({ ...f, rationale: e.target.value }))}
                          placeholder="Rédigez la justification officielle de votre décision finale…"
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                        />
                      </div>

                      {/* Binding toggle */}
                      <div className="flex items-center gap-3 p-3 bg-violet-50 border border-violet-200 rounded-xl">
                        <button
                          onClick={() => setForm(f => ({ ...f, mark_binding: !f.mark_binding }))}
                          className={`relative w-10 h-5 rounded-full transition-colors ${form.mark_binding ? 'bg-violet-600' : 'bg-slate-300'}`}
                        >
                          <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.mark_binding ? 'translate-x-5' : 'translate-x-0.5'}`} />
                        </button>
                        <div>
                          <p className="text-sm font-semibold text-violet-800 flex items-center gap-1.5">
                            {form.mark_binding ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            Décision contraignante
                          </p>
                          <p className="text-xs text-violet-600">La décision sera définitive et liera l'état du bracket.</p>
                        </div>
                      </div>

                      {/* Score / bracket update (only if upheld and linked) */}
                      {form.decision === 'upheld' && (linkedScore || linkedBracketMatch) && (
                        <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.update_score}
                              onChange={e => setForm(f => ({ ...f, update_score: e.target.checked }))}
                              className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                            />
                            <span className="text-sm font-medium text-slate-700">Mettre à jour le score et le bracket</span>
                          </label>
                          {form.update_score && (
                            <div className="grid grid-cols-2 gap-3 pt-2">
                              {linkedScore && (
                                <>
                                  <div>
                                    <label className="block text-xs text-slate-500 mb-1">Nouveau score Rouge</label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={form.new_red_score}
                                      onChange={e => setForm(f => ({ ...f, new_red_score: e.target.value }))}
                                      className="w-full px-3 py-2 text-sm border border-red-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400"
                                      placeholder={String(linkedScore.red_total_score)}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs text-slate-500 mb-1">Nouveau score Bleu</label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={form.new_blue_score}
                                      onChange={e => setForm(f => ({ ...f, new_blue_score: e.target.value }))}
                                      className="w-full px-3 py-2 text-sm border border-blue-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
                                      placeholder={String(linkedScore.blue_total_score)}
                                    />
                                  </div>
                                </>
                              )}
                              <div className="col-span-2">
                                <label className="block text-xs text-slate-500 mb-1">Nouveau vainqueur (bracket)</label>
                                <div className="relative">
                                  <select
                                    value={form.new_winner}
                                    onChange={e => setForm(f => ({ ...f, new_winner: e.target.value as 'red' | 'blue' | 'draw' | '' }))}
                                    className="appearance-none w-full pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                                  >
                                    <option value="">Inchangé</option>
                                    <option value="red">Rouge</option>
                                    <option value="blue">Bleu</option>
                                    <option value="draw">Match nul</option>
                                  </select>
                                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Panel footer */}
            {panelTab === 'decision' && !selectedDispute.director_decision && (
              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
                <button
                  onClick={closePanel}
                  className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={submitDecision}
                  disabled={saving || !form.decision || !form.rationale.trim()}
                  className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                >
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
                  Valider la décision finale
                </button>
              </div>
            )}

            {panelTab === 'decision' && selectedDispute.director_decision && !selectedDispute.parties_notified && (
              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
                <button onClick={closePanel} className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                  Fermer
                </button>
                <button
                  onClick={() => { notifyParties(selectedDispute); closePanel(); }}
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Notifier toutes les parties
                </button>
              </div>
            )}

            {(panelTab !== 'decision') && (
              <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  {(selectedDispute.appeal_evidence_files || []).length} preuve(s) · {timeline.length} événement(s) timeline
                </p>
                <button onClick={closePanel} className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                  Fermer
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
