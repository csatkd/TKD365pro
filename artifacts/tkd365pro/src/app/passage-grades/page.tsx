'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  Award, Plus, CheckCircle2, XCircle, Clock, Search,
  ChevronDown, X, Eye, Shield, Users, Calendar,
  ThumbsUp, ThumbsDown, AlertCircle, Filter, Star,
  BookOpen, Layers, RefreshCw, Save, Loader2, TrendingUp,
  FileText, BarChart2
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import EventFilesSection from '@/components/EventFilesSection';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import {
  canAccessGradePassagePage,
  GRADE_PASSAGE_GUARD_ROLES,
  getGradePassagePermissions,
  getGradePassageRoleLabel,
  isOfficialGradePassageStaff,
  type GradePassageRoleLabel,
} from '@/lib/gradePassageAccess';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltCategory = 'couleur' | 'noire';
type ExamResult = 'reçu' | 'ajourné' | 'absent' | 'en attente';
type ApprovalStatus = 'approuvé' | 'en révision' | 'rejeté' | 'soumis';

interface GradePassage {
  id: string;
  candidateName: string;
  licenseNo: string;
  club: string;
  ligue: string;
  currentBelt: string;
  targetBelt: string;
  beltCategory: BeltCategory;
  examDate: string;
  examResult: ExamResult;
  approvalStatus: ApprovalStatus;
  coach: string;
  age: number;
  notes: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string;
  linkedSessionTitle?: string | null;
  createdAt: string;
}

interface BeltLevel {
  id: string;
  label: string;
  category: BeltCategory;
  color: string;
  bg: string;
  border: string;
  dan?: number;
}

// ─── Belt Levels ──────────────────────────────────────────────────────────────

const beltLevels: BeltLevel[] = [
  { id: 'blanche', label: 'Blanche', category: 'couleur', color: 'text-navy-600', bg: 'bg-white', border: 'border-navy-300' },
  { id: 'jaune', label: 'Jaune', category: 'couleur', color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-300' },
  { id: 'orange', label: 'Orange', category: 'couleur', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300' },
  { id: 'verte', label: 'Verte', category: 'couleur', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-300' },
  { id: 'bleue', label: 'Bleue', category: 'couleur', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-300' },
  { id: 'rouge', label: 'Rouge', category: 'couleur', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-300' },
  { id: '1dan', label: '1er Dan', category: 'noire', color: 'text-gray-100', bg: 'bg-gray-800', border: 'border-gray-900', dan: 1 },
  { id: '2dan', label: '2e Dan', category: 'noire', color: 'text-gray-100', bg: 'bg-gray-800', border: 'border-gray-900', dan: 2 },
  { id: '3dan', label: '3e Dan', category: 'noire', color: 'text-gray-100', bg: 'bg-gray-800', border: 'border-gray-900', dan: 3 },
  { id: '4dan', label: '4e Dan', category: 'noire', color: 'text-gray-100', bg: 'bg-gray-800', border: 'border-gray-900', dan: 4 },
  { id: '5dan', label: '5e Dan', category: 'noire', color: 'text-yellow-300', bg: 'bg-gray-900', border: 'border-yellow-500', dan: 5 },
  { id: '6dan', label: '6e Dan', category: 'noire', color: 'text-yellow-300', bg: 'bg-gray-900', border: 'border-yellow-500', dan: 6 },
];

const getBelt = (id: string) => beltLevels.find((b) => b.id === id) ?? beltLevels[0];

// ─── Config ───────────────────────────────────────────────────────────────────

const resultConfig: Record<ExamResult, { icon: React.ElementType; color: string; bg: string; border: string; label: string }> = {
  'reçu':       { icon: CheckCircle2, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200', label: 'Reçu' },
  'ajourné':    { icon: XCircle,      color: 'text-red-700',   bg: 'bg-red-50',   border: 'border-red-200',   label: 'Ajourné' },
  'absent':     { icon: XCircle,      color: 'text-slate-700', bg: 'bg-slate-50', border: 'border-slate-200', label: 'Absent' },
  'en attente': { icon: Clock,        color: 'text-blue-700',  bg: 'bg-blue-50',  border: 'border-blue-200',  label: 'En attente' },
};

const approvalConfig: Record<ApprovalStatus, { color: string; bg: string; border: string; label: string }> = {
  'approuvé':    { color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200',  label: 'Approuvé' },
  'en révision': { color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-200', label: 'En révision' },
  'rejeté':      { color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    label: 'Rejeté' },
  'soumis':      { color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200',   label: 'Soumis' },
};

const BELT_CATEGORIES: { key: BeltCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'Toutes' },
  { key: 'couleur', label: 'Ceintures de couleurs' },
  { key: 'noire', label: 'Ceintures noires' },
];
const RESULTS: { key: ExamResult | 'all'; label: string }[] = [
  { key: 'all', label: 'Tous résultats' },
  { key: 'reçu', label: 'Reçu' },
  { key: 'ajourné', label: 'Ajourné' },
  { key: 'absent', label: 'Absent' },
  { key: 'en attente', label: 'En attente' },
];
const APPROVALS: { key: ApprovalStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'Tous statuts' },
  { key: 'soumis', label: 'Soumis' },
  { key: 'en révision', label: 'En révision' },
  { key: 'approuvé', label: 'Approuvé' },
  { key: 'rejeté', label: 'Rejeté' },
];

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ beltId, size = 'sm' }: { beltId: string; size?: 'xs' | 'sm' }) {
  const belt = getBelt(beltId);
  const px = size === 'xs' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-600 border ${px} ${belt.bg} ${belt.color} ${belt.border}`}>
      {belt.category === 'noire' && belt.dan && (
        <span className="flex gap-0.5">
          {Array.from({ length: Math.min(belt.dan, 3) }).map((_, i) => (
            <Star key={i} size={8} className="fill-current" />
          ))}
        </span>
      )}
      {belt.label}
    </span>
  );
}

// ─── Candidate Detail Modal ───────────────────────────────────────────────────

interface ModalProps {
  passage: GradePassage;
  role: GradePassageRoleLabel;
  onClose: () => void;
  onApprove: (id: string) => Promise<void>;
  onReject: (id: string, reason: string) => Promise<void>;
  onRecordResult: (id: string, result: ExamResult) => Promise<void>;
}

function CandidateModal({ passage, role, onClose, onApprove, onReject, onRecordResult }: ModalProps) {
  const { isSuperAdmin } = useAuth();
  const perms = getGradePassagePermissions(
    ({ Fédération: 'federation', Ligue: 'ligue', Club: 'club', Coach: 'coach', Arbitre: 'arbitre', Maître: 'maitre' } as const)[role],
    isSuperAdmin,
  );
  const result = resultConfig[passage.examResult];
  const approval = approvalConfig[passage.approvalStatus];
  const ResultIcon = result.icon;
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'info' | 'result' | 'files'>('info');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleApprove = async () => {
    setSaving(true);
    await onApprove(passage.id);
    setSaving(false);
    onClose();
  };

  const handleReject = async () => {
    if (!showRejectInput) { setShowRejectInput(true); return; }
    if (!rejectReason.trim()) {
      setFieldErrors({ rejectionReason: 'Le motif de rejet est obligatoire.' });
      return;
    }
    setSaving(true);
    await onReject(passage.id, rejectReason);
    setSaving(false);
    onClose();
  };

  const handleRecordResult = async (res: ExamResult) => {
    setSaving(true);
    await onRecordResult(passage.id, res);
    setSaving(false);
  };

  const inputClass = (field: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:border-primary-400 transition-all ${
      fieldErrors[field] ? 'border-red-400 focus:ring-red-100 bg-red-50' : 'border-navy-200 focus:ring-primary-300'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100 bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100">
              <Award size={18} className="text-primary-600" />
            </div>
            <div>
              <h2 className="text-base font-700 text-navy-800">{passage.candidateName}</h2>
              <p className="text-xs text-navy-400">{passage.licenseNo}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-navy-100 shrink-0">
          {[
            { key: 'info', label: 'Informations', icon: FileText },
            { key: 'result', label: 'Résultat & Approbation', icon: BarChart2 },
            { key: 'files', label: 'Documents', icon: BookOpen },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key as typeof activeTab)}
              className={`flex items-center gap-1.5 px-4 py-3 text-xs font-600 border-b-2 transition-all ${
                activeTab === key
                  ? 'border-primary-500 text-primary-600' :'border-transparent text-navy-500 hover:text-navy-700'
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-5">
          {activeTab === 'info' && (
            <>
              {/* Belt progression */}
              <div className="flex items-center gap-3 p-4 rounded-xl bg-navy-50 border border-navy-100">
                <div className="text-center">
                  <p className="text-xs text-navy-400 mb-1.5">Ceinture actuelle</p>
                  <BeltBadge beltId={passage.currentBelt} />
                </div>
                <div className="flex-1 flex items-center justify-center">
                  <div className="flex items-center gap-1">
                    <div className="w-8 h-0.5 bg-navy-200" />
                    <TrendingUp size={16} className="text-primary-500" />
                    <div className="w-8 h-0.5 bg-navy-200" />
                  </div>
                </div>
                <div className="text-center">
                  <p className="text-xs text-navy-400 mb-1.5">Ceinture visée</p>
                  <BeltBadge beltId={passage.targetBelt} />
                </div>
              </div>

              {/* Info grid */}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="flex items-start gap-2">
                  <Users size={14} className="text-navy-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-navy-400">Club</p>
                    <p className="font-600 text-navy-700">{passage.club}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Layers size={14} className="text-navy-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-navy-400">Ligue</p>
                    <p className="font-600 text-navy-700">{passage.ligue}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Calendar size={14} className="text-navy-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-navy-400">Date d'examen</p>
                    <p className="font-600 text-navy-700">{passage.examDate}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Shield size={14} className="text-navy-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-navy-400">Coach / Maître</p>
                    <p className="font-600 text-navy-700">{passage.coach}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Users size={14} className="text-navy-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-navy-400">Âge</p>
                    <p className="font-600 text-navy-700">{passage.age} ans</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Award size={14} className="text-navy-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-navy-400">Catégorie</p>
                    <p className="font-600 text-navy-700">{passage.beltCategory === 'noire' ? 'Ceinture noire' : 'Ceinture de couleur'}</p>
                  </div>
                </div>
              </div>

              {/* Notes */}
              {passage.notes && (
                <div className="p-3 rounded-xl bg-yellow-50 border border-yellow-200 flex items-start gap-2.5">
                  <AlertCircle size={14} className="text-yellow-600 mt-0.5 shrink-0" />
                  <p className="text-xs text-yellow-800">{passage.notes}</p>
                </div>
              )}
            </>
          )}

          {activeTab === 'result' && (
            <>
              {/* Current statuses */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 border ${result.bg} ${result.color} ${result.border}`}>
                  <ResultIcon size={12} /> {result.label}
                </span>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 border ${approval.bg} ${approval.color} ${approval.border}`}>
                  {approval.label}
                </span>
              </div>

              {/* Record exam result */}
              {passage.linkedSessionTitle ? (
                <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-800">
                  Cette demande est liée à la session « {passage.linkedSessionTitle} ». Son résultat sera enregistré lors de la publication officielle.
                </div>
              ) : perms.canRecordResult && (
                <div className="p-4 rounded-xl bg-navy-50 border border-navy-100">
                  <p className="text-xs font-700 text-navy-600 mb-3 flex items-center gap-1.5">
                    <BarChart2 size={13} /> Enregistrer le résultat d'examen
                  </p>
                  <div className="flex items-center gap-2">
                    {(['reçu', 'ajourné', 'absent', 'en attente'] as ExamResult[]).map((res) => {
                      const cfg = resultConfig[res];
                      const Icon = cfg.icon;
                      return (
                        <button
                          key={res}
                          onClick={() => handleRecordResult(res)}
                          disabled={saving || passage.examResult === res}
                          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-600 border transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${
                            passage.examResult === res
                              ? `${cfg.bg} ${cfg.color} ${cfg.border}`
                              : 'bg-white text-navy-600 border-navy-200 hover:border-primary-300'
                          }`}
                        >
                          <Icon size={12} /> {cfg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Approval workflow */}
              {(perms.canApprove || perms.canReject) && passage.approvalStatus !== 'approuvé' && passage.approvalStatus !== 'rejeté' && (
                <div className="p-4 rounded-xl bg-primary-50 border border-primary-100">
                  <p className="text-xs font-600 text-primary-700 mb-3 flex items-center gap-1.5">
                    <BookOpen size={13} /> Workflow d'approbation — {perms.approvalLabel}
                  </p>
                  {showRejectInput && (
                    <div className="mb-3">
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Motif de rejet</label>
                      <textarea
                        value={rejectReason}
                        onChange={(e) => {
                          setRejectReason(e.target.value);
                          setFieldErrors((previous) => ({ ...previous, rejectionReason: '' }));
                        }}
                        placeholder="Indiquer le motif du rejet..."
                        rows={2}
                        className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400 transition-all resize-none"
                      />
                      {fieldErrors.rejectionReason && (
                        <p className="text-xs text-red-600 mt-1">{fieldErrors.rejectionReason}</p>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    {perms.canApprove && (
                      <button
                        onClick={handleApprove}
                        disabled={saving}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-green-600 text-white text-sm font-600 hover:bg-green-700 transition-all active:scale-95 disabled:opacity-60"
                      >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <ThumbsUp size={14} />} Approuver
                      </button>
                    )}
                    {perms.canReject && (
                      <button
                        onClick={handleReject}
                        disabled={saving}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-all active:scale-95 disabled:opacity-60"
                      >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <ThumbsDown size={14} />}
                        {showRejectInput ? 'Confirmer le rejet' : 'Rejeter'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Rejection reason display */}
              {passage.approvalStatus === 'rejeté' && passage.rejectionReason && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5">
                  <XCircle size={14} className="text-red-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-600 text-red-700 mb-0.5">Motif de rejet</p>
                    <p className="text-xs text-red-700">{passage.rejectionReason}</p>
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'files' && (
            <EventFilesSection
              eventType="grade"
              eventId={passage.id}
              eventName={`Passage de grade — ${passage.candidateName}`}
              canUpload={perms.canEdit || perms.canCreate}
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-navy-100 flex justify-end bg-navy-50/40 shrink-0">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-all">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Create Modal ─────────────────────────────────────────────────────────────

interface CreateModalProps {
  onClose: () => void;
  onCreated: () => void;
  isClubSubmission: boolean;
  clubId: string | null;
}

interface ClubAthleteOption {
  id: string;
  name: string;
  license_no: string;
  club_id: string | null;
  belt: string | null;
  age: number | null;
  coach: string | null;
  ligue: string | null;
}

function CreatePassageModal({ onClose, onCreated, isClubSubmission, clubId }: CreateModalProps) {
  const [form, setForm] = useState({
    athleteId: '',
    candidateName: '',
    licenseNo: '',
    club: '',
    ligue: '',
    currentBelt: 'rouge',
    targetBelt: isClubSubmission ? '' : '1dan',
    examDate: '',
    coach: '',
    age: '',
    notes: '',
  });
  const [clubAthletes, setClubAthletes] = useState<ClubAthleteOption[]>([]);
  const [athletesLoading, setAthletesLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isClubSubmission) return;
    if (!clubId) {
      setError('Ce compte n’est associé à aucun club. Contactez l’administrateur.');
      setClubAthletes([]);
      return;
    }

    let cancelled = false;
    setAthletesLoading(true);
    const loadClubAthletes = async () => {
      try {
        const { data, error: athletesError } = await createClient()
          .from('athletes')
          .select('id, name, license_no, club_id, belt, age, coach, ligue')
          .eq('club_id', clubId)
          .eq('status', 'actif')
          .order('name', { ascending: true });
        if (cancelled) return;
        if (athletesError) {
          setError(`Impossible de charger les athlètes du club : ${athletesError.message}`);
          setClubAthletes([]);
        } else {
          setClubAthletes((data ?? []) as ClubAthleteOption[]);
          setError(data?.length ? '' : 'Aucun athlète actif n’est rattaché à ce club.');
        }
      } catch (loadError: any) {
        if (!cancelled) setError(loadError?.message ?? 'Impossible de charger les athlètes du club.');
      } finally {
        if (!cancelled) setAthletesLoading(false);
      }
    };
    void loadClubAthletes();

    return () => {
      cancelled = true;
    };
  }, [isClubSubmission, clubId]);

  const handleSubmit = async () => {
    const errs: Record<string, string> = {};
    if (isClubSubmission) {
      if (!form.athleteId) errs.athleteId = 'Sélectionnez un athlète de votre club.';
    } else {
      if (!form.candidateName.trim()) errs.candidateName = 'Le nom du candidat est obligatoire.';
      if (!form.licenseNo.trim()) errs.licenseNo = 'Le numéro de licence est obligatoire.';
    }
    if (!form.targetBelt) errs.targetBelt = 'Sélectionnez le grade demandé.';
    if (!form.examDate.trim()) errs.examDate = 'La date d\'examen est obligatoire.';
    if (!isClubSubmission && form.age && (isNaN(parseInt(form.age)) || parseInt(form.age) < 5 || parseInt(form.age) > 80)) {
      errs.age = 'L\'âge doit être entre 5 et 80 ans.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setError('Veuillez corriger les erreurs dans le formulaire.');
      return;
    }
    setFieldErrors({});
    setError('');
    setSaving(true);
    try {
      const supabase = createClient();
      if (isClubSubmission) {
        const { data: requestId, error: requestError } = await supabase.rpc('submit_grade_passage_request', {
          p_athlete_id: form.athleteId,
          p_target_belt: form.targetBelt,
          p_exam_date: form.examDate,
          p_notes: form.notes.trim(),
        });
        if (requestError) throw requestError;
        if (!requestId) throw new Error('La demande n’a pas été confirmée par Supabase.');
      } else {
        const { data: { user } } = await supabase.auth.getUser();
        const targetBeltObj = beltLevels.find((b) => b.id === form.targetBelt);
        const beltCategory = targetBeltObj?.category ?? 'couleur';
        const { error: insertError } = await supabase.from('grade_passages').insert({
          candidate_name: form.candidateName.trim(),
          license_no: form.licenseNo.trim(),
          club: form.club.trim(),
          ligue: form.ligue.trim(),
          current_belt: form.currentBelt,
          target_belt: form.targetBelt,
          belt_category: beltCategory,
          exam_date: form.examDate.trim(),
          coach: form.coach.trim(),
          age: parseInt(form.age) || 0,
          notes: form.notes.trim(),
          exam_result: 'en attente',
          created_by: user?.id ?? null,
        });
        if (insertError) throw insertError;
      }
      onCreated();
      onClose();
    } catch (e: any) {
      setError(e?.message ?? 'Erreur lors de la création');
      setSaving(false);
    }
  };

  const inputClass = (field: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:border-primary-400 transition-all ${
      fieldErrors[field] ? 'border-red-400 focus:ring-red-100 bg-red-50' : 'border-navy-200 focus:ring-primary-300'
    }`;
  const selectedClubAthlete = clubAthletes.find((athlete) => athlete.id === form.athleteId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100">
              <Plus size={18} className="text-primary-600" />
            </div>
            <div>
              <h2 className="text-base font-700 text-navy-800">
                {isClubSubmission ? 'Nouvelle demande de grade' : 'Nouveau passage de grade'}
              </h2>
              {isClubSubmission && <p className="text-xs text-navy-500">Choisissez un athlète déjà rattaché à votre club.</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
              <AlertCircle size={13} className="shrink-0" /> {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {isClubSubmission ? (
              <>
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">
                    Athlète du club <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.athleteId}
                    onChange={(event) => {
                      setForm((current) => ({ ...current, athleteId: event.target.value }));
                      setFieldErrors((previous) => ({ ...previous, athleteId: '' }));
                    }}
                    disabled={athletesLoading || !clubId || clubAthletes.length === 0}
                    className={`${inputClass('athleteId')} bg-white disabled:opacity-60`}
                  >
                    <option value="">
                      {athletesLoading ? 'Chargement des athlètes…' : 'Sélectionner un athlète'}
                    </option>
                    {clubAthletes.map((athlete) => (
                      <option key={athlete.id} value={athlete.id}>
                        {athlete.name} · {athlete.license_no}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.athleteId && <p className="text-xs text-red-600 mt-1">{fieldErrors.athleteId}</p>}
                </div>
                {selectedClubAthlete && (
                  <div className="col-span-2 rounded-xl border border-navy-100 bg-navy-50 p-3 text-xs text-navy-600">
                    <div className="flex flex-wrap gap-x-5 gap-y-1">
                      <span><strong>Licence :</strong> {selectedClubAthlete.license_no}</span>
                      <span><strong>Ceinture actuelle :</strong> {getBelt(selectedClubAthlete.belt ?? '').label}</span>
                      {selectedClubAthlete.age != null && <span><strong>Âge :</strong> {selectedClubAthlete.age} ans</span>}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom du candidat <span className="text-red-500">*</span></label>
                  <input type="text" value={form.candidateName}
                    onChange={(e) => { setForm({ ...form, candidateName: e.target.value }); setFieldErrors(fe => ({ ...fe, candidateName: '' })); }}
                    placeholder="Prénom Nom" className={inputClass('candidateName')} />
                  {fieldErrors.candidateName && <p className="text-xs text-red-600 mt-1">{fieldErrors.candidateName}</p>}
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">N° de licence <span className="text-red-500">*</span></label>
                  <input type="text" value={form.licenseNo}
                    onChange={(e) => { setForm({ ...form, licenseNo: e.target.value }); setFieldErrors(fe => ({ ...fe, licenseNo: '' })); }}
                    placeholder="TKD-XXXX-XXXX" className={inputClass('licenseNo')} />
                  {fieldErrors.licenseNo && <p className="text-xs text-red-600 mt-1">{fieldErrors.licenseNo}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                  <input type="text" value={form.club} onChange={(e) => setForm({ ...form, club: e.target.value })} placeholder="Nom du club" className={inputClass('club')} />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Ligue</label>
                  <input type="text" value={form.ligue} onChange={(e) => setForm({ ...form, ligue: e.target.value })} placeholder="Ligue" className={inputClass('ligue')} />
                </div>
              </>
            )}
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture actuelle</label>
              {isClubSubmission && selectedClubAthlete ? (
                <div className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 bg-navy-50 text-sm text-navy-700">
                  {getBelt(selectedClubAthlete.belt ?? '').label}
                </div>
              ) : isClubSubmission ? (
                <div className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 bg-navy-50 text-sm text-navy-400">
                  Sélectionnez d’abord un athlète
                </div>
              ) : (
                <div className="relative">
                  <select value={form.currentBelt} onChange={(e) => setForm({ ...form, currentBelt: e.target.value })} className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all">
                    {beltLevels.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture visée</label>
              <div className="relative">
                <select value={form.targetBelt} onChange={(e) => { setForm({ ...form, targetBelt: e.target.value }); setFieldErrors((previous) => ({ ...previous, targetBelt: '' })); }} className={`w-full appearance-none px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all ${fieldErrors.targetBelt ? 'border-red-400' : 'border-navy-200'}`}>
                  {isClubSubmission && <option value="">Choisir un grade</option>}
                  {beltLevels.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
              {fieldErrors.targetBelt && <p className="text-xs text-red-600 mt-1">{fieldErrors.targetBelt}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date d&apos;examen <span className="text-red-500">*</span></label>
              <input type={isClubSubmission ? 'date' : 'text'} value={form.examDate}
                onChange={(e) => { setForm({ ...form, examDate: e.target.value }); setFieldErrors(fe => ({ ...fe, examDate: '' })); }}
                placeholder="Ex: 15 Avr 2026" className={inputClass('examDate')} />
              {fieldErrors.examDate && <p className="text-xs text-red-600 mt-1">{fieldErrors.examDate}</p>}
            </div>
            {!isClubSubmission && <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge</label>
              <input type="number" value={form.age}
                onChange={(e) => { setForm({ ...form, age: e.target.value }); setFieldErrors(fe => ({ ...fe, age: '' })); }}
                placeholder="Âge" min={5} max={80} className={inputClass('age')} />
              {fieldErrors.age && <p className="text-xs text-red-600 mt-1">{fieldErrors.age}</p>}
            </div>}
            {!isClubSubmission && <div className="col-span-2">
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Coach / Maître</label>
              <input type="text" value={form.coach} onChange={(e) => setForm({ ...form, coach: e.target.value })} placeholder="Nom du coach ou maître" className={inputClass('coach')} />
            </div>}
            <div className="col-span-2">
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes / Observations</label>
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Observations sur le candidat..." rows={2} className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all resize-none" />
            </div>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-3 bg-navy-50/40">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-all">Annuler</button>
          <button onClick={handleSubmit} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 disabled:opacity-60">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {isClubSubmission ? 'Soumettre la demande' : 'Soumettre'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PassageGradesPage() {
  const [beltFilter, setBeltFilter] = useState<BeltCategory | 'all'>('all');
  const [resultFilter, setResultFilter] = useState<ExamResult | 'all'>('all');
  const [approvalFilter, setApprovalFilter] = useState<ApprovalStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [passages, setPassages] = useState<GradePassage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedPassage, setSelectedPassage] = useState<GradePassage | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const { isSuperAdmin, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(GRADE_PASSAGE_GUARD_ROLES);
  const activeRole = getGradePassageRoleLabel(profile?.role, isSuperAdmin);
  const isOfficialStaff = isOfficialGradePassageStaff(profile?.role, isSuperAdmin);
  const hasGradePassageScope = isAuthorized && canAccessGradePassagePage({
    role: profile?.role,
    isActive: profile?.isActive === true,
    clubId: profile?.clubId,
    isSuperAdmin,
  });
  const perms = getGradePassagePermissions(profile?.role, isSuperAdmin);

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchPassages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from('grade_passages')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) {
        setError(fetchError.message);
        setPassages([]);
      } else {
        const gradePassageRows = data ?? [];
        const linkedSessionByPassage = new Map<string, string>();
        let relationshipWarning = '';
        const gradePassageIds = gradePassageRows.map((row: any) => row.id);
        if (isOfficialStaff && gradePassageIds.length > 0) {
          const { data: candidateLinks, error: linksError } = await supabase
            .from('exam_session_candidates')
            .select('grade_passage_id, session_id')
            .in('grade_passage_id', gradePassageIds);

          if (linksError) {
            relationshipWarning = 'Le lien avec les sessions sera visible après la mise à jour de la base.';
          } else if (candidateLinks?.length) {
            const sessionIds = [...new Set(candidateLinks.map((link: any) => link.session_id))];
            const { data: linkedSessions, error: sessionsError } = await supabase
              .from('exam_sessions')
              .select('id, title')
              .in('id', sessionIds);
            if (sessionsError) {
              relationshipWarning = 'Impossible de charger le nom de la session liée.';
            } else {
              const titles = new Map<string, string>(
                (linkedSessions ?? []).map((session: any) => [String(session.id), String(session.title)] as [string, string])
              );
              candidateLinks.forEach((link: any) => {
                const title = titles.get(String(link.session_id));
                if (title) linkedSessionByPassage.set(String(link.grade_passage_id), title);
              });
            }
          }
        }

        setError(relationshipWarning);
        setPassages(gradePassageRows.map((row: any) => ({
          id: row.id,
          candidateName: row.candidate_name,
          licenseNo: row.license_no,
          club: row.club,
          ligue: row.ligue,
          currentBelt: row.current_belt,
          targetBelt: row.target_belt,
          beltCategory: row.belt_category,
          examDate: row.exam_date,
          examResult: row.exam_result,
          approvalStatus: row.rejected_at
            ? 'rejeté'
            : row.approved_at
              ? 'approuvé'
              : ['approuvé', 'en révision', 'rejeté', 'soumis'].includes(row.approval_status)
                ? row.approval_status
                : 'soumis',
          coach: row.coach,
          age: row.age,
          notes: row.notes ?? '',
          approvedBy: row.approved_by,
          approvedAt: row.approved_at,
          rejectedBy: row.rejected_by,
          rejectedAt: row.rejected_at,
          rejectionReason: row.rejection_reason ?? '',
          linkedSessionTitle: linkedSessionByPassage.get(row.id) ?? null,
          createdAt: row.created_at,
        })));
      }
    } catch (e: any) {
      setError(e?.message ?? 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [isOfficialStaff]);

  useEffect(() => {
    if (hasGradePassageScope) fetchPassages();
  }, [fetchPassages, hasGradePassageScope]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  const handleApprove = async (id: string) => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const approvedAt = new Date().toISOString();
    const { error } = await supabase
      .from('grade_passages')
      .update({
        approved_by: user?.id ?? null,
        approved_at: approvedAt,
        rejected_at: null,
        rejected_by: null,
      })
      .eq('id', id);
    if (!error) {
      setPassages((prev) => prev.map((p) => p.id === id ? {
        ...p,
        approvalStatus: 'approuvé' as ApprovalStatus,
        approvedAt,
        rejectedAt: null,
      } : p));
      if (selectedPassage?.id === id) setSelectedPassage((prev) => prev ? {
        ...prev,
        approvalStatus: 'approuvé',
        approvedAt,
        rejectedAt: null,
      } : prev);
    }
  };

  const handleReject = async (id: string, reason: string) => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('grade_passages')
      .update({
        rejected_by: user?.id ?? null,
        rejected_at: new Date().toISOString(),
        rejection_reason: reason,
      })
      .eq('id', id);
    if (!error) {
      const rejectedAt = new Date().toISOString();
      setPassages((prev) => prev.map((p) => p.id === id ? {
        ...p,
        approvalStatus: 'rejeté' as ApprovalStatus,
        rejectionReason: reason,
        rejectedAt,
      } : p));
      if (selectedPassage?.id === id) setSelectedPassage((prev) => prev ? {
        ...prev,
        approvalStatus: 'rejeté',
        rejectionReason: reason,
        rejectedAt,
      } : prev);
    }
  };

  const handleRecordResult = async (id: string, result: ExamResult) => {
    if (passages.some(passage => passage.id === id && passage.linkedSessionTitle)) return;
    const supabase = createClient();
    const { error } = await supabase
      .from('grade_passages')
      .update({ exam_result: result })
      .eq('id', id);
    if (!error) {
      setPassages((prev) => prev.map((p) => p.id === id ? { ...p, examResult: result } : p));
      if (selectedPassage?.id === id) setSelectedPassage((prev) => prev ? { ...prev, examResult: result } : prev);
    }
  };

  // ─── Filtering ───────────────────────────────────────────────────────────────

  const filtered = passages.filter((p) => {
    const matchBelt = beltFilter === 'all' || p.beltCategory === beltFilter;
    const matchResult = resultFilter === 'all' || p.examResult === resultFilter;
    const matchApproval = approvalFilter === 'all' || p.approvalStatus === approvalFilter;
    const matchSearch = !search ||
      p.candidateName.toLowerCase().includes(search.toLowerCase()) ||
      p.club.toLowerCase().includes(search.toLowerCase()) ||
      p.licenseNo.toLowerCase().includes(search.toLowerCase()) ||
      p.ligue.toLowerCase().includes(search.toLowerCase());
    return matchBelt && matchResult && matchApproval && matchSearch;
  });

  // ─── Stats ───────────────────────────────────────────────────────────────────

  const total = passages.length;
  const recus = passages.filter((p) => p.examResult === 'reçu').length;
  const enAttente = passages.filter((p) => p.examResult === 'en attente').length;
  const approuves = passages.filter((p) => p.approvalStatus === 'approuvé').length;
  const noires = passages.filter((p) => p.beltCategory === 'noire').length;
  const enRevision = passages.filter((p) => p.approvalStatus === 'en révision' || p.approvalStatus === 'soumis').length;

  if (guardLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-navy-50/30">
        <div className="flex items-center gap-3 text-sm text-navy-500">
          <Loader2 size={18} className="animate-spin text-primary-500" />
          Vérification des droits…
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-navy-50/30 px-4">
        <p className="rounded-xl border border-navy-200 bg-white p-5 text-sm text-navy-600">
          Votre compte ne peut pas consulter les demandes de grade.
        </p>
      </div>
    );
  }

  if (!hasGradePassageScope) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-navy-50/30 px-4">
        <p className="max-w-lg rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
          Votre compte club ou coach doit être rattaché à un club actif pour accéder aux demandes de ses athlètes.
          Contactez l’administrateur si ce rattachement est manquant.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 rounded-xl bg-primary-100">
                <Award size={20} className="text-primary-600" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Gestion des Passages de Grade</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11">Workflow d'approbation, suivi des ceintures et enregistrement des résultats d'examen</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isOfficialStaff && (
              <a
                href="/exam-sessions"
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-primary-200 bg-primary-50 text-sm font-600 text-primary-700 hover:bg-primary-100 transition-all"
              >
                <Calendar size={15} /> Sessions d’examen
              </a>
            )}
            <button
              onClick={fetchPassages}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-all disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
            {perms.canCreate && (
              <button
                onClick={() => setShowCreate(true)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
              >
                <Plus size={16} /> Nouveau passage
              </button>
            )}
          </div>
        </div>

        <div className="mb-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-navy-200 bg-white px-3.5 py-1.5 text-xs font-600 text-navy-600">
            <Shield size={13} className="text-primary-500" /> Espace : {activeRole}
          </span>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-6">
          {[
            { label: 'Total', value: total, icon: Users, color: 'text-navy-600', bg: 'bg-navy-100' },
            { label: 'Reçus', value: recus, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-100' },
            { label: 'En attente', value: enAttente, icon: Clock, color: 'text-blue-600', bg: 'bg-blue-100' },
            { label: 'Approuvés', value: approuves, icon: ThumbsUp, color: 'text-emerald-600', bg: 'bg-emerald-100' },
            { label: 'À réviser', value: enRevision, icon: AlertCircle, color: 'text-yellow-600', bg: 'bg-yellow-100' },
            { label: 'Ceintures noires', value: noires, icon: Star, color: 'text-primary-600', bg: 'bg-primary-100' },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow-sm flex items-center gap-3">
                <div className={`p-2 rounded-xl ${stat.bg} shrink-0`}>
                  <Icon size={16} className={stat.color} />
                </div>
                <div>
                  <p className="text-xl font-800 text-navy-900 tabular-nums">{stat.value}</p>
                  <p className="text-xs text-navy-500 leading-tight">{stat.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Belt Category Tabs */}
        <div className="flex items-center gap-1 mb-4 bg-white rounded-xl border border-navy-100 p-1 w-fit card-shadow-sm">
          {BELT_CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setBeltFilter(cat.key)}
              className={`px-4 py-2 rounded-lg text-sm font-600 transition-all ${
                beltFilter === cat.key ? 'bg-primary-600 text-white' : 'text-navy-600 hover:bg-navy-50'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Filters Row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-6">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Candidat, club, ligue, licence..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
            />
          </div>

          <div className="relative">
            <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value as ExamResult | 'all')}
              className="appearance-none pl-8 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
            >
              {RESULTS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
          </div>

          <div className="relative">
            <Shield size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            <select
              value={approvalFilter}
              onChange={(e) => setApprovalFilter(e.target.value as ApprovalStatus | 'all')}
              className="appearance-none pl-8 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
            >
              {APPROVALS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
          </div>

          <p className="text-sm text-navy-400 ml-auto">{filtered.length} candidat{filtered.length !== 1 ? 's' : ''}</p>
        </div>

        {/* Belt Legend */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 mb-6 card-shadow-sm">
          <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Niveaux de ceintures</p>
          <div className="flex flex-wrap gap-2">
            {(beltFilter === 'all' || beltFilter === 'couleur') && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-navy-400 font-600 mr-1">Couleurs :</span>
                {beltLevels.filter((b) => b.category === 'couleur').map((b) => (
                  <BeltBadge key={b.id} beltId={b.id} size="xs" />
                ))}
              </div>
            )}
            {beltFilter === 'all' && <div className="w-px h-5 bg-navy-200 mx-1" />}
            {(beltFilter === 'all' || beltFilter === 'noire') && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-navy-400 font-600 mr-1">Noires :</span>
                {beltLevels.filter((b) => b.category === 'noire').map((b) => (
                  <BeltBadge key={b.id} beltId={b.id} size="xs" />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-sm text-red-700">
            <AlertCircle size={15} className="shrink-0" /> {error}
          </div>
        )}

        {/* Candidates Table */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
          {/* Table header */}
          <div className="hidden lg:grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-navy-100 bg-navy-50/60">
            {['Candidat', 'Club / Ligue', 'Progression', "Date d'examen", 'Résultat', 'Approbation', ''].map((h) => (
              <p key={h} className="text-xs font-700 text-navy-500 uppercase tracking-wider">{h}</p>
            ))}
          </div>

          {/* Loading */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16">
              <Loader2 size={32} className="text-primary-400 animate-spin mb-3" />
              <p className="text-sm text-navy-400">Chargement des passages de grade...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="p-4 rounded-2xl bg-navy-50 mb-4">
                <Award size={32} className="text-navy-300" />
              </div>
              <p className="text-navy-500 font-600 mb-1">Aucun candidat trouvé</p>
              <p className="text-sm text-navy-400">Modifiez vos filtres ou ajoutez un nouveau passage de grade</p>
            </div>
          ) : (
            <div className="divide-y divide-navy-50">
              {filtered.map((passage) => {
                const result = resultConfig[passage.examResult];
                const approval = approvalConfig[passage.approvalStatus];
                const ResultIcon = result.icon;
                const canAct = (perms.canApprove || perms.canReject) && passage.approvalStatus !== 'approuvé' && passage.approvalStatus !== 'rejeté';

                return (
                  <div key={passage.id} className="px-5 py-4 hover:bg-navy-50/40 transition-colors">
                    {/* Mobile layout */}
                    <div className="lg:hidden space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-700 text-navy-800 text-sm">{passage.candidateName}</p>
                          <p className="text-xs text-navy-400">{passage.licenseNo} · {passage.club}</p>
                          {passage.linkedSessionTitle && <p className="text-[10px] text-indigo-600 mt-1">Session liée : {passage.linkedSessionTitle}</p>}
                        </div>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${result.bg} ${result.color} ${result.border}`}>
                          <ResultIcon size={10} /> {result.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <BeltBadge beltId={passage.currentBelt} size="xs" />
                        <span className="text-navy-300 text-xs">→</span>
                        <BeltBadge beltId={passage.targetBelt} size="xs" />
                        <span className="text-xs text-navy-400 ml-auto">{passage.examDate}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${approval.bg} ${approval.color} ${approval.border}`}>
                          {approval.label}
                        </span>
                        <div className="flex items-center gap-1 ml-auto">
                          <button onClick={() => setSelectedPassage(passage)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors" title="Voir détails">
                            <Eye size={14} />
                          </button>
                          {canAct && perms.canApprove && (
                            <button onClick={() => handleApprove(passage.id)} className="p-1.5 rounded-lg hover:bg-green-100 text-green-600 transition-colors" title="Approuver">
                              <ThumbsUp size={14} />
                            </button>
                          )}
                          {canAct && perms.canReject && (
                            <button onClick={() => setSelectedPassage(passage)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-600 transition-colors" title="Rejeter (via détails)">
                              <ThumbsDown size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Desktop layout */}
                    <div className="hidden lg:grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr_1fr_auto] gap-4 items-center">
                      <div>
                        <p className="font-700 text-navy-800 text-sm">{passage.candidateName}</p>
                        <p className="text-xs text-navy-400">{passage.licenseNo}</p>
                        {passage.linkedSessionTitle && <p className="text-[10px] text-indigo-600 mt-1">Session liée : {passage.linkedSessionTitle}</p>}
                      </div>
                      <div>
                        <p className="text-sm text-navy-700 font-500">{passage.club}</p>
                        <p className="text-xs text-navy-400">{passage.ligue}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <BeltBadge beltId={passage.currentBelt} size="xs" />
                        <span className="text-navy-300 text-xs">→</span>
                        <BeltBadge beltId={passage.targetBelt} size="xs" />
                      </div>
                      <div className="flex items-center gap-1.5 text-sm text-navy-600">
                        <Calendar size={13} className="text-navy-400 shrink-0" />
                        {passage.examDate}
                      </div>
                      <div>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${result.bg} ${result.color} ${result.border}`}>
                          <ResultIcon size={11} /> {result.label}
                        </span>
                      </div>
                      <div>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${approval.bg} ${approval.color} ${approval.border}`}>
                          {approval.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button onClick={() => setSelectedPassage(passage)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors" title="Voir détails">
                          <Eye size={15} />
                        </button>
                        {canAct && perms.canApprove && (
                          <button onClick={() => handleApprove(passage.id)} className="p-1.5 rounded-lg hover:bg-green-100 text-green-600 transition-colors" title="Approuver">
                            <ThumbsUp size={15} />
                          </button>
                        )}
                        {canAct && perms.canReject && (
                          <button onClick={() => setSelectedPassage(passage)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-600 transition-colors" title="Rejeter (via détails)">
                            <ThumbsDown size={15} />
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

        {/* Role permissions info */}
        <div className="mt-6 p-4 bg-white rounded-2xl border border-navy-100 card-shadow-sm">
          <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Permissions — {activeRole}</p>
          <div className="flex flex-wrap gap-2">
            {[
              { label: 'Soumettre', active: perms.canCreate },
              { label: 'Approuver', active: perms.canApprove },
              { label: 'Rejeter', active: perms.canReject },
              { label: 'Modifier', active: perms.canEdit },
              { label: 'Enregistrer résultat', active: perms.canRecordResult },
              { label: 'Consulter', active: perms.canView },
            ].map((p) => (
              <span key={p.label} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 border ${p.active ? 'bg-green-50 text-green-700 border-green-200' : 'bg-navy-50 text-navy-400 border-navy-200 opacity-60'}`}>
                {p.active ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {p.label}
              </span>
            ))}
            <span className="ml-auto text-xs text-navy-400 italic">{perms.approvalLabel}</span>
          </div>
        </div>
      </main>

      {/* Modals */}
      {selectedPassage && (
        <CandidateModal
          passage={selectedPassage}
          role={activeRole}
          onClose={() => setSelectedPassage(null)}
          onApprove={handleApprove}
          onReject={handleReject}
          onRecordResult={handleRecordResult}
        />
      )}
      {showCreate && (
        <CreatePassageModal
          onClose={() => setShowCreate(false)}
          onCreated={fetchPassages}
          isClubSubmission={profile?.role === 'club' || profile?.role === 'coach'}
          clubId={profile?.clubId ?? null}
        />
      )}
    </div>
  );
}
