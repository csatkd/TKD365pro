'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import {
  Plus, Search, CheckCircle2, XCircle, Clock, AlertTriangle, Users, Calendar,
  MapPin, Shield, Award, ClipboardList, Pencil, Trash2, Send, PlayCircle,
  RefreshCw, UserPlus, X, Check, Info, BarChart2, ShieldCheck, ShieldAlert,
  RotateCcw, ChevronDown, ChevronUp, Eye, AlertCircle,
} from 'lucide-react';
import {
  validateEligibility,
  computeEligibilitySummary,
  BELT_PROGRESSION,
  MIN_MONTHS_BY_TARGET_BELT,
  MIN_AGE_BY_DAN,
  type EligibilityCheckResult,
  type EligibilitySummary,
} from '@/lib/tkdEligibility';

// ─── Types ────────────────────────────────────────────────────────────────────

type WorkflowStatus =
  | 'brouillon' | 'en_attente_approbation' | 'approuvée' | 'rejetée' | 'en_cours' | 'terminée' | 'annulée';

type EligibilityStatus = 'éligible' | 'inéligible' | 'en_attente_vérification';

interface ExamSession {
  id: string;
  title: string;
  description: string | null;
  exam_date: string;
  exam_time: string | null;
  location: string | null;
  target_belt_id: string;
  belt_category: string;
  min_age: number | null;
  max_age: number | null;
  max_candidates: number;
  min_months_since_last_exam: number;
  workflow_status: WorkflowStatus;
  scoring_open: boolean;
  notes: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  candidate_count?: number;
}

interface ExamCandidate {
  id: string;
  session_id: string;
  grade_passage_id: string | null;
  athlete_id: string | null;
  full_name: string;
  email: string | null;
  licence_no: string | null;
  club_name: string | null;
  current_belt: string;
  date_of_birth: string | null;
  age_at_exam: number | null;
  last_exam_date: string | null;
  months_since_last_exam: number | null;
  eligibility_status: EligibilityStatus;
  eligibility_notes: string | null;
  belt_progression_ok: boolean;
  time_since_exam_ok: boolean;
  age_ok: boolean;
  validated_at: string | null;
  override_eligibility: boolean;
  override_reason: string | null;
}

interface BeltConfig {
  belt_id: string;
  label: string;
  category: string;
  display_order: number;
  hex_color: string;
  text_hex: string;
}

interface NewSessionForm {
  title: string;
  description: string;
  exam_date: string;
  exam_time: string;
  location: string;
  target_belt_id: string;
  belt_category: string;
  min_age: string;
  max_age: string;
  max_candidates: string;
  min_months_since_last_exam: string;
  notes: string;
}

interface NewCandidateForm {
  grade_passage_id: string;
  full_name: string;
  email: string;
  licence_no: string;
  club_name: string;
  current_belt: string;
  date_of_birth: string;
  last_exam_date: string;
}

interface SessionCandidateCountRow {
  session_id: string;
}

interface CandidateCertificateRow {
  id: string;
  full_name: string;
  email: string | null;
  current_belt: string | null;
  licence_no: string | null;
  club_name: string | null;
  date_of_birth: string | null;
  eligibility_status: string | null;
}

interface ApprovedGradePassage {
  id: string;
  candidate_name: string;
  license_no: string;
  club: string;
  current_belt: string;
  target_belt: string;
  age: number | null;
}

const EMPTY_NEW_CANDIDATE: NewCandidateForm = {
  grade_passage_id: '',
  full_name: '',
  email: '',
  licence_no: '',
  club_name: '',
  current_belt: '',
  date_of_birth: '',
  last_exam_date: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<WorkflowStatus, { label: string; color: string; icon: React.ReactNode }> = {
  brouillon: { label: 'Brouillon', color: 'bg-slate-100 text-slate-600', icon: <Pencil size={12} /> },
  en_attente_approbation: { label: 'En attente', color: 'bg-amber-100 text-amber-700', icon: <Clock size={12} /> },
  approuvée: { label: 'Approuvée', color: 'bg-emerald-100 text-emerald-700', icon: <CheckCircle2 size={12} /> },
  rejetée: { label: 'Rejetée', color: 'bg-red-100 text-red-700', icon: <XCircle size={12} /> },
  en_cours: { label: 'En cours', color: 'bg-blue-100 text-blue-700', icon: <PlayCircle size={12} /> },
  terminée: { label: 'Terminée', color: 'bg-purple-100 text-purple-700', icon: <Award size={12} /> },
  annulée: { label: 'Annulée', color: 'bg-gray-100 text-gray-500', icon: <X size={12} /> },
};

const ELIGIBILITY_CONFIG: Record<EligibilityStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  éligible: { label: 'Éligible', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <CheckCircle2 size={14} className="text-emerald-500" /> },
  inéligible: { label: 'Inéligible', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: <XCircle size={14} className="text-red-500" /> },
  en_attente_vérification: { label: 'À vérifier', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: <AlertCircle size={14} className="text-amber-500" /> },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: WorkflowStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function EligibilityBadge({ status }: { status: EligibilityStatus }) {
  const cfg = ELIGIBILITY_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function CheckItem({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <div className="flex items-start gap-2">
      <div className={`mt-0.5 flex-shrink-0 w-4 h-4 rounded-full flex items-center justify-center ${ok ? 'bg-emerald-100' : 'bg-red-100'}`}>
        {ok
          ? <Check size={10} className="text-emerald-600" />
          : <X size={10} className="text-red-500" />}
      </div>
      <div>
        <span className={`text-xs font-medium ${ok ? 'text-slate-700' : 'text-red-600'}`}>{label}</span>
        {detail && <p className={`text-xs mt-0.5 ${ok ? 'text-slate-400' : 'text-red-400'}`}>{detail}</p>}
      </div>
    </div>
  );
}

function EligibilityRuleCard({ result }: { result: EligibilityCheckResult }) {
  return (
    <div className="space-y-2.5">
      <CheckItem
        ok={result.beltProgressionOk}
        label="Progression de ceinture"
        detail={result.beltProgressionDetail}
      />
      <CheckItem
        ok={result.timeOk}
        label={`Délai depuis dernier examen (min. ${result.requiredMonths} mois)`}
        detail={result.timeDetail}
      />
      <CheckItem
        ok={result.ageOk}
        label="Condition d'âge"
        detail={result.ageDetail}
      />
      {result.warnings.length > 0 && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 mt-1">
          <AlertTriangle size={12} className="text-amber-500 mt-0.5 flex-shrink-0" />
          <span className="text-xs text-amber-700">{result.warnings.join(' — ')}</span>
        </div>
      )}
    </div>
  );
}

function EligibilitySummaryBar({ summary }: { summary: EligibilitySummary }) {
  const eligiblePct = summary.total > 0 ? (summary.eligible / summary.total) * 100 : 0;
  const pendingPct = summary.total > 0 ? (summary.pendingVerification / summary.total) * 100 : 0;
  const ineligiblePct = summary.total > 0 ? (summary.ineligible / summary.total) * 100 : 0;

  return (
    <div className="space-y-2">
      <div className="flex h-3 rounded-full overflow-hidden bg-slate-100">
        {eligiblePct > 0 && (
          <div className="bg-emerald-500 transition-all" style={{ width: `${eligiblePct}%` }} title={`${summary.eligible} éligibles`} />
        )}
        {pendingPct > 0 && (
          <div className="bg-amber-400 transition-all" style={{ width: `${pendingPct}%` }} title={`${summary.pendingVerification} à vérifier`} />
        )}
        {ineligiblePct > 0 && (
          <div className="bg-red-400 transition-all" style={{ width: `${ineligiblePct}%` }} title={`${summary.ineligible} inéligibles`} />
        )}
      </div>
      <div className="flex items-center gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />{summary.eligible} éligibles</span>
        {summary.pendingVerification > 0 && (
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />{summary.pendingVerification} à vérifier</span>
        )}
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400 inline-block" />{summary.ineligible} inéligibles</span>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ExamSessionsPage() {
  useStaffGuard();
  const supabase = createClient();

  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [belts, setBelts] = useState<BeltConfig[]>([]);
  const [selectedSession, setSelectedSession] = useState<ExamSession | null>(null);
  const [candidates, setCandidates] = useState<ExamCandidate[]>([]);
  const [approvedGradePassages, setApprovedGradePassages] = useState<ApprovedGradePassage[]>([]);
  const [gradePassagesLoading, setGradePassagesLoading] = useState(false);
  const [gradePassagesError, setGradePassagesError] = useState('');
  const [loading, setLoading] = useState(true);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAddCandidateModal, setShowAddCandidateModal] = useState(false);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showEligibilityPanel, setShowEligibilityPanel] = useState(false);
  const [showOverrideModal, setShowOverrideModal] = useState<ExamCandidate | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [expandedCandidate, setExpandedCandidate] = useState<string | null>(null);
  const [approvalComment, setApprovalComment] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [newSession, setNewSession] = useState<NewSessionForm>({
    title: '', description: '', exam_date: '', exam_time: '',
    location: '', target_belt_id: '', belt_category: 'couleur',
    min_age: '', max_age: '', max_candidates: '30',
    min_months_since_last_exam: '3', notes: '',
  });

  const [newCandidate, setNewCandidate] = useState<NewCandidateForm>(EMPTY_NEW_CANDIDATE);

  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ─── Data fetching ──────────────────────────────────────────────────────────

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('exam_sessions')
      .select('*')
      .order('exam_date', { ascending: true });
    if (error) { showToast(error.message, 'error'); }
    else {
      const sessionRows = (data ?? []) as ExamSession[];
      const ids = sessionRows.map(s => s.id);
      if (ids.length > 0) {
        const { data: counts } = await supabase
          .from('exam_session_candidates')
          .select('session_id')
          .in('session_id', ids);
        const countMap: Record<string, number> = {};
        ((counts ?? []) as SessionCandidateCountRow[]).forEach(c => { countMap[c.session_id] = (countMap[c.session_id] || 0) + 1; });
        setSessions(sessionRows.map(s => ({ ...s, candidate_count: countMap[s.id] || 0 })));
      } else {
        setSessions(sessionRows);
      }
    }
    setLoading(false);
  }, [supabase]);

  const fetchBelts = useCallback(async () => {
    const { data } = await supabase
      .from('belt_config')
      .select('belt_id, label, category, display_order, hex_color, text_hex')
      .eq('is_active', true)
      .order('display_order');
    setBelts(data || []);
  }, [supabase]);

  const fetchCandidates = useCallback(async (sessionId: string) => {
    setCandidatesLoading(true);
    const { data, error } = await supabase
      .from('exam_session_candidates')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at');
    if (error) showToast(error.message, 'error');
    else setCandidates(data || []);
    setCandidatesLoading(false);
  }, [supabase]);

  const fetchApprovedGradePassages = useCallback(async () => {
    setGradePassagesLoading(true);
    setGradePassagesError('');
    const { data, error } = await supabase
      .from('grade_passages')
      .select('id, candidate_name, license_no, club, current_belt, target_belt, age')
      .not('approved_at', 'is', null)
      .is('rejected_at', null)
      .eq('exam_result', 'en attente')
      .order('created_at', { ascending: true });

    if (error) {
      setApprovedGradePassages([]);
      setGradePassagesError(error.message);
    } else {
      setApprovedGradePassages(data ?? []);
    }
    setGradePassagesLoading(false);
  }, [supabase]);

  const openAddCandidateModal = () => {
    setNewCandidate(EMPTY_NEW_CANDIDATE);
    setShowAddCandidateModal(true);
    fetchApprovedGradePassages();
  };

  useEffect(() => { fetchSessions(); fetchBelts(); }, [fetchSessions, fetchBelts]);

  useEffect(() => {
    if (selectedSession) fetchCandidates(selectedSession.id);
  }, [selectedSession, fetchCandidates]);

  // ─── Compute live eligibility using the service ─────────────────────────────

  const getLiveEligibility = (candidate: ExamCandidate | NewCandidateForm, session: ExamSession): EligibilityCheckResult => {
    return validateEligibility({
      currentBelt: candidate.current_belt,
      targetBelt: session.target_belt_id,
      dateOfBirth: candidate.date_of_birth || null,
      lastExamDate: candidate.last_exam_date || null,
      examDate: session.exam_date,
      minMonthsOverride: session.min_months_since_last_exam,
      minAgeOverride: session.min_age,
      maxAgeOverride: session.max_age,
    });
  };

  // ─── Batch re-validation ────────────────────────────────────────────────────

  const handleRevalidateAll = async () => {
    if (!selectedSession) return;
    setRevalidating(true);
    showToast('Revalidation en cours...', 'info');

    let updatedCount = 0;
    const updates = candidates
      .filter(c => !c.override_eligibility)
      .map(c => {
        const result = getLiveEligibility(c, selectedSession);
        return { id: c.id, result };
      });

    for (const { id, result } of updates) {
      const { error } = await supabase
        .from('exam_session_candidates')
        .update({
          belt_progression_ok: result.beltProgressionOk,
          time_since_exam_ok: result.timeOk,
          age_ok: result.ageOk,
          eligibility_status: result.eligibilityStatus,
          eligibility_notes: result.eligibilityNotes,
          months_since_last_exam: result.monthsSinceLastExam,
          age_at_exam: result.ageAtExam,
          validated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (!error) updatedCount++;
    }

    setRevalidating(false);
    showToast(`${updatedCount} candidat(s) revalidé(s) avec succès`);
    fetchCandidates(selectedSession.id);
  };

  // ─── Override eligibility ───────────────────────────────────────────────────

  const handleOverrideEligibility = async () => {
    if (!showOverrideModal || !overrideReason.trim()) {
      showToast('Motif de dérogation obligatoire', 'error'); return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    const newStatus = showOverrideModal.eligibility_status === 'inéligible' ? 'éligible' : 'inéligible';

    setSaving(true);
    const { error } = await supabase
      .from('exam_session_candidates')
      .update({
        override_eligibility: true,
        override_reason: overrideReason,
        eligibility_status: newStatus as EligibilityStatus,
        eligibility_notes: `Dérogation accordée : ${overrideReason}`,
        validated_at: new Date().toISOString(),
      })
      .eq('id', showOverrideModal.id);

    if (!error && selectedSession) {
      // Log audit
      await supabase.from('exam_eligibility_audit').insert({
        session_id: selectedSession.id,
        candidate_id: showOverrideModal.id,
        action: 'override_granted',
        performed_by: user?.id,
        old_status: showOverrideModal.eligibility_status,
        new_status: newStatus,
        details: { reason: overrideReason },
      }).select();
    }

    setSaving(false);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Dérogation enregistrée');
    setShowOverrideModal(null);
    setOverrideReason('');
    fetchCandidates(selectedSession!.id);
  };

  // ─── Actions ────────────────────────────────────────────────────────────────

  const handleCreateSession = async () => {
    if (!newSession.title || !newSession.exam_date || !newSession.target_belt_id) {
      showToast('Titre, date et ceinture cible sont obligatoires', 'error'); return;
    }
    setSaving(true);
    const { error } = await supabase.from('exam_sessions').insert({
      title: newSession.title,
      description: newSession.description || null,
      exam_date: newSession.exam_date,
      exam_time: newSession.exam_time || null,
      location: newSession.location || null,
      target_belt_id: newSession.target_belt_id,
      belt_category: newSession.belt_category,
      min_age: newSession.min_age ? parseInt(newSession.min_age) : null,
      max_age: newSession.max_age ? parseInt(newSession.max_age) : null,
      max_candidates: parseInt(newSession.max_candidates) || 30,
      min_months_since_last_exam: parseInt(newSession.min_months_since_last_exam) || 3,
      notes: newSession.notes || null,
      workflow_status: 'brouillon',
    });
    setSaving(false);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Session créée avec succès');
    setShowCreateModal(false);
    setNewSession({ title: '', description: '', exam_date: '', exam_time: '', location: '', target_belt_id: '', belt_category: 'couleur', min_age: '', max_age: '', max_candidates: '30', min_months_since_last_exam: '3', notes: '' });
    fetchSessions();
  };

  const handleAddCandidate = async () => {
    if (!selectedSession) return;
    if (!newCandidate.full_name || !newCandidate.current_belt) {
      showToast('Nom et ceinture actuelle sont obligatoires', 'error'); return;
    }
    if (selectedSession.max_candidates > 0 && candidates.length >= selectedSession.max_candidates) {
      showToast('La capacité maximale de cette session est atteinte', 'error'); return;
    }
    const normalizedLicense = newCandidate.licence_no.trim().toLocaleLowerCase();
    if (normalizedLicense && candidates.some(
      candidate => candidate.licence_no?.trim().toLocaleLowerCase() === normalizedLicense
    )) {
      showToast('Cet athlète est déjà inscrit à cette session', 'error'); return;
    }

    setSaving(true);
    if (newCandidate.grade_passage_id) {
      const { error } = await supabase.rpc('assign_grade_passage_to_exam_session', {
        p_session_id: selectedSession.id,
        p_grade_passage_id: newCandidate.grade_passage_id,
      });
      setSaving(false);
      if (error) { showToast(error.message, 'error'); return; }
      showToast('Demande approuvée ajoutée à la session');
      setShowAddCandidateModal(false);
      setNewCandidate(EMPTY_NEW_CANDIDATE);
      fetchCandidates(selectedSession.id);
      fetchSessions();
      fetchApprovedGradePassages();
      return;
    }

    const result = getLiveEligibility(newCandidate, selectedSession);
    const { error } = await supabase.from('exam_session_candidates').insert({
      session_id: selectedSession.id,
      full_name: newCandidate.full_name,
      email: newCandidate.email || null,
      licence_no: newCandidate.licence_no || null,
      club_name: newCandidate.club_name || null,
      current_belt: newCandidate.current_belt,
      date_of_birth: newCandidate.date_of_birth || null,
      age_at_exam: result.ageAtExam,
      last_exam_date: newCandidate.last_exam_date || null,
      months_since_last_exam: result.monthsSinceLastExam,
      eligibility_status: result.eligibilityStatus,
      eligibility_notes: result.eligibilityNotes,
      belt_progression_ok: result.beltProgressionOk,
      time_since_exam_ok: result.timeOk,
      age_ok: result.ageOk,
      validated_at: new Date().toISOString(),
    });
    setSaving(false);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Candidat ajouté — éligibilité validée selon les règles TKD');
    setShowAddCandidateModal(false);
    setNewCandidate(EMPTY_NEW_CANDIDATE);
    fetchCandidates(selectedSession.id);
    fetchSessions();
  };

  const handleSubmitForApproval = async (session: ExamSession) => {
    const ineligibleCount = candidates.filter(c => c.eligibility_status === 'inéligible' && !c.override_eligibility).length;
    if (ineligibleCount > 0) {
      const confirmed = window.confirm(`${ineligibleCount} candidat(s) inéligible(s) sans dérogation. Soumettre quand même ?`);
      if (!confirmed) return;
    }
    const { error } = await supabase
      .from('exam_sessions')
      .update({ workflow_status: 'en_attente_approbation' })
      .eq('id', session.id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Session soumise pour approbation');
    fetchSessions();
    if (selectedSession?.id === session.id) setSelectedSession({ ...session, workflow_status: 'en_attente_approbation' });
  };

  const handleApprove = async () => {
    if (!selectedSession) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('exam_sessions')
      .update({ workflow_status: 'approuvée', approved_by: user?.id, approved_at: new Date().toISOString() })
      .eq('id', selectedSession.id);
    if (!error) {
      await supabase.from('exam_session_approvals').insert({
        session_id: selectedSession.id,
        reviewer_id: user?.id,
        decision: 'approuvé',
        comment: approvalComment || null,
        reviewed_at: new Date().toISOString(),
      });

      // ── Auto-generate & email license + belt grade certificates ──────────
      try {
        // Fetch latest candidates for this session
        const { data: sessionCandidates } = await supabase
          .from('exam_session_candidates')
          .select('id, full_name, email, current_belt, licence_no, club_name, date_of_birth')
          .eq('session_id', selectedSession.id);

        const eligibleCandidates = ((sessionCandidates ?? []) as CandidateCertificateRow[]).filter(
          (c) => c.email && c.eligibility_status !== 'inéligible'
        );

        if (eligibleCandidates.length > 0) {
          // Fetch belt label
          const { data: beltData } = await supabase
            .from('belt_config')
            .select('label')
            .eq('belt_id', selectedSession.target_belt_id)
            .single();

          const targetBeltLabel = beltData?.label ?? selectedSession.belt_category;

          const certPayload = {
            sessionId: selectedSession.id,
            sessionTitle: selectedSession.title,
            examDate: selectedSession.exam_date,
            examTime: selectedSession.exam_time,
            location: selectedSession.location,
            targetBelt: targetBeltLabel,
            targetBeltId: selectedSession.target_belt_id,
            candidates: eligibleCandidates.map((c) => ({
              id: c.id,
              fullName: c.full_name,
              email: c.email,
              currentBelt: c.current_belt,
              licenceNo: c.licence_no,
              clubName: c.club_name,
              dateOfBirth: c.date_of_birth,
            })),
          };

          const certRes = await fetch('/api/email/exam-approval-certificates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(certPayload),
          });

          const certData = await certRes.json();
          if (certData.success) {
            showToast(
              `Session approuvée — ${certData.sent} certificat(s) envoyé(s) par email`,
              'success'
            );
          } else {
            showToast('Session approuvée — envoi des certificats échoué', 'info');
          }
        } else {
          showToast('Session approuvée — notation autorisée', 'success');
        }
      } catch {
        // Don't block approval if email sending fails
        showToast('Session approuvée — notation autorisée', 'success');
      }
    }
    setSaving(false);
    if (error) { showToast(error.message, 'error'); return; }
    setShowApprovalModal(false);
    setApprovalComment('');
    fetchSessions();
    setSelectedSession({ ...selectedSession, workflow_status: 'approuvée' });
  };

  const handleReject = async () => {
    if (!selectedSession || !rejectionReason.trim()) {
      showToast('Motif de rejet obligatoire', 'error'); return;
    }
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('exam_sessions')
      .update({ workflow_status: 'rejetée', rejection_reason: rejectionReason })
      .eq('id', selectedSession.id);
    if (!error) {
      await supabase.from('exam_session_approvals').insert({
        session_id: selectedSession.id,
        reviewer_id: user?.id,
        decision: 'rejeté',
        comment: rejectionReason,
        reviewed_at: new Date().toISOString(),
      });
    }
    setSaving(false);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Session rejetée');
    setShowApprovalModal(false);
    setRejectionReason('');
    fetchSessions();
    setSelectedSession({ ...selectedSession, workflow_status: 'rejetée', rejection_reason: rejectionReason });
  };

  const handleOpenScoring = async (session: ExamSession) => {
    const { error } = await supabase
      .from('exam_sessions')
      .update({ workflow_status: 'en_cours', scoring_open: true })
      .eq('id', session.id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Notation ouverte — les juges peuvent saisir les scores');
    fetchSessions();
    if (selectedSession?.id === session.id) setSelectedSession({ ...session, workflow_status: 'en_cours', scoring_open: true });
  };

  const handleRemoveCandidate = async (candidateId: string) => {
    const { error } = await supabase.from('exam_session_candidates').delete().eq('id', candidateId);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Candidat retiré');
    if (selectedSession) fetchCandidates(selectedSession.id);
    fetchSessions();
  };

  // ─── Computed values ────────────────────────────────────────────────────────

  const filteredSessions = sessions.filter(s => {
    const matchStatus = filterStatus === 'all' || s.workflow_status === filterStatus;
    const matchSearch = !searchQuery || s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.location?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchStatus && matchSearch;
  });

  const getBeltLabel = (beltId: string) => belts.find(b => b.belt_id === beltId)?.label || beltId;
  const getBeltColor = (beltId: string) => belts.find(b => b.belt_id === beltId)?.hex_color || '#e2e8f0';
  const getBeltTextColor = (beltId: string) => belts.find(b => b.belt_id === beltId)?.text_hex || '#1e293b';

  const eligibilitySummary: EligibilitySummary | null = selectedSession && candidates.length > 0
    ? computeEligibilitySummary(
        candidates.map(c => getLiveEligibility(c, selectedSession))
      )
    : null;
  const matchingApprovedGradePassages = selectedSession
    ? approvedGradePassages.filter(passage => passage.target_belt === selectedSession.target_belt_id)
    : [];
  const isLinkedGradePassage = Boolean(newCandidate.grade_passage_id);

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50 font-['DM_Sans',sans-serif]">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all ${
          toast.type === 'success' ? 'bg-emerald-600 text-white' :
          toast.type === 'info'? 'bg-indigo-600 text-white' : 'bg-red-600 text-white'
        }`}>
          {toast.type === 'success' ? <CheckCircle2 size={16} /> : toast.type === 'info' ? <Info size={16} /> : <XCircle size={16} />}
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <ClipboardList size={22} className="text-indigo-600" />
              Sessions d'Examen de Grade
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">Validation d'éligibilité TKD — progression ceinture, délai, âge</p>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} /> Nouvelle session
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 flex gap-6">
        {/* Left: Sessions list */}
        <div className="w-80 flex-shrink-0 space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Rechercher..."
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              <option value="all">Tous les statuts</option>
              {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="text-center py-8 text-slate-400 text-sm">Chargement...</div>
          ) : filteredSessions.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm">Aucune session trouvée</div>
          ) : (
            filteredSessions.map(session => (
              <button
                key={session.id}
                onClick={() => setSelectedSession(session)}
                className={`w-full text-left bg-white rounded-xl border p-3 transition-all hover:shadow-md ${selectedSession?.id === session.id ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-200'}`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <span className="text-sm font-semibold text-slate-800 leading-tight">{session.title}</span>
                  <StatusBadge status={session.workflow_status} />
                </div>
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border"
                    style={{ backgroundColor: getBeltColor(session.target_belt_id), color: getBeltTextColor(session.target_belt_id), borderColor: getBeltTextColor(session.target_belt_id) + '33' }}
                  >
                    {getBeltLabel(session.target_belt_id)}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><Calendar size={11} />{new Date(session.exam_date).toLocaleDateString('fr-FR')}</span>
                  <span className="flex items-center gap-1"><Users size={11} />{session.candidate_count || 0}/{session.max_candidates}</span>
                </div>
                {session.location && (
                  <div className="flex items-center gap-1 text-xs text-slate-400 mt-1">
                    <MapPin size={11} />{session.location}
                  </div>
                )}
              </button>
            ))
          )}
        </div>

        {/* Right: Session detail */}
        <div className="flex-1 min-w-0">
          {!selectedSession ? (
            <div className="bg-white rounded-2xl border border-slate-200 h-96 flex flex-col items-center justify-center text-slate-400">
              <ClipboardList size={40} className="mb-3 opacity-30" />
              <p className="text-sm">Sélectionnez une session pour voir les détails</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Session header */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-1">
                      <h2 className="text-lg font-bold text-slate-900">{selectedSession.title}</h2>
                      <StatusBadge status={selectedSession.workflow_status} />
                    </div>
                    {selectedSession.description && (
                      <p className="text-sm text-slate-500 mb-3">{selectedSession.description}</p>
                    )}
                    <div className="flex flex-wrap gap-4 text-sm text-slate-600">
                      <span className="flex items-center gap-1.5"><Calendar size={14} className="text-indigo-400" />{new Date(selectedSession.exam_date).toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}{selectedSession.exam_time && ` à ${selectedSession.exam_time}`}</span>
                      {selectedSession.location && <span className="flex items-center gap-1.5"><MapPin size={14} className="text-indigo-400" />{selectedSession.location}</span>}
                      <span className="flex items-center gap-1.5"><Users size={14} className="text-indigo-400" />{selectedSession.candidate_count || 0} / {selectedSession.max_candidates} candidats</span>
                      <span className="flex items-center gap-1.5"><Clock size={14} className="text-indigo-400" />Délai min. : {selectedSession.min_months_since_last_exam} mois</span>
                    </div>
                    {(selectedSession.min_age || selectedSession.max_age) ? (
                      <div className="mt-2 text-sm text-slate-500">
                        Âge : {selectedSession.min_age ?? '—'} – {selectedSession.max_age ?? '—'} ans
                      </div>
                    ) : null}
                    {selectedSession.rejection_reason && (
                      <div className="mt-3 flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">
                        <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                        <span><strong>Motif de rejet :</strong> {selectedSession.rejection_reason}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 flex-shrink-0">
                    {selectedSession.workflow_status === 'brouillon' && (
                      <button
                        onClick={() => handleSubmitForApproval(selectedSession)}
                        className="flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                      >
                        <Send size={14} /> Soumettre
                      </button>
                    )}
                    {selectedSession.workflow_status === 'en_attente_approbation' && (
                      <button
                        onClick={() => setShowApprovalModal(true)}
                        className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                      >
                        <Shield size={14} /> Décision
                      </button>
                    )}
                    {selectedSession.workflow_status === 'approuvée' && !selectedSession.scoring_open && (
                      <button
                        onClick={() => handleOpenScoring(selectedSession)}
                        className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                      >
                        <PlayCircle size={14} /> Ouvrir notation
                      </button>
                    )}
                    {selectedSession.scoring_open && (
                      <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 text-blue-700 px-3 py-2 rounded-lg text-sm font-medium">
                        <PlayCircle size={14} /> Notation en cours
                      </div>
                    )}
                    {['brouillon', 'en_attente_approbation', 'approuvée'].includes(selectedSession.workflow_status) && (
                      <button
                        onClick={openAddCandidateModal}
                        className="flex items-center gap-2 border border-slate-200 hover:bg-slate-50 text-slate-700 px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                      >
                        <UserPlus size={14} /> Ajouter candidat
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* ── Eligibility Validation Panel ─────────────────────────── */}
              {candidates.length > 0 && eligibilitySummary && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <button
                    onClick={() => setShowEligibilityPanel(p => !p)}
                    className="w-full px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck size={16} className="text-indigo-500" />
                      <span className="font-semibold text-slate-800 text-sm">Validation d'éligibilité TKD</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        eligibilitySummary.ineligible === 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {eligibilitySummary.eligibilityRate}% éligibles
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={e => { e.stopPropagation(); handleRevalidateAll(); }}
                        disabled={revalidating}
                        className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 border border-indigo-200 hover:border-indigo-400 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50"
                        title="Recalculer l'éligibilité de tous les candidats"
                      >
                        <RotateCcw size={12} className={revalidating ? 'animate-spin' : ''} />
                        Revalider tout
                      </button>
                      {showEligibilityPanel ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                    </div>
                  </button>

                  {showEligibilityPanel && (
                    <div className="border-t border-slate-100 px-5 py-4 space-y-4">
                      {/* Summary bar */}
                      <EligibilitySummaryBar summary={eligibilitySummary} />

                      {/* Criteria breakdown */}
                      <div className="grid grid-cols-3 gap-3">
                        <div className={`rounded-xl border p-3 text-center ${eligibilitySummary.beltProgressionFailures === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                          <div className={`text-xl font-bold ${eligibilitySummary.beltProgressionFailures === 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                            {eligibilitySummary.beltProgressionFailures}
                          </div>
                          <div className={`text-xs mt-0.5 ${eligibilitySummary.beltProgressionFailures === 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            Échec progression
                          </div>
                        </div>
                        <div className={`rounded-xl border p-3 text-center ${eligibilitySummary.timeFailures === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                          <div className={`text-xl font-bold ${eligibilitySummary.timeFailures === 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                            {eligibilitySummary.timeFailures}
                          </div>
                          <div className={`text-xs mt-0.5 ${eligibilitySummary.timeFailures === 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            Délai insuffisant
                          </div>
                        </div>
                        <div className={`rounded-xl border p-3 text-center ${eligibilitySummary.ageFailures === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                          <div className={`text-xl font-bold ${eligibilitySummary.ageFailures === 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                            {eligibilitySummary.ageFailures}
                          </div>
                          <div className={`text-xs mt-0.5 ${eligibilitySummary.ageFailures === 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            Condition d'âge
                          </div>
                        </div>
                      </div>

                      {/* TKD Rules Reference */}
                      <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center gap-2 mb-2">
                          <BarChart2 size={13} className="text-slate-500" />
                          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Règles TKD appliquées</span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                          <div className="text-xs text-slate-500">
                            <span className="font-medium text-slate-700">Ceinture cible :</span>{' '}
                            {getBeltLabel(selectedSession.target_belt_id)}
                          </div>
                          <div className="text-xs text-slate-500">
                            <span className="font-medium text-slate-700">Délai minimum :</span>{' '}
                            {selectedSession.min_months_since_last_exam} mois
                            {MIN_MONTHS_BY_TARGET_BELT[selectedSession.target_belt_id] && selectedSession.min_months_since_last_exam !== MIN_MONTHS_BY_TARGET_BELT[selectedSession.target_belt_id] && (
                              <span className="text-amber-500 ml-1">(standard : {MIN_MONTHS_BY_TARGET_BELT[selectedSession.target_belt_id]} mois)</span>
                            )}
                          </div>
                          {selectedSession.min_age && (
                            <div className="text-xs text-slate-500">
                              <span className="font-medium text-slate-700">Âge minimum :</span>{' '}
                              {selectedSession.min_age} ans
                              {MIN_AGE_BY_DAN[selectedSession.target_belt_id] && (
                                <span className="text-slate-400 ml-1">(Dan : {MIN_AGE_BY_DAN[selectedSession.target_belt_id]} ans)</span>
                              )}
                            </div>
                          )}
                          {selectedSession.max_age && (
                            <div className="text-xs text-slate-500">
                              <span className="font-medium text-slate-700">Âge maximum :</span>{' '}
                              {selectedSession.max_age} ans
                            </div>
                          )}
                          <div className="text-xs text-slate-500 col-span-2">
                            <span className="font-medium text-slate-700">Progression :</span>{' '}
                            {BELT_PROGRESSION.join(' → ')}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Candidates table */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
                    <Users size={15} className="text-indigo-500" /> Candidats sélectionnés
                  </h3>
                  <button onClick={() => fetchCandidates(selectedSession.id)} className="text-slate-400 hover:text-slate-600 transition-colors">
                    <RefreshCw size={14} />
                  </button>
                </div>
                {candidatesLoading ? (
                  <div className="text-center py-8 text-slate-400 text-sm">Chargement...</div>
                ) : candidates.length === 0 ? (
                  <div className="text-center py-10 text-slate-400">
                    <Users size={32} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Aucun candidat ajouté</p>
                    {['brouillon', 'en_attente_approbation', 'approuvée'].includes(selectedSession.workflow_status) && (
                      <button onClick={openAddCandidateModal} className="mt-3 text-indigo-600 hover:text-indigo-700 text-sm font-medium">
                        + Ajouter le premier candidat
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                          <th className="px-4 py-3 text-left font-medium">Candidat</th>
                          <th className="px-4 py-3 text-left font-medium">Ceinture</th>
                          <th className="px-4 py-3 text-left font-medium">Âge</th>
                          <th className="px-4 py-3 text-left font-medium">Délai</th>
                          <th className="px-4 py-3 text-left font-medium">Éligibilité</th>
                          <th className="px-4 py-3 text-left font-medium">Critères</th>
                          <th className="px-4 py-3 text-left font-medium"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {candidates.map(c => {
                          const liveResult = getLiveEligibility(c, selectedSession);
                          const isExpanded = expandedCandidate === c.id;
                          return (
                            <React.Fragment key={c.id}>
                              <tr className={`hover:bg-slate-50 transition-colors ${c.override_eligibility ? 'bg-amber-50/40' : ''}`}>
                                <td className="px-4 py-3">
                                  <div className="font-medium text-slate-800">{c.full_name}</div>
                                  {c.licence_no && <div className="text-xs text-slate-400">{c.licence_no}</div>}
                                  {c.club_name && <div className="text-xs text-slate-400">{c.club_name}</div>}
                                  {c.grade_passage_id && (
                                    <span className="inline-flex mt-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                                      Demande de grade liée
                                    </span>
                                  )}
                                  {c.override_eligibility && (
                                    <span className="inline-flex items-center gap-1 text-xs text-amber-600 mt-0.5">
                                      <ShieldAlert size={10} /> Dérogation
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border"
                                    style={{ backgroundColor: getBeltColor(c.current_belt), color: getBeltTextColor(c.current_belt), borderColor: getBeltTextColor(c.current_belt) + '33' }}
                                  >
                                    {getBeltLabel(c.current_belt)}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-slate-600 text-xs">{c.age_at_exam != null ? `${c.age_at_exam} ans` : '—'}</td>
                                <td className="px-4 py-3 text-slate-600 text-xs">
                                  {c.months_since_last_exam != null ? (
                                    <span className={c.time_since_exam_ok ? 'text-emerald-600' : 'text-red-500'}>
                                      {c.months_since_last_exam} mois
                                    </span>
                                  ) : '—'}
                                </td>
                                <td className="px-4 py-3">
                                  <EligibilityBadge status={c.eligibility_status} />
                                  {c.validated_at && (
                                    <div className="text-xs text-slate-400 mt-0.5">
                                      {new Date(c.validated_at).toLocaleDateString('fr-FR')}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-1.5">
                                    <div className={`w-5 h-5 rounded-full flex items-center justify-center ${c.belt_progression_ok ? 'bg-emerald-100' : 'bg-red-100'}`} title="Progression ceinture">
                                      {c.belt_progression_ok ? <Check size={10} className="text-emerald-600" /> : <X size={10} className="text-red-500" />}
                                    </div>
                                    <div className={`w-5 h-5 rounded-full flex items-center justify-center ${c.time_since_exam_ok ? 'bg-emerald-100' : 'bg-red-100'}`} title="Délai">
                                      {c.time_since_exam_ok ? <Check size={10} className="text-emerald-600" /> : <X size={10} className="text-red-500" />}
                                    </div>
                                    <div className={`w-5 h-5 rounded-full flex items-center justify-center ${c.age_ok ? 'bg-emerald-100' : 'bg-red-100'}`} title="Âge">
                                      {c.age_ok ? <Check size={10} className="text-emerald-600" /> : <X size={10} className="text-red-500" />}
                                    </div>
                                    <button
                                      onClick={() => setExpandedCandidate(isExpanded ? null : c.id)}
                                      className="ml-1 text-slate-400 hover:text-indigo-500 transition-colors"
                                      title="Détail éligibilité"
                                    >
                                      <Eye size={13} />
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-1">
                                    {['brouillon', 'en_attente_approbation'].includes(selectedSession.workflow_status) && !c.override_eligibility && c.eligibility_status !== 'éligible' && (
                                      <button
                                        onClick={() => { setShowOverrideModal(c); setOverrideReason(''); }}
                                        className="text-amber-400 hover:text-amber-600 transition-colors"
                                        title="Accorder une dérogation"
                                      >
                                        <ShieldAlert size={14} />
                                      </button>
                                    )}
                                    {['brouillon', 'en_attente_approbation'].includes(selectedSession.workflow_status) && !c.grade_passage_id && (
                                      <button
                                        onClick={() => handleRemoveCandidate(c.id)}
                                        className="text-slate-300 hover:text-red-500 transition-colors"
                                        title="Retirer"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                              {/* Expanded eligibility detail row */}
                              {isExpanded && (
                                <tr className="bg-indigo-50/50">
                                  <td colSpan={7} className="px-6 py-3">
                                    <div className="bg-white rounded-xl border border-indigo-100 p-4">
                                      <div className="flex items-center gap-2 mb-3">
                                        <ShieldCheck size={14} className="text-indigo-500" />
                                        <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Détail de la validation — {c.full_name}</span>
                                      </div>
                                      <EligibilityRuleCard result={liveResult} />
                                      {c.override_eligibility && c.override_reason && (
                                        <div className="mt-3 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                          <ShieldAlert size={12} className="text-amber-500 mt-0.5 flex-shrink-0" />
                                          <span className="text-xs text-amber-700"><strong>Dérogation :</strong> {c.override_reason}</span>
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ─── Create Session Modal ─────────────────────────────────────────── */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/40 z-40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Nouvelle session d'examen</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Titre *</label>
                <input value={newSession.title} onChange={e => setNewSession(p => ({ ...p, title: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="Ex: Examen Ceinture Verte — Benjamins" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
                <textarea value={newSession.description} onChange={e => setNewSession(p => ({ ...p, description: e.target.value }))} rows={2} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date *</label>
                  <input type="date" value={newSession.exam_date} onChange={e => setNewSession(p => ({ ...p, exam_date: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Heure</label>
                  <input type="time" value={newSession.exam_time} onChange={e => setNewSession(p => ({ ...p, exam_time: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Lieu</label>
                <input value={newSession.location} onChange={e => setNewSession(p => ({ ...p, location: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="Salle, dojo..." />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Ceinture cible *</label>
                  <select value={newSession.target_belt_id} onChange={e => { const b = belts.find(b => b.belt_id === e.target.value); setNewSession(p => ({ ...p, target_belt_id: e.target.value, belt_category: b?.category || 'couleur' })); }} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white">
                    <option value="">Sélectionner</option>
                    {belts.map(b => <option key={b.belt_id} value={b.belt_id}>{b.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Délai min. (mois)</label>
                  <input type="number" min={1} value={newSession.min_months_since_last_exam} onChange={e => setNewSession(p => ({ ...p, min_months_since_last_exam: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Âge min.</label>
                  <input type="number" min={0} value={newSession.min_age} onChange={e => setNewSession(p => ({ ...p, min_age: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="—" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Âge max.</label>
                  <input type="number" min={0} value={newSession.max_age} onChange={e => setNewSession(p => ({ ...p, max_age: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="—" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Max candidats</label>
                  <input type="number" min={1} value={newSession.max_candidates} onChange={e => setNewSession(p => ({ ...p, max_candidates: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <textarea value={newSession.notes} onChange={e => setNewSession(p => ({ ...p, notes: e.target.value }))} rows={2} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button onClick={() => setShowCreateModal(false)} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">Annuler</button>
              <button onClick={handleCreateSession} disabled={saving} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50">
                {saving ? 'Création...' : 'Créer la session'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Add Candidate Modal ──────────────────────────────────────────── */}
      {showAddCandidateModal && selectedSession && (
        <div className="fixed inset-0 bg-black/40 z-40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <UserPlus size={16} className="text-indigo-600" /> Ajouter un candidat
              </h3>
              <button onClick={() => setShowAddCandidateModal(false)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Demande de grade approuvée</label>
                <select
                  value={newCandidate.grade_passage_id}
                  onChange={e => {
                    const passage = matchingApprovedGradePassages.find(item => item.id === e.target.value);
                    setNewCandidate(passage ? {
                      grade_passage_id: passage.id,
                      full_name: passage.candidate_name,
                      email: '',
                      licence_no: passage.license_no,
                      club_name: passage.club,
                      current_belt: passage.current_belt,
                      date_of_birth: '',
                      last_exam_date: '',
                    } : EMPTY_NEW_CANDIDATE);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="">Saisie manuelle — sans demande liée</option>
                  {matchingApprovedGradePassages.map(passage => (
                    <option key={passage.id} value={passage.id}>
                      {passage.candidate_name} · {passage.license_no} · {passage.club}
                    </option>
                  ))}
                </select>
                {gradePassagesLoading && <p className="mt-1 text-xs text-slate-500">Chargement des demandes approuvées…</p>}
                {gradePassagesError && (
                  <p className="mt-1 text-xs text-red-600">Demandes indisponibles : {gradePassagesError}</p>
                )}
                {!gradePassagesLoading && !gradePassagesError && matchingApprovedGradePassages.length === 0 && (
                  <p className="mt-1 text-xs text-slate-500">Aucune demande approuvée en attente pour cette ceinture.</p>
                )}
              </div>
              {isLinkedGradePassage && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs text-emerald-800">
                  Cette demande sera reliée à l’athlète correspondant à son numéro de licence. La capacité et l’éligibilité seront vérifiées côté serveur.
                </div>
              )}
              <div className="bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 text-xs text-indigo-700 flex items-start gap-2">
                <Info size={13} className="mt-0.5 flex-shrink-0" />
                {isLinkedGradePassage
                  ? 'Les informations de la demande approuvée sont conservées. Le contrôle officiel utilise le dossier de licence.'
                  : "L'éligibilité est calculée automatiquement selon les règles TKD : progression de ceinture, délai depuis le dernier examen et conditions d'âge."}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nom complet *</label>
                  <input value={newCandidate.full_name} disabled={isLinkedGradePassage} onChange={e => setNewCandidate(p => ({ ...p, full_name: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input type="email" value={newCandidate.email} disabled={isLinkedGradePassage} onChange={e => setNewCandidate(p => ({ ...p, email: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">N° licence</label>
                  <input value={newCandidate.licence_no} disabled={isLinkedGradePassage} onChange={e => setNewCandidate(p => ({ ...p, licence_no: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Club</label>
                  <input value={newCandidate.club_name} disabled={isLinkedGradePassage} onChange={e => setNewCandidate(p => ({ ...p, club_name: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Ceinture actuelle *</label>
                  <select value={newCandidate.current_belt} disabled={isLinkedGradePassage} onChange={e => setNewCandidate(p => ({ ...p, current_belt: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white disabled:bg-slate-50">
                    <option value="">Sélectionner</option>
                    {belts.map(b => <option key={b.belt_id} value={b.belt_id}>{b.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date de naissance</label>
                  <input type="date" value={newCandidate.date_of_birth} disabled={isLinkedGradePassage} onChange={e => setNewCandidate(p => ({ ...p, date_of_birth: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date du dernier examen</label>
                  <input type="date" value={newCandidate.last_exam_date} disabled={isLinkedGradePassage} onChange={e => setNewCandidate(p => ({ ...p, last_exam_date: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50" />
                </div>
              </div>

              {/* Live eligibility preview */}
              {newCandidate.current_belt && !isLinkedGradePassage && (
                <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-2 mb-3">
                    <ShieldCheck size={13} className="text-indigo-500" />
                    <span className="text-xs font-semibold text-slate-600">Aperçu éligibilité en temps réel</span>
                  </div>
                  {(() => {
                    const result = validateEligibility({
                      currentBelt: newCandidate.current_belt,
                      targetBelt: selectedSession.target_belt_id,
                      dateOfBirth: newCandidate.date_of_birth || null,
                      lastExamDate: newCandidate.last_exam_date || null,
                      examDate: selectedSession.exam_date,
                      minMonthsOverride: selectedSession.min_months_since_last_exam,
                      minAgeOverride: selectedSession.min_age,
                      maxAgeOverride: selectedSession.max_age,
                    });
                    return (
                      <div className="space-y-1">
                        <EligibilityRuleCard result={result} />
                        <div className={`mt-3 flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold ${
                          result.eligibilityStatus === 'éligible' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' :
                          result.eligibilityStatus === 'en_attente_vérification'? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-red-50 border-red-200 text-red-700'
                        }`}>
                          {result.eligibilityStatus === 'éligible' ? <CheckCircle2 size={13} /> : result.eligibilityStatus === 'en_attente_vérification' ? <AlertCircle size={13} /> : <XCircle size={13} />}
                          {result.eligibilityStatus === 'éligible' ? 'Candidat éligible' : result.eligibilityStatus === 'en_attente_vérification' ? 'Vérification manuelle requise' : 'Candidat inéligible'}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button onClick={() => setShowAddCandidateModal(false)} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">Annuler</button>
              <button onClick={handleAddCandidate} disabled={saving} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50">
                {saving ? 'Ajout...' : 'Ajouter le candidat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Approval Modal ───────────────────────────────────────────────── */}
      {showApprovalModal && selectedSession && (
        <div className="fixed inset-0 bg-black/40 z-40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 flex items-center gap-2"><Shield size={16} className="text-indigo-600" /> Décision d'approbation</h3>
              <button onClick={() => setShowApprovalModal(false)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div className="bg-slate-50 rounded-lg p-3 text-sm text-slate-700">
                <strong>{selectedSession.title}</strong>
                <div className="text-xs text-slate-500 mt-1">
                  {candidates.length} candidat(s) — {candidates.filter(c => c.eligibility_status === 'éligible').length} éligible(s)
                  {candidates.filter(c => c.eligibility_status === 'inéligible' && !c.override_eligibility).length > 0 && (
                    <span className="text-red-500 ml-2">
                      · {candidates.filter(c => c.eligibility_status === 'inéligible' && !c.override_eligibility).length} inéligible(s) sans dérogation
                    </span>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Commentaire d'approbation</label>
                <textarea value={approvalComment} onChange={e => setApprovalComment(e.target.value)} rows={3} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" placeholder="Observations, conditions..." />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Motif de rejet (si applicable)</label>
                <textarea value={rejectionReason} onChange={e => setRejectionReason(e.target.value)} rows={2} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" placeholder="Obligatoire en cas de rejet..." />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button onClick={() => setShowApprovalModal(false)} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">Annuler</button>
              <button onClick={handleReject} disabled={saving} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2">
                <XCircle size={14} /> {saving ? '...' : 'Rejeter'}
              </button>
              <button onClick={handleApprove} disabled={saving} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2">
                <CheckCircle2 size={14} /> {saving ? '...' : 'Approuver'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Override Eligibility Modal ───────────────────────────────────── */}
      {showOverrideModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert size={16} className="text-amber-500" /> Dérogation d'éligibilité
              </h3>
              <button onClick={() => setShowOverrideModal(null)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
                <strong>{showOverrideModal.full_name}</strong> présente le statut <strong>{ELIGIBILITY_CONFIG[showOverrideModal.eligibility_status].label.toLowerCase()}</strong>.
                Une dérogation permet de l'autoriser à passer l'examen malgré les critères non remplis.
              </div>
              <div className="bg-slate-50 rounded-lg p-3 space-y-1.5">
                <EligibilityRuleCard result={getLiveEligibility(showOverrideModal, selectedSession!)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Motif de la dérogation *</label>
                <textarea
                  value={overrideReason}
                  onChange={e => setOverrideReason(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
                  placeholder="Ex: Décision du comité technique, cas exceptionnel..."
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button onClick={() => setShowOverrideModal(null)} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">Annuler</button>
              <button
                onClick={handleOverrideEligibility}
                disabled={saving || !overrideReason.trim()}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                <ShieldAlert size={14} /> {saving ? '...' : 'Accorder la dérogation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
