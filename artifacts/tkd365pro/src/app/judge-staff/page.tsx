'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, Plus, Search, X, Save, RefreshCw, Pencil, Trash2, AlertTriangle, CheckCircle2, Shield, Award, Calendar, MapPin, Mail, UserCheck, BadgeCheck } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface JudgeProfile {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  club_affiliation: string | null;
  ligue_region: string | null;
  judge_grade: string;
  specialization: string;
  license_number: string | null;
  license_expiry: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

interface JudgeCertification {
  id: string;
  judge_profile_id: string;
  certification_name: string;
  issuing_body: string;
  certification_level: string;
  issued_date: string;
  expiry_date: string | null;
  certificate_number: string | null;
  is_valid: boolean;
  document_url: string | null;
  notes: string | null;
  created_at: string;
}

interface JudgeAssignment {
  id: string;
  competition_id: string | null;
  judge_name: string;
  judge_role: string;
  tatami_number: number | null;
  session_label: string;
  assignment_status: string;
  conflict_flag: boolean;
  conflict_reason: string | null;
  notes: string | null;
  created_at: string;
}

interface JudgeConflict {
  id: string;
  judge_name: string;
  conflicting_athlete_name: string;
  conflict_type: string;
  conflict_description: string | null;
  competition_id: string | null;
  is_active: boolean;
  resolution_notes: string | null;
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
}

type ActiveTab = 'registration' | 'assignments' | 'certifications' | 'conflicts';

// ─── Constants ────────────────────────────────────────────────────────────────

const JUDGE_GRADES: Record<string, { label: string; color: string }> = {
  regional:      { label: 'Régional',        color: 'bg-sky-100 text-sky-700 border border-sky-200' },
  national:      { label: 'National',         color: 'bg-blue-100 text-blue-700 border border-blue-200' },
  international: { label: 'International',    color: 'bg-purple-100 text-purple-700 border border-purple-200' },
  wtf_certified: { label: 'WT Certifié',      color: 'bg-amber-100 text-amber-700 border border-amber-200' },
};

const SPECIALIZATIONS: Record<string, string> = {
  kyorugi: 'Kyorugi',
  poomsae: 'Poomsae',
  both:    'Kyorugi & Poomsae',
};

const JUDGE_ROLES: Record<string, string> = {
  juge_central:   'Juge Central',
  juge_lateral_1: 'Juge Latéral 1',
  juge_lateral_2: 'Juge Latéral 2',
  juge_poomsae:   'Juge Poomsae',
  superviseur:    'Superviseur',
};

const ASSIGNMENT_STATUS: Record<string, { label: string; color: string }> = {
  assigned:  { label: 'Assigné',  color: 'bg-blue-100 text-blue-700 border border-blue-200' },
  confirmed: { label: 'Confirmé', color: 'bg-green-100 text-green-700 border border-green-200' },
  active:    { label: 'En cours', color: 'bg-amber-100 text-amber-700 border border-amber-200' },
  completed: { label: 'Terminé',  color: 'bg-navy-100 text-navy-600 border border-navy-200' },
  cancelled: { label: 'Annulé',   color: 'bg-red-100 text-red-700 border border-red-200' },
};

const CERT_LEVELS: Record<string, { label: string; color: string }> = {
  club:          { label: 'Club',          color: 'bg-gray-100 text-gray-600 border border-gray-200' },
  regional:      { label: 'Régional',      color: 'bg-sky-100 text-sky-700 border border-sky-200' },
  national:      { label: 'National',      color: 'bg-blue-100 text-blue-700 border border-blue-200' },
  continental:   { label: 'Continental',   color: 'bg-purple-100 text-purple-700 border border-purple-200' },
  international: { label: 'International', color: 'bg-amber-100 text-amber-700 border border-amber-200' },
};

const CONFLICT_TYPES: Record<string, string> = {
  club:      'Club',
  family:    'Famille',
  personal:  'Personnel',
  financial: 'Financier',
  other:     'Autre',
};

const SESSIONS = [
  'Matin — Session 1',
  'Matin — Session 2',
  'Après-midi — Session 1',
  'Après-midi — Session 2',
  'Soirée',
];

const TATAMI_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isExpiringSoon(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const expiry = new Date(dateStr);
  const now = new Date();
  const diff = (expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diff > 0 && diff <= 90;
}

function isExpired(dateStr: string | null): boolean {
  if (!dateStr) return false;
  return new Date(dateStr) < new Date();
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function JudgeStaffPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('registration');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');

  // Judge profiles
  const [judges, setJudges] = useState<JudgeProfile[]>([]);
  const [loadingJudges, setLoadingJudges] = useState(false);
  const [judgeSearch, setJudgeSearch] = useState('');
  const [showJudgeModal, setShowJudgeModal] = useState(false);
  const [editingJudge, setEditingJudge] = useState<Partial<JudgeProfile> | null>(null);
  const [savingJudge, setSavingJudge] = useState(false);

  // Assignments
  const [assignments, setAssignments] = useState<JudgeAssignment[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Partial<JudgeAssignment> | null>(null);
  const [savingAssignment, setSavingAssignment] = useState(false);

  // Certifications
  const [certifications, setCertifications] = useState<JudgeCertification[]>([]);
  const [loadingCerts, setLoadingCerts] = useState(false);
  const [certSearch, setCertSearch] = useState('');
  const [showCertModal, setShowCertModal] = useState(false);
  const [editingCert, setEditingCert] = useState<Partial<JudgeCertification> | null>(null);
  const [savingCert, setSavingCert] = useState(false);
  const [selectedJudgeForCert, setSelectedJudgeForCert] = useState<string>('');

  // Conflicts
  const [conflicts, setConflicts] = useState<JudgeConflict[]>([]);
  const [loadingConflicts, setLoadingConflicts] = useState(false);
  const [showConflictModal, setShowConflictModal] = useState(false);
  const [editingConflict, setEditingConflict] = useState<Partial<JudgeConflict> | null>(null);
  const [savingConflict, setSavingConflict] = useState(false);

  // ─── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, date_start').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  // ─── Fetch judges ────────────────────────────────────────────────────────────
  const fetchJudges = useCallback(async () => {
    setLoadingJudges(true);
    const { data, error } = await supabase.from('judge_profiles').select('*').order('full_name');
    if (error) addToast({ type: 'error', message: error.message });
    else setJudges((data as JudgeProfile[]) || []);
    setLoadingJudges(false);
  }, []);

  // ─── Fetch assignments ───────────────────────────────────────────────────────
  const fetchAssignments = useCallback(async () => {
    setLoadingAssignments(true);
    let q = supabase.from('judge_assignments').select('*').order('created_at', { ascending: false });
    if (selectedComp) q = q.eq('competition_id', selectedComp);
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setAssignments((data as JudgeAssignment[]) || []);
    setLoadingAssignments(false);
  }, [selectedComp]);

  // ─── Fetch certifications ────────────────────────────────────────────────────
  const fetchCertifications = useCallback(async () => {
    setLoadingCerts(true);
    let q = supabase.from('judge_certifications').select('*').order('issued_date', { ascending: false });
    if (selectedJudgeForCert) q = q.eq('judge_profile_id', selectedJudgeForCert);
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setCertifications((data as JudgeCertification[]) || []);
    setLoadingCerts(false);
  }, [selectedJudgeForCert]);

  // ─── Fetch conflicts ─────────────────────────────────────────────────────────
  const fetchConflicts = useCallback(async () => {
    setLoadingConflicts(true);
    let q = supabase.from('judge_conflicts').select('*').order('created_at', { ascending: false });
    if (selectedComp) q = q.eq('competition_id', selectedComp);
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setConflicts((data as JudgeConflict[]) || []);
    setLoadingConflicts(false);
  }, [selectedComp]);

  useEffect(() => { fetchJudges(); }, [fetchJudges]);
  useEffect(() => { fetchAssignments(); }, [fetchAssignments]);
  useEffect(() => { fetchCertifications(); }, [fetchCertifications]);
  useEffect(() => { fetchConflicts(); }, [fetchConflicts]);

  // ─── Real-time ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel('judge-staff-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_profiles' }, () => fetchJudges())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_assignments' }, () => fetchAssignments())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_certifications' }, () => fetchCertifications())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_conflicts' }, () => fetchConflicts())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchJudges, fetchAssignments, fetchCertifications, fetchConflicts]);

  // ─── Save judge ──────────────────────────────────────────────────────────────
  const saveJudge = async () => {
    if (!editingJudge?.full_name?.trim()) {
      addToast({ type: 'error', message: 'Le nom complet est requis' });
      return;
    }
    setSavingJudge(true);
    const payload = {
      full_name: editingJudge.full_name.trim(),
      email: editingJudge.email || null,
      phone: editingJudge.phone || null,
      club_affiliation: editingJudge.club_affiliation || null,
      ligue_region: editingJudge.ligue_region || null,
      judge_grade: editingJudge.judge_grade || 'national',
      specialization: editingJudge.specialization || 'kyorugi',
      license_number: editingJudge.license_number || null,
      license_expiry: editingJudge.license_expiry || null,
      is_active: editingJudge.is_active !== false,
      notes: editingJudge.notes || null,
    };
    if (editingJudge.id) {
      const { error } = await supabase.from('judge_profiles').update(payload).eq('id', editingJudge.id);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Juge mis à jour' }); setShowJudgeModal(false); fetchJudges(); }
    } else {
      const { error } = await supabase.from('judge_profiles').insert(payload);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Juge enregistré' }); setShowJudgeModal(false); fetchJudges(); }
    }
    setSavingJudge(false);
  };

  // ─── Delete judge ────────────────────────────────────────────────────────────
  const deleteJudge = async (id: string) => {
    if (!confirm('Supprimer ce juge ?')) return;
    const { error } = await supabase.from('judge_profiles').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Juge supprimé' }); fetchJudges(); }
  };

  // ─── Save assignment ─────────────────────────────────────────────────────────
  const saveAssignment = async () => {
    if (!editingAssignment?.judge_name?.trim()) {
      addToast({ type: 'error', message: 'Le nom du juge est requis' });
      return;
    }
    setSavingAssignment(true);
    const payload = {
      competition_id: editingAssignment.competition_id || null,
      judge_name: editingAssignment.judge_name.trim(),
      judge_role: editingAssignment.judge_role || 'juge_lateral_1',
      tatami_number: editingAssignment.tatami_number || null,
      session_label: editingAssignment.session_label || '',
      assignment_status: editingAssignment.assignment_status || 'assigned',
      conflict_flag: editingAssignment.conflict_flag || false,
      conflict_reason: editingAssignment.conflict_reason || null,
      notes: editingAssignment.notes || null,
    };
    if (editingAssignment.id) {
      const { error } = await supabase.from('judge_assignments').update(payload).eq('id', editingAssignment.id);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Affectation mise à jour' }); setShowAssignModal(false); fetchAssignments(); }
    } else {
      const { error } = await supabase.from('judge_assignments').insert(payload);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Affectation créée' }); setShowAssignModal(false); fetchAssignments(); }
    }
    setSavingAssignment(false);
  };

  // ─── Save certification ──────────────────────────────────────────────────────
  const saveCert = async () => {
    if (!editingCert?.certification_name?.trim() || !editingCert?.judge_profile_id) {
      addToast({ type: 'error', message: 'Nom de certification et juge requis' });
      return;
    }
    setSavingCert(true);
    const payload = {
      judge_profile_id: editingCert.judge_profile_id,
      certification_name: editingCert.certification_name.trim(),
      issuing_body: editingCert.issuing_body || 'FITKD',
      certification_level: editingCert.certification_level || 'national',
      issued_date: editingCert.issued_date || new Date().toISOString().split('T')[0],
      expiry_date: editingCert.expiry_date || null,
      certificate_number: editingCert.certificate_number || null,
      is_valid: editingCert.is_valid !== false,
      document_url: editingCert.document_url || null,
      notes: editingCert.notes || null,
    };
    if (editingCert.id) {
      const { error } = await supabase.from('judge_certifications').update(payload).eq('id', editingCert.id);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Certification mise à jour' }); setShowCertModal(false); fetchCertifications(); }
    } else {
      const { error } = await supabase.from('judge_certifications').insert(payload);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Certification ajoutée' }); setShowCertModal(false); fetchCertifications(); }
    }
    setSavingCert(false);
  };

  // ─── Save conflict ───────────────────────────────────────────────────────────
  const saveConflict = async () => {
    if (!editingConflict?.judge_name?.trim() || !editingConflict?.conflicting_athlete_name?.trim()) {
      addToast({ type: 'error', message: 'Noms du juge et de l\'athlète requis' });
      return;
    }
    setSavingConflict(true);
    const payload = {
      judge_name: editingConflict.judge_name.trim(),
      conflicting_athlete_name: editingConflict.conflicting_athlete_name.trim(),
      conflict_type: editingConflict.conflict_type || 'club',
      conflict_description: editingConflict.conflict_description || null,
      competition_id: editingConflict.competition_id || null,
      is_active: editingConflict.is_active !== false,
      resolution_notes: editingConflict.resolution_notes || null,
    };
    if (editingConflict.id) {
      const { error } = await supabase.from('judge_conflicts').update(payload).eq('id', editingConflict.id);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Conflit mis à jour' }); setShowConflictModal(false); fetchConflicts(); }
    } else {
      const { error } = await supabase.from('judge_conflicts').insert(payload);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Conflit signalé' }); setShowConflictModal(false); fetchConflicts(); }
    }
    setSavingConflict(false);
  };

  // ─── Filtered lists ──────────────────────────────────────────────────────────
  const filteredJudges = judges.filter(j =>
    j.full_name.toLowerCase().includes(judgeSearch.toLowerCase()) ||
    (j.club_affiliation || '').toLowerCase().includes(judgeSearch.toLowerCase()) ||
    (j.ligue_region || '').toLowerCase().includes(judgeSearch.toLowerCase())
  );

  const filteredAssignments = assignments.filter(a =>
    a.judge_name.toLowerCase().includes(assignSearch.toLowerCase()) ||
    (a.session_label || '').toLowerCase().includes(assignSearch.toLowerCase())
  );

  const filteredCerts = certifications.filter(c =>
    c.certification_name.toLowerCase().includes(certSearch.toLowerCase()) ||
    (c.issuing_body || '').toLowerCase().includes(certSearch.toLowerCase())
  );

  // ─── KPI counts ──────────────────────────────────────────────────────────────
  const activeJudges = judges.filter(j => j.is_active).length;
  const intlJudges = judges.filter(j => j.judge_grade === 'international' || j.judge_grade === 'wtf_certified').length;
  const expiringCerts = certifications.filter(c => isExpiringSoon(c.expiry_date) && c.is_valid).length;
  const activeConflicts = conflicts.filter(c => c.is_active).length;

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shadow">
              <Users className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Gestion du Staff Juges</h1>
              <p className="text-sm text-gray-500">Enregistrement, affectations tatami, certifications et conflits d'intérêt — FITKD</p>
            </div>
          </div>
        </div>

        {/* ── KPI row ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Juges actifs', value: activeJudges, icon: UserCheck, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Niveau international', value: intlJudges, icon: Award, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Certifications expirant', value: expiringCerts, icon: BadgeCheck, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Conflits actifs', value: activeConflicts, icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3 shadow-sm">
              <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                <kpi.icon className={`w-5 h-5 ${kpi.color}`} />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{kpi.value}</p>
                <p className="text-xs text-gray-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="flex border-b border-gray-200 overflow-x-auto">
            {([
              { key: 'registration',   label: 'Enregistrement',   icon: Users },
              { key: 'assignments',    label: 'Affectations Tatami', icon: MapPin },
              { key: 'certifications', label: 'Certifications',    icon: Award },
              { key: 'conflicts',      label: 'Conflits d\'intérêt', icon: AlertTriangle },
            ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? 'border-primary-600 text-primary-700 bg-primary-50' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
                {tab.key === 'conflicts' && activeConflicts > 0 && (
                  <span className="ml-1 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5 leading-none">{activeConflicts}</span>
                )}
              </button>
            ))}
          </div>

          <div className="p-6">

            {/* ══════════════════════════════════════════════════════════════
                TAB 1 — JUDGE REGISTRATION
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'registration' && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      value={judgeSearch}
                      onChange={e => setJudgeSearch(e.target.value)}
                      placeholder="Rechercher un juge…"
                      className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button onClick={fetchJudges} className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-500">
                      <RefreshCw className={`w-4 h-4 ${loadingJudges ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      onClick={() => { setEditingJudge({ judge_grade: 'national', specialization: 'kyorugi', is_active: true }); setShowJudgeModal(true); }}
                      className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors"
                    >
                      <Plus className="w-4 h-4" /> Nouveau juge
                    </button>
                  </div>
                </div>

                {loadingJudges ? (
                  <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" /></div>
                ) : filteredJudges.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">
                    <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">Aucun juge enregistré</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredJudges.map(judge => (
                      <div key={judge.id} className="border border-gray-200 rounded-xl p-4 hover:shadow-md transition-shadow bg-white">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${judge.is_active ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-400'}`}>
                              {judge.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-semibold text-gray-900 text-sm">{judge.full_name}</p>
                              <p className="text-xs text-gray-500">{judge.license_number || 'Sans licence'}</p>
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <button onClick={() => { setEditingJudge(judge); setShowJudgeModal(true); }} className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => deleteJudge(judge.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 mb-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${JUDGE_GRADES[judge.judge_grade]?.color || 'bg-gray-100 text-gray-600'}`}>
                            {JUDGE_GRADES[judge.judge_grade]?.label || judge.judge_grade}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-navy-100 text-navy-700 border border-navy-200">
                            {SPECIALIZATIONS[judge.specialization] || judge.specialization}
                          </span>
                          {!judge.is_active && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 border border-red-200">Inactif</span>
                          )}
                        </div>

                        <div className="space-y-1 text-xs text-gray-500">
                          {judge.club_affiliation && (
                            <div className="flex items-center gap-1.5">
                              <Shield className="w-3 h-3 flex-shrink-0" />
                              <span>{judge.club_affiliation}</span>
                            </div>
                          )}
                          {judge.ligue_region && (
                            <div className="flex items-center gap-1.5">
                              <MapPin className="w-3 h-3 flex-shrink-0" />
                              <span>{judge.ligue_region}</span>
                            </div>
                          )}
                          {judge.email && (
                            <div className="flex items-center gap-1.5">
                              <Mail className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">{judge.email}</span>
                            </div>
                          )}
                          {judge.license_expiry && (
                            <div className={`flex items-center gap-1.5 ${isExpired(judge.license_expiry) ? 'text-red-500' : isExpiringSoon(judge.license_expiry) ? 'text-amber-500' : ''}`}>
                              <Calendar className="w-3 h-3 flex-shrink-0" />
                              <span>Licence expire : {formatDate(judge.license_expiry)}</span>
                              {isExpired(judge.license_expiry) && <span className="text-red-500 font-medium">(Expirée)</span>}
                              {isExpiringSoon(judge.license_expiry) && !isExpired(judge.license_expiry) && <span className="text-amber-500 font-medium">(Bientôt)</span>}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════
                TAB 2 — TATAMI ASSIGNMENTS
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'assignments' && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                  <div className="flex flex-col sm:flex-row gap-2 flex-1">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        value={assignSearch}
                        onChange={e => setAssignSearch(e.target.value)}
                        placeholder="Rechercher…"
                        className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                    <select
                      value={selectedComp}
                      onChange={e => setSelectedComp(e.target.value)}
                      className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                    >
                      <option value="">Toutes compétitions</option>
                      {competitions.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={fetchAssignments} className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-500">
                      <RefreshCw className={`w-4 h-4 ${loadingAssignments ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      onClick={() => { setEditingAssignment({ judge_role: 'juge_lateral_1', assignment_status: 'assigned', conflict_flag: false }); setShowAssignModal(true); }}
                      className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors"
                    >
                      <Plus className="w-4 h-4" /> Nouvelle affectation
                    </button>
                  </div>
                </div>

                {loadingAssignments ? (
                  <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" /></div>
                ) : filteredAssignments.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">
                    <MapPin className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">Aucune affectation tatami</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-gray-200">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          {['Juge', 'Rôle', 'Tatami', 'Session', 'Statut', 'Conflit', 'Actions'].map(h => (
                            <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredAssignments.map(a => (
                          <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3 font-medium text-gray-900">{a.judge_name}</td>
                            <td className="px-4 py-3 text-gray-600">{JUDGE_ROLES[a.judge_role] || a.judge_role}</td>
                            <td className="px-4 py-3">
                              {a.tatami_number ? (
                                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-navy-100 text-navy-700 font-bold text-xs border border-navy-200">
                                  {a.tatami_number}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="px-4 py-3 text-gray-600 text-xs">{a.session_label || '—'}</td>
                            <td className="px-4 py-3">
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ASSIGNMENT_STATUS[a.assignment_status]?.color || 'bg-gray-100 text-gray-600'}`}>
                                {ASSIGNMENT_STATUS[a.assignment_status]?.label || a.assignment_status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {a.conflict_flag ? (
                                <span className="flex items-center gap-1 text-xs text-red-600 font-medium">
                                  <AlertTriangle className="w-3.5 h-3.5" /> Signalé
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-xs text-green-600">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> OK
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex gap-1">
                                <button onClick={() => { setEditingAssignment(a); setShowAssignModal(true); }} className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={async () => {
                                  if (!confirm('Supprimer cette affectation ?')) return;
                                  const { error } = await supabase.from('judge_assignments').delete().eq('id', a.id);
                                  if (error) addToast({ type: 'error', message: error.message });
                                  else { addToast({ type: 'success', message: 'Affectation supprimée' }); fetchAssignments(); }
                                }} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════
                TAB 3 — CERTIFICATIONS
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'certifications' && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                  <div className="flex flex-col sm:flex-row gap-2 flex-1">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        value={certSearch}
                        onChange={e => setCertSearch(e.target.value)}
                        placeholder="Rechercher une certification…"
                        className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                    <select
                      value={selectedJudgeForCert}
                      onChange={e => setSelectedJudgeForCert(e.target.value)}
                      className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                    >
                      <option value="">Tous les juges</option>
                      {judges.map(j => (
                        <option key={j.id} value={j.id}>{j.full_name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={fetchCertifications} className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-500">
                      <RefreshCw className={`w-4 h-4 ${loadingCerts ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      onClick={() => { setEditingCert({ issuing_body: 'FITKD', certification_level: 'national', is_valid: true, issued_date: new Date().toISOString().split('T')[0] }); setShowCertModal(true); }}
                      className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors"
                    >
                      <Plus className="w-4 h-4" /> Ajouter certification
                    </button>
                  </div>
                </div>

                {loadingCerts ? (
                  <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" /></div>
                ) : filteredCerts.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">
                    <Award className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">Aucune certification enregistrée</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredCerts.map(cert => {
                      const expired = isExpired(cert.expiry_date);
                      const expiringSoon = isExpiringSoon(cert.expiry_date);
                      const judgeForCert = judges.find(j => j.id === cert.judge_profile_id);
                      return (
                        <div key={cert.id} className={`border rounded-xl p-4 flex items-start justify-between gap-4 ${expired ? 'border-red-200 bg-red-50' : expiringSoon ? 'border-amber-200 bg-amber-50' : 'border-gray-200 bg-white'}`}>
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${expired ? 'bg-red-100' : expiringSoon ? 'bg-amber-100' : 'bg-green-100'}`}>
                              <BadgeCheck className={`w-5 h-5 ${expired ? 'text-red-500' : expiringSoon ? 'text-amber-500' : 'text-green-600'}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <p className="font-semibold text-gray-900 text-sm">{cert.certification_name}</p>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${CERT_LEVELS[cert.certification_level]?.color || 'bg-gray-100 text-gray-600'}`}>
                                  {CERT_LEVELS[cert.certification_level]?.label || cert.certification_level}
                                </span>
                                {!cert.is_valid && <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 border border-red-200">Invalide</span>}
                                {expired && <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 border border-red-200">Expirée</span>}
                                {expiringSoon && !expired && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-600 border border-amber-200">Expire bientôt</span>}
                              </div>
                              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-500">
                                {judgeForCert && <span className="font-medium text-gray-700">{judgeForCert.full_name}</span>}
                                <span>Organisme : {cert.issuing_body}</span>
                                {cert.certificate_number && <span>N° {cert.certificate_number}</span>}
                                <span>Délivré : {formatDate(cert.issued_date)}</span>
                                {cert.expiry_date && <span className={expired ? 'text-red-500 font-medium' : expiringSoon ? 'text-amber-500 font-medium' : ''}>Expire : {formatDate(cert.expiry_date)}</span>}
                              </div>
                            </div>
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <button onClick={() => { setEditingCert(cert); setShowCertModal(true); }} className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={async () => {
                              if (!confirm('Supprimer cette certification ?')) return;
                              const { error } = await supabase.from('judge_certifications').delete().eq('id', cert.id);
                              if (error) addToast({ type: 'error', message: error.message });
                              else { addToast({ type: 'success', message: 'Certification supprimée' }); fetchCertifications(); }
                            }} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════
                TAB 4 — CONFLICTS OF INTEREST
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'conflicts' && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                  <div className="flex gap-2 flex-1">
                    <select
                      value={selectedComp}
                      onChange={e => setSelectedComp(e.target.value)}
                      className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                    >
                      <option value="">Toutes compétitions</option>
                      {competitions.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={fetchConflicts} className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-500">
                      <RefreshCw className={`w-4 h-4 ${loadingConflicts ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      onClick={() => { setEditingConflict({ conflict_type: 'club', is_active: true }); setShowConflictModal(true); }}
                      className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 transition-colors"
                    >
                      <Plus className="w-4 h-4" /> Signaler un conflit
                    </button>
                  </div>
                </div>

                {loadingConflicts ? (
                  <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" /></div>
                ) : conflicts.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">
                    <CheckCircle2 className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">Aucun conflit d'intérêt signalé</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {conflicts.map(conflict => (
                      <div key={conflict.id} className={`border rounded-xl p-4 ${conflict.is_active ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-gray-50'}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 flex-1">
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${conflict.is_active ? 'bg-red-100' : 'bg-gray-100'}`}>
                              <AlertTriangle className={`w-5 h-5 ${conflict.is_active ? 'text-red-500' : 'text-gray-400'}`} />
                            </div>
                            <div className="flex-1">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <p className="font-semibold text-gray-900 text-sm">{conflict.judge_name}</p>
                                <span className="text-gray-400 text-xs">↔</span>
                                <p className="font-medium text-gray-700 text-sm">{conflict.conflicting_athlete_name}</p>
                                <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 border border-orange-200">
                                  {CONFLICT_TYPES[conflict.conflict_type] || conflict.conflict_type}
                                </span>
                                {conflict.is_active ? (
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 border border-red-200 font-medium">Actif</span>
                                ) : (
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-600 border border-green-200">Résolu</span>
                                )}
                              </div>
                              {conflict.conflict_description && (
                                <p className="text-xs text-gray-600 mb-1">{conflict.conflict_description}</p>
                              )}
                              {conflict.resolution_notes && (
                                <p className="text-xs text-green-700 italic">Résolution : {conflict.resolution_notes}</p>
                              )}
                              <p className="text-xs text-gray-400 mt-1">Signalé le {formatDate(conflict.created_at)}</p>
                            </div>
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <button onClick={() => { setEditingConflict(conflict); setShowConflictModal(true); }} className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={async () => {
                              if (!confirm('Supprimer ce conflit ?')) return;
                              const { error } = await supabase.from('judge_conflicts').delete().eq('id', conflict.id);
                              if (error) addToast({ type: 'error', message: error.message });
                              else { addToast({ type: 'success', message: 'Conflit supprimé' }); fetchConflicts(); }
                            }} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      </main>

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL — JUDGE REGISTRATION
      ══════════════════════════════════════════════════════════════════════ */}
      {showJudgeModal && editingJudge && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-lg font-bold text-gray-900">{editingJudge.id ? 'Modifier le juge' : 'Enregistrer un juge'}</h2>
              <button onClick={() => setShowJudgeModal(false)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Nom complet *</label>
                <input value={editingJudge.full_name || ''} onChange={e => setEditingJudge(p => ({ ...p, full_name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Prénom Nom" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Email</label>
                  <input value={editingJudge.email || ''} onChange={e => setEditingJudge(p => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="email@fitkd.ci" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Téléphone</label>
                  <input value={editingJudge.phone || ''} onChange={e => setEditingJudge(p => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="+225 07 …" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Club d'affiliation</label>
                  <input value={editingJudge.club_affiliation || ''} onChange={e => setEditingJudge(p => ({ ...p, club_affiliation: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Ligue / Région</label>
                  <input value={editingJudge.ligue_region || ''} onChange={e => setEditingJudge(p => ({ ...p, ligue_region: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Grade</label>
                  <select value={editingJudge.judge_grade || 'national'} onChange={e => setEditingJudge(p => ({ ...p, judge_grade: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    {Object.entries(JUDGE_GRADES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Spécialisation</label>
                  <select value={editingJudge.specialization || 'kyorugi'} onChange={e => setEditingJudge(p => ({ ...p, specialization: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    {Object.entries(SPECIALIZATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">N° Licence</label>
                  <input value={editingJudge.license_number || ''} onChange={e => setEditingJudge(p => ({ ...p, license_number: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="FITKD-J-XXX" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Expiration licence</label>
                  <input type="date" value={editingJudge.license_expiry || ''} onChange={e => setEditingJudge(p => ({ ...p, license_expiry: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Notes</label>
                <textarea value={editingJudge.notes || ''} onChange={e => setEditingJudge(p => ({ ...p, notes: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editingJudge.is_active !== false} onChange={e => setEditingJudge(p => ({ ...p, is_active: e.target.checked }))} className="rounded" />
                <span className="text-sm text-gray-700">Juge actif</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 px-6 pb-6">
              <button onClick={() => setShowJudgeModal(false)} className="px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Annuler</button>
              <button onClick={saveJudge} disabled={savingJudge} className="flex items-center gap-2 px-5 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-60">
                {savingJudge ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL — ASSIGNMENT
      ══════════════════════════════════════════════════════════════════════ */}
      {showAssignModal && editingAssignment && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-lg font-bold text-gray-900">{editingAssignment.id ? 'Modifier l\'affectation' : 'Nouvelle affectation tatami'}</h2>
              <button onClick={() => setShowAssignModal(false)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Juge *</label>
                <select value={editingAssignment.judge_name || ''} onChange={e => setEditingAssignment(p => ({ ...p, judge_name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="">Sélectionner un juge</option>
                  {judges.filter(j => j.is_active).map(j => <option key={j.id} value={j.full_name}>{j.full_name}</option>)}
                  <option value="__custom__">Autre (saisie manuelle)</option>
                </select>
                {editingAssignment.judge_name === '__custom__' && (
                  <input className="mt-2 w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="Nom du juge" onChange={e => setEditingAssignment(p => ({ ...p, judge_name: e.target.value }))} />
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Rôle</label>
                  <select value={editingAssignment.judge_role || 'juge_lateral_1'} onChange={e => setEditingAssignment(p => ({ ...p, judge_role: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    {Object.entries(JUDGE_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Tatami N°</label>
                  <select value={editingAssignment.tatami_number || ''} onChange={e => setEditingAssignment(p => ({ ...p, tatami_number: e.target.value ? Number(e.target.value) : null }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    <option value="">—</option>
                    {TATAMI_NUMBERS.map(n => <option key={n} value={n}>Tatami {n}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Session</label>
                  <select value={editingAssignment.session_label || ''} onChange={e => setEditingAssignment(p => ({ ...p, session_label: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    <option value="">Sélectionner</option>
                    {SESSIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Statut</label>
                  <select value={editingAssignment.assignment_status || 'assigned'} onChange={e => setEditingAssignment(p => ({ ...p, assignment_status: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    {Object.entries(ASSIGNMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Compétition</label>
                <select value={editingAssignment.competition_id || ''} onChange={e => setEditingAssignment(p => ({ ...p, competition_id: e.target.value || null }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="">Aucune</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editingAssignment.conflict_flag || false} onChange={e => setEditingAssignment(p => ({ ...p, conflict_flag: e.target.checked }))} className="rounded" />
                <span className="text-sm text-gray-700 font-medium text-red-600">Signaler un conflit d'intérêt</span>
              </label>
              {editingAssignment.conflict_flag && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Raison du conflit</label>
                  <input value={editingAssignment.conflict_reason || ''} onChange={e => setEditingAssignment(p => ({ ...p, conflict_reason: e.target.value }))}
                    className="w-full px-3 py-2 border border-red-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-400" placeholder="Décrire le conflit…" />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Notes</label>
                <textarea value={editingAssignment.notes || ''} onChange={e => setEditingAssignment(p => ({ ...p, notes: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 pb-6">
              <button onClick={() => setShowAssignModal(false)} className="px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Annuler</button>
              <button onClick={saveAssignment} disabled={savingAssignment} className="flex items-center gap-2 px-5 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-60">
                {savingAssignment ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL — CERTIFICATION
      ══════════════════════════════════════════════════════════════════════ */}
      {showCertModal && editingCert && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-lg font-bold text-gray-900">{editingCert.id ? 'Modifier la certification' : 'Ajouter une certification'}</h2>
              <button onClick={() => setShowCertModal(false)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Juge *</label>
                <select value={editingCert.judge_profile_id || ''} onChange={e => setEditingCert(p => ({ ...p, judge_profile_id: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="">Sélectionner un juge</option>
                  {judges.map(j => <option key={j.id} value={j.id}>{j.full_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Nom de la certification *</label>
                <input value={editingCert.certification_name || ''} onChange={e => setEditingCert(p => ({ ...p, certification_name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Ex: Juge National Kyorugi" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Organisme</label>
                  <input value={editingCert.issuing_body || 'FITKD'} onChange={e => setEditingCert(p => ({ ...p, issuing_body: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Niveau</label>
                  <select value={editingCert.certification_level || 'national'} onChange={e => setEditingCert(p => ({ ...p, certification_level: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    {Object.entries(CERT_LEVELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Date de délivrance *</label>
                  <input type="date" value={editingCert.issued_date || ''} onChange={e => setEditingCert(p => ({ ...p, issued_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Date d'expiration</label>
                  <input type="date" value={editingCert.expiry_date || ''} onChange={e => setEditingCert(p => ({ ...p, expiry_date: e.target.value || null }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">N° Certificat</label>
                <input value={editingCert.certificate_number || ''} onChange={e => setEditingCert(p => ({ ...p, certificate_number: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="FITKD-CERT-XXXX" />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editingCert.is_valid !== false} onChange={e => setEditingCert(p => ({ ...p, is_valid: e.target.checked }))} className="rounded" />
                <span className="text-sm text-gray-700">Certification valide</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 px-6 pb-6">
              <button onClick={() => setShowCertModal(false)} className="px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Annuler</button>
              <button onClick={saveCert} disabled={savingCert} className="flex items-center gap-2 px-5 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-60">
                {savingCert ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL — CONFLICT
      ══════════════════════════════════════════════════════════════════════ */}
      {showConflictModal && editingConflict && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-lg font-bold text-gray-900">{editingConflict.id ? 'Modifier le conflit' : 'Signaler un conflit d\'intérêt'}</h2>
              <button onClick={() => setShowConflictModal(false)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Juge concerné *</label>
                <select value={editingConflict.judge_name || ''} onChange={e => setEditingConflict(p => ({ ...p, judge_name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="">Sélectionner un juge</option>
                  {judges.map(j => <option key={j.id} value={j.full_name}>{j.full_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Athlète en conflit *</label>
                <input value={editingConflict.conflicting_athlete_name || ''} onChange={e => setEditingConflict(p => ({ ...p, conflicting_athlete_name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Nom de l'athlète" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Type de conflit</label>
                  <select value={editingConflict.conflict_type || 'club'} onChange={e => setEditingConflict(p => ({ ...p, conflict_type: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    {Object.entries(CONFLICT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Compétition</label>
                  <select value={editingConflict.competition_id || ''} onChange={e => setEditingConflict(p => ({ ...p, competition_id: e.target.value || null }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                    <option value="">Aucune</option>
                    {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Description du conflit</label>
                <textarea value={editingConflict.conflict_description || ''} onChange={e => setEditingConflict(p => ({ ...p, conflict_description: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" placeholder="Décrire la nature du conflit…" />
              </div>
              {editingConflict.id && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Notes de résolution</label>
                  <textarea value={editingConflict.resolution_notes || ''} onChange={e => setEditingConflict(p => ({ ...p, resolution_notes: e.target.value }))} rows={2}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" placeholder="Comment le conflit a été résolu…" />
                </div>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editingConflict.is_active !== false} onChange={e => setEditingConflict(p => ({ ...p, is_active: e.target.checked }))} className="rounded" />
                <span className="text-sm text-gray-700">Conflit actif (non résolu)</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 px-6 pb-6">
              <button onClick={() => setShowConflictModal(false)} className="px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">Annuler</button>
              <button onClick={saveConflict} disabled={savingConflict} className="flex items-center gap-2 px-5 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-60">
                {savingConflict ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
