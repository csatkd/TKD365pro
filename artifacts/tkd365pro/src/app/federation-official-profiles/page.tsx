'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Users, Shield, Gavel, Search, RefreshCw, Plus, Edit2, X, Save, Loader2, Phone, Mail, MapPin, Award, Calendar, CheckCircle2, AlertCircle, ChevronDown, ChevronUp, Star, FileText, Wifi, WifiOff } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type OfficialType = 'judge' | 'referee';
type AvailabilityStatus = 'available' | 'unavailable' | 'tentative' | 'limited' | 'on_request';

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
  city: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  years_experience: number;
  languages: string[];
  availability_notes: string | null;
  overall_availability: string;
  created_at: string;
  updated_at: string;
  certifications?: JudgeCertification[];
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
}

interface RefereeProfile {
  id: string;
  referee_id: string | null;
  competition_id: string | null;
  referee_role: string;
  assignment_status: string;
  availability_status: string;
  discipline: string | null;
  location: string | null;
  notes: string | null;
  tatami_number: number | null;
  created_at: string;
  user_profile?: { full_name: string; email: string };
}

interface AvailabilityWindow {
  id: string;
  official_type: OfficialType;
  judge_profile_id: string | null;
  referee_user_id: string | null;
  competition_id: string | null;
  date_from: string;
  date_to: string;
  availability_status: AvailabilityStatus;
  disciplines: string[];
  notes: string;
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface EditForm {
  full_name: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  club_affiliation: string;
  ligue_region: string;
  judge_grade: string;
  specialization: string;
  license_number: string;
  license_expiry: string;
  years_experience: number;
  availability_notes: string;
  overall_availability: string;
  is_active: boolean;
  notes: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const AVAILABILITY_COLORS: Record<string, string> = {
  available: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  unavailable: 'bg-red-500/15 text-red-300 border-red-500/30',
  tentative: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  limited: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  on_request: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
};

const AVAILABILITY_LABELS: Record<string, string> = {
  available: 'Disponible',
  unavailable: 'Indisponible',
  tentative: 'Sous réserve',
  limited: 'Disponibilité limitée',
  on_request: 'Sur demande',
};

const GRADE_LABELS: Record<string, string> = {
  regional: 'Régional',
  national: 'National',
  international: 'International',
  wtf_certified: 'Certifié WT',
};

const SPECIALIZATION_LABELS: Record<string, string> = {
  kyorugi: 'Kyorugi',
  poomsae: 'Poomsae',
  both: 'Kyorugi & Poomsae',
};

const CERT_LEVEL_COLORS: Record<string, string> = {
  club: 'bg-slate-500/20 text-slate-300',
  regional: 'bg-blue-500/20 text-blue-300',
  national: 'bg-violet-500/20 text-violet-300',
  continental: 'bg-amber-500/20 text-amber-300',
  international: 'bg-emerald-500/20 text-emerald-300',
};

const DEFAULT_FORM: EditForm = {
  full_name: '', email: '', phone: '', city: '', address: '',
  club_affiliation: '', ligue_region: '', judge_grade: 'national',
  specialization: 'kyorugi', license_number: '', license_expiry: '',
  years_experience: 0, availability_notes: '', overall_availability: 'available',
  is_active: true, notes: '', emergency_contact_name: '', emergency_contact_phone: '',
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationOfficialProfilesPage() {
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'judges' | 'referees'>('judges');
  const [judges, setJudges] = useState<JudgeProfile[]>([]);
  const [referees, setReferees] = useState<RefereeProfile[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAvailability, setFilterAvailability] = useState<string>('all');
  const [filterSpecialization, setFilterSpecialization] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditForm>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addForm, setAddForm] = useState<EditForm>(DEFAULT_FORM);
  const [addSaving, setAddSaving] = useState(false);

  // ── Data Fetching ──────────────────────────────────────────────────────────

  const fetchJudges = useCallback(async () => {
    const { data, error } = await supabase
      .from('judge_profiles')
      .select(`*, certifications:judge_certifications(*)`)
      .order('full_name');
    if (error) { console.error(error); return; }
    setJudges((data as JudgeProfile[]) || []);
  }, [supabase]);

  const fetchReferees = useCallback(async () => {
    const { data, error } = await supabase
      .from('referee_assignments')
      .select(`id, referee_id, competition_id, referee_role, assignment_status, availability_status, discipline, location, notes, tatami_number, created_at`)
      .order('created_at', { ascending: false });
    if (error) { console.error(error); return; }

    // Enrich with user profiles
    const enriched: RefereeProfile[] = [];
    for (const r of (data || [])) {
      let userProfile: { full_name: string; email: string } | undefined;
      if (r.referee_id) {
        const { data: up } = await supabase
          .from('user_profiles')
          .select('full_name, email')
          .eq('id', r.referee_id)
          .single();
        if (up) userProfile = up;
      }
      enriched.push({ ...r, user_profile: userProfile });
    }
    setReferees(enriched);
  }, [supabase]);

  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start')
      .order('date_start', { ascending: false })
      .limit(20);
    setCompetitions(data || []);
  }, [supabase]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchJudges(), fetchReferees(), fetchCompetitions()]);
    setLoading(false);
  }, [fetchJudges, fetchReferees, fetchCompetitions]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ── Realtime ───────────────────────────────────────────────────────────────

  useEffect(() => {
    const channel = supabase
      .channel('official-profiles-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_profiles' }, () => fetchJudges())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_certifications' }, () => fetchJudges())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_assignments' }, () => fetchReferees())
      .subscribe((status) => setConnected(status === 'SUBSCRIBED'));
    return () => { supabase.removeChannel(channel); };
  }, [supabase, fetchJudges, fetchReferees]);

  // ── Edit Judge ─────────────────────────────────────────────────────────────

  const startEdit = (judge: JudgeProfile) => {
    setEditingId(judge.id);
    setEditForm({
      full_name: judge.full_name || '',
      email: judge.email || '',
      phone: judge.phone || '',
      city: judge.city || '',
      address: judge.address || '',
      club_affiliation: judge.club_affiliation || '',
      ligue_region: judge.ligue_region || '',
      judge_grade: judge.judge_grade || 'national',
      specialization: judge.specialization || 'kyorugi',
      license_number: judge.license_number || '',
      license_expiry: judge.license_expiry || '',
      years_experience: judge.years_experience || 0,
      availability_notes: judge.availability_notes || '',
      overall_availability: judge.overall_availability || 'available',
      is_active: judge.is_active !== false,
      notes: judge.notes || '',
      emergency_contact_name: judge.emergency_contact_name || '',
      emergency_contact_phone: judge.emergency_contact_phone || '',
    });
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setSaving(true);
    const { error } = await supabase
      .from('judge_profiles')
      .update({
        full_name: editForm.full_name,
        email: editForm.email || null,
        phone: editForm.phone || null,
        city: editForm.city || null,
        address: editForm.address || null,
        club_affiliation: editForm.club_affiliation || null,
        ligue_region: editForm.ligue_region || null,
        judge_grade: editForm.judge_grade,
        specialization: editForm.specialization,
        license_number: editForm.license_number || null,
        license_expiry: editForm.license_expiry || null,
        years_experience: editForm.years_experience,
        availability_notes: editForm.availability_notes || null,
        overall_availability: editForm.overall_availability,
        is_active: editForm.is_active,
        notes: editForm.notes || null,
        emergency_contact_name: editForm.emergency_contact_name || null,
        emergency_contact_phone: editForm.emergency_contact_phone || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', editingId);
    setSaving(false);
    if (error) { addToast('Erreur lors de la sauvegarde', 'error'); return; }
    addToast('Profil mis à jour avec succès', 'success');
    setEditingId(null);
    fetchJudges();
  };

  const saveNewJudge = async () => {
    if (!addForm.full_name.trim()) { addToast('Le nom est requis', 'error'); return; }
    setAddSaving(true);
    const { error } = await supabase
      .from('judge_profiles')
      .insert({
        full_name: addForm.full_name,
        email: addForm.email || null,
        phone: addForm.phone || null,
        city: addForm.city || null,
        address: addForm.address || null,
        club_affiliation: addForm.club_affiliation || null,
        ligue_region: addForm.ligue_region || null,
        judge_grade: addForm.judge_grade,
        specialization: addForm.specialization,
        license_number: addForm.license_number || null,
        license_expiry: addForm.license_expiry || null,
        years_experience: addForm.years_experience,
        availability_notes: addForm.availability_notes || null,
        overall_availability: addForm.overall_availability,
        is_active: addForm.is_active,
        notes: addForm.notes || null,
        emergency_contact_name: addForm.emergency_contact_name || null,
        emergency_contact_phone: addForm.emergency_contact_phone || null,
        created_by: user?.id || null,
      });
    setAddSaving(false);
    if (error) { addToast('Erreur lors de la création', 'error'); return; }
    addToast('Juge ajouté avec succès', 'success');
    setShowAddForm(false);
    setAddForm(DEFAULT_FORM);
    fetchJudges();
  };

  const updateRefereeAvailability = async (id: string, status: string) => {
    const { error } = await supabase
      .from('referee_assignments')
      .update({ availability_status: status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) { addToast('Erreur lors de la mise à jour', 'error'); return; }
    addToast('Disponibilité mise à jour', 'success');
    fetchReferees();
  };

  // ── Filtering ──────────────────────────────────────────────────────────────

  const filteredJudges = judges.filter(j => {
    const matchSearch = !searchQuery ||
      j.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (j.email || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (j.city || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (j.club_affiliation || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchAvail = filterAvailability === 'all' || j.overall_availability === filterAvailability;
    const matchSpec = filterSpecialization === 'all' || j.specialization === filterSpecialization || j.specialization === 'both';
    return matchSearch && matchAvail && matchSpec;
  });

  const filteredReferees = referees.filter(r => {
    const name = r.user_profile?.full_name || '';
    const email = r.user_profile?.email || '';
    const matchSearch = !searchQuery ||
      name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchAvail = filterAvailability === 'all' || r.availability_status === filterAvailability;
    return matchSearch && matchAvail;
  });

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[#0d1117] text-white font-['DM_Sans',sans-serif]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="border-b border-white/8 bg-[#0d1117]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-violet-500/20">
                <Users className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-white leading-tight">Profils Officiels — Fédération</h1>
                <p className="text-xs text-white/40">Disponibilités, accréditations & coordonnées avant assignation</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${connected ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>
                {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {connected ? 'Temps réel' : 'Hors ligne'}
              </span>
              <button onClick={fetchAll} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors" title="Actualiser">
                <RefreshCw className="w-4 h-4 text-white/60" />
              </button>
              {activeTab === 'judges' && (
                <button
                  onClick={() => { setShowAddForm(true); setAddForm(DEFAULT_FORM); }}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 transition-colors text-sm font-medium"
                >
                  <Plus className="w-4 h-4" />
                  Ajouter un juge
                </button>
              )}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4">
            {[
              { key: 'judges', label: 'Juges', icon: Gavel, count: judges.length },
              { key: 'referees', label: 'Arbitres', icon: Shield, count: referees.length },
            ].map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as 'judges' | 'referees')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === tab.key ? 'bg-violet-600 text-white' : 'text-white/50 hover:text-white/80 hover:bg-white/5'}`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === tab.key ? 'bg-white/20' : 'bg-white/10'}`}>{tab.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">

        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type="text"
              placeholder="Rechercher..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder-white/30 focus:outline-none focus:border-violet-500/50"
            />
          </div>
          <select
            value={filterAvailability}
            onChange={e => setFilterAvailability(e.target.value)}
            className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white/70 focus:outline-none focus:border-violet-500/50"
          >
            <option value="all">Toutes disponibilités</option>
            <option value="available">Disponible</option>
            <option value="unavailable">Indisponible</option>
            <option value="tentative">Sous réserve</option>
            <option value="limited">Limitée</option>
            <option value="on_request">Sur demande</option>
          </select>
          {activeTab === 'judges' && (
            <select
              value={filterSpecialization}
              onChange={e => setFilterSpecialization(e.target.value)}
              className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white/70 focus:outline-none focus:border-violet-500/50"
            >
              <option value="all">Toutes spécialisations</option>
              <option value="kyorugi">Kyorugi</option>
              <option value="poomsae">Poomsae</option>
              <option value="both">Les deux</option>
            </select>
          )}
          <div className="ml-auto text-xs text-white/30">
            {activeTab === 'judges' ? filteredJudges.length : filteredReferees.length} résultat(s)
          </div>
        </div>

        {/* Add Judge Form */}
        {showAddForm && activeTab === 'judges' && (
          <div className="bg-[#161b22] border border-violet-500/30 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-white">Nouveau juge</h3>
              <button onClick={() => setShowAddForm(false)} className="p-1.5 rounded-lg hover:bg-white/10 transition-colors">
                <X className="w-4 h-4 text-white/50" />
              </button>
            </div>
            <OfficialEditForm form={addForm} onChange={setAddForm} />
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowAddForm(false)} className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm transition-colors">Annuler</button>
              <button onClick={saveNewJudge} disabled={addSaving} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium transition-colors disabled:opacity-50">
                {addSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-violet-400" />
          </div>
        )}

        {/* Judges Tab */}
        {!loading && activeTab === 'judges' && (
          <div className="space-y-3">
            {filteredJudges.length === 0 && (
              <div className="text-center py-16 text-white/30">
                <Gavel className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p>Aucun juge trouvé</p>
              </div>
            )}
            {filteredJudges.map(judge => (
              <JudgeCard
                key={judge.id}
                judge={judge}
                expanded={expandedId === judge.id}
                editing={editingId === judge.id}
                editForm={editForm}
                saving={saving}
                onToggleExpand={() => setExpandedId(expandedId === judge.id ? null : judge.id)}
                onStartEdit={() => startEdit(judge)}
                onCancelEdit={() => setEditingId(null)}
                onSaveEdit={saveEdit}
                onEditFormChange={setEditForm}
              />
            ))}
          </div>
        )}

        {/* Referees Tab */}
        {!loading && activeTab === 'referees' && (
          <div className="space-y-3">
            {filteredReferees.length === 0 && (
              <div className="text-center py-16 text-white/30">
                <Shield className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p>Aucun arbitre trouvé</p>
              </div>
            )}
            {filteredReferees.map(referee => (
              <RefereeCard
                key={referee.id}
                referee={referee}
                expanded={expandedId === referee.id}
                onToggleExpand={() => setExpandedId(expandedId === referee.id ? null : referee.id)}
                onUpdateAvailability={updateRefereeAvailability}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Judge Card ───────────────────────────────────────────────────────────────

interface JudgeCardProps {
  judge: JudgeProfile;
  expanded: boolean;
  editing: boolean;
  editForm: EditForm;
  saving: boolean;
  onToggleExpand: () => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditFormChange: (f: EditForm) => void;
}

function JudgeCard({ judge, expanded, editing, editForm, saving, onToggleExpand, onStartEdit, onCancelEdit, onSaveEdit, onEditFormChange }: JudgeCardProps) {
  const certCount = judge.certifications?.length || 0;
  const validCerts = judge.certifications?.filter(c => c.is_valid).length || 0;

  return (
    <div className={`bg-[#161b22] border rounded-xl overflow-hidden transition-all ${expanded ? 'border-violet-500/40' : 'border-white/8 hover:border-white/15'}`}>
      {/* Card Header */}
      <div className="flex items-center gap-4 p-4 cursor-pointer" onClick={onToggleExpand}>
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500/30 to-indigo-600/30 border border-violet-500/20 flex items-center justify-center flex-shrink-0">
          <span className="text-sm font-bold text-violet-300">{judge.full_name.charAt(0).toUpperCase()}</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-white text-sm">{judge.full_name}</span>
            {!judge.is_active && <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">Inactif</span>}
          </div>
          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            <span className="text-xs text-white/40">{GRADE_LABELS[judge.judge_grade] || judge.judge_grade}</span>
            <span className="text-xs text-white/30">·</span>
            <span className="text-xs text-white/40">{SPECIALIZATION_LABELS[judge.specialization] || judge.specialization}</span>
            {judge.city && <><span className="text-xs text-white/30">·</span><span className="text-xs text-white/40 flex items-center gap-1"><MapPin className="w-3 h-3" />{judge.city}</span></>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-xs px-2 py-0.5 rounded-full border ${AVAILABILITY_COLORS[judge.overall_availability] || AVAILABILITY_COLORS.available}`}>
            {AVAILABILITY_LABELS[judge.overall_availability] || judge.overall_availability}
          </span>
          {certCount > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/20 flex items-center gap-1">
              <Award className="w-3 h-3" />{validCerts}/{certCount}
            </span>
          )}
          {expanded ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
        </div>
      </div>

      {/* Expanded Content */}
      {expanded && (
        <div className="border-t border-white/8 p-4 space-y-4">
          {editing ? (
            <div className="space-y-4">
              <OfficialEditForm form={editForm} onChange={onEditFormChange} />
              <div className="flex gap-2 justify-end">
                <button onClick={onCancelEdit} className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm transition-colors">Annuler</button>
                <button onClick={onSaveEdit} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium transition-colors disabled:opacity-50">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Enregistrer
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Info Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <InfoItem icon={Mail} label="Email" value={judge.email} />
                <InfoItem icon={Phone} label="Téléphone" value={judge.phone} />
                <InfoItem icon={MapPin} label="Ville" value={judge.city} />
                <InfoItem icon={FileText} label="N° Licence" value={judge.license_number} />
                <InfoItem icon={Calendar} label="Expiry Licence" value={judge.license_expiry} />
                <InfoItem icon={Star} label="Expérience" value={judge.years_experience ? `${judge.years_experience} ans` : null} />
                <InfoItem icon={Users} label="Club" value={judge.club_affiliation} />
                <InfoItem icon={MapPin} label="Ligue / Région" value={judge.ligue_region} />
                <InfoItem icon={Phone} label="Contact urgence" value={judge.emergency_contact_name ? `${judge.emergency_contact_name}${judge.emergency_contact_phone ? ` — ${judge.emergency_contact_phone}` : ''}` : null} />
              </div>

              {/* Availability Notes */}
              {judge.availability_notes && (
                <div className="bg-white/3 rounded-lg p-3">
                  <p className="text-xs text-white/40 mb-1">Notes de disponibilité</p>
                  <p className="text-sm text-white/70">{judge.availability_notes}</p>
                </div>
              )}

              {/* Certifications */}
              {(judge.certifications?.length || 0) > 0 && (
                <div>
                  <p className="text-xs text-white/40 mb-2 flex items-center gap-1.5"><Award className="w-3.5 h-3.5" />Certifications ({judge.certifications!.length})</p>
                  <div className="space-y-2">
                    {judge.certifications!.map(cert => (
                      <div key={cert.id} className="flex items-center gap-3 bg-white/3 rounded-lg px-3 py-2">
                        <span className={`text-xs px-2 py-0.5 rounded ${CERT_LEVEL_COLORS[cert.certification_level] || 'bg-white/10 text-white/50'}`}>{cert.certification_level}</span>
                        <span className="text-sm text-white/80 flex-1">{cert.certification_name}</span>
                        <span className="text-xs text-white/40">{cert.issuing_body}</span>
                        {cert.is_valid
                          ? <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                          : <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Notes */}
              {judge.notes && (
                <div className="bg-white/3 rounded-lg p-3">
                  <p className="text-xs text-white/40 mb-1">Notes internes</p>
                  <p className="text-sm text-white/60">{judge.notes}</p>
                </div>
              )}

              <div className="flex justify-end">
                <button onClick={onStartEdit} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-sm transition-colors">
                  <Edit2 className="w-3.5 h-3.5" />Modifier
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Referee Card ─────────────────────────────────────────────────────────────

interface RefereeCardProps {
  referee: RefereeProfile;
  expanded: boolean;
  onToggleExpand: () => void;
  onUpdateAvailability: (id: string, status: string) => void;
}

function RefereeCard({ referee, expanded, onToggleExpand, onUpdateAvailability }: RefereeCardProps) {
  const name = referee.user_profile?.full_name || 'Arbitre inconnu';
  const email = referee.user_profile?.email || '';

  const ROLE_LABELS: Record<string, string> = {
    arbitre_central: 'Arbitre Central',
    arbitre_lateral: 'Arbitre Latéral',
    juge_poomsae: 'Juge Poomsae',
    superviseur: 'Superviseur',
  };

  return (
    <div className={`bg-[#161b22] border rounded-xl overflow-hidden transition-all ${expanded ? 'border-indigo-500/40' : 'border-white/8 hover:border-white/15'}`}>
      <div className="flex items-center gap-4 p-4 cursor-pointer" onClick={onToggleExpand}>
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500/30 to-blue-600/30 border border-indigo-500/20 flex items-center justify-center flex-shrink-0">
          <span className="text-sm font-bold text-indigo-300">{name.charAt(0).toUpperCase()}</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-white text-sm">{name}</span>
          </div>
          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            <span className="text-xs text-white/40">{ROLE_LABELS[referee.referee_role] || referee.referee_role}</span>
            {referee.discipline && <><span className="text-xs text-white/30">·</span><span className="text-xs text-white/40 capitalize">{referee.discipline}</span></>}
            {referee.tatami_number && <><span className="text-xs text-white/30">·</span><span className="text-xs text-white/40">Tatami {referee.tatami_number}</span></>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-xs px-2 py-0.5 rounded-full border ${AVAILABILITY_COLORS[referee.availability_status] || AVAILABILITY_COLORS.available}`}>
            {AVAILABILITY_LABELS[referee.availability_status] || referee.availability_status}
          </span>
          {expanded ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-white/8 p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <InfoItem icon={Mail} label="Email" value={email} />
            <InfoItem icon={Shield} label="Rôle" value={ROLE_LABELS[referee.referee_role] || referee.referee_role} />
            <InfoItem icon={MapPin} label="Lieu" value={referee.location} />
          </div>
          {referee.notes && (
            <div className="bg-white/3 rounded-lg p-3">
              <p className="text-xs text-white/40 mb-1">Notes</p>
              <p className="text-sm text-white/70">{referee.notes}</p>
            </div>
          )}
          {/* Availability Quick Update */}
          <div>
            <p className="text-xs text-white/40 mb-2">Mettre à jour la disponibilité</p>
            <div className="flex flex-wrap gap-2">
              {(['available', 'unavailable', 'tentative'] as const).map(s => (
                <button
                  key={s}
                  onClick={() => onUpdateAvailability(referee.id, s)}
                  className={`text-xs px-3 py-1.5 rounded-lg border transition-all ${referee.availability_status === s ? AVAILABILITY_COLORS[s] : 'bg-white/5 border-white/10 text-white/50 hover:bg-white/10'}`}
                >
                  {AVAILABILITY_LABELS[s]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Info Item ────────────────────────────────────────────────────────────────

function InfoItem({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2">
      <Icon className="w-3.5 h-3.5 text-white/30 mt-0.5 flex-shrink-0" />
      <div>
        <p className="text-xs text-white/30">{label}</p>
        <p className="text-sm text-white/70">{value}</p>
      </div>
    </div>
  );
}

// ─── Edit Form ────────────────────────────────────────────────────────────────

function OfficialEditForm({ form, onChange }: { form: EditForm; onChange: (f: EditForm) => void }) {
  const set = (key: keyof EditForm, value: string | number | boolean) =>
    onChange({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="sm:col-span-2">
        <label className="block text-xs text-white/40 mb-1">Nom complet *</label>
        <input value={form.full_name} onChange={e => set('full_name', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="Nom complet" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Email</label>
        <input value={form.email} onChange={e => set('email', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="email@exemple.com" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Téléphone</label>
        <input value={form.phone} onChange={e => set('phone', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="+225 XX XX XX XX XX" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Ville</label>
        <input list="ci-municipalities" value={form.city} onChange={e => set('city', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="Commune" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Club affilié</label>
        <input value={form.club_affiliation} onChange={e => set('club_affiliation', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="Nom du club" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Ligue / Région</label>
        <input value={form.ligue_region} onChange={e => set('ligue_region', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="Ligue Centre" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Grade</label>
        <select value={form.judge_grade} onChange={e => set('judge_grade', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50">
          <option value="regional">Régional</option>
          <option value="national">National</option>
          <option value="international">International</option>
          <option value="wtf_certified">Certifié WT</option>
        </select>
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Spécialisation</label>
        <select value={form.specialization} onChange={e => set('specialization', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50">
          <option value="kyorugi">Kyorugi</option>
          <option value="poomsae">Poomsae</option>
          <option value="both">Les deux</option>
        </select>
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">N° Licence</label>
        <input value={form.license_number} onChange={e => set('license_number', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="LIC-2024-..." />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Expiry Licence</label>
        <input type="date" value={form.license_expiry} onChange={e => set('license_expiry', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Années d'expérience</label>
        <input type="number" min={0} value={form.years_experience} onChange={e => set('years_experience', parseInt(e.target.value) || 0)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Disponibilité générale</label>
        <select value={form.overall_availability} onChange={e => set('overall_availability', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50">
          <option value="available">Disponible</option>
          <option value="unavailable">Indisponible</option>
          <option value="limited">Limitée</option>
          <option value="on_request">Sur demande</option>
        </select>
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Contact urgence — Nom</label>
        <input value={form.emergency_contact_name} onChange={e => set('emergency_contact_name', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="Nom du contact" />
      </div>
      <div>
        <label className="block text-xs text-white/40 mb-1">Contact urgence — Téléphone</label>
        <input value={form.emergency_contact_phone} onChange={e => set('emergency_contact_phone', e.target.value)} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50" placeholder="+225 XX XX XX XX XX" />
      </div>
      <div className="sm:col-span-2">
        <label className="block text-xs text-white/40 mb-1">Notes de disponibilité</label>
        <textarea value={form.availability_notes} onChange={e => set('availability_notes', e.target.value)} rows={2} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50 resize-none" placeholder="Ex: Disponible week-ends uniquement..." />
      </div>
      <div className="sm:col-span-2">
        <label className="block text-xs text-white/40 mb-1">Notes internes</label>
        <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50 resize-none" placeholder="Notes internes..." />
      </div>
      <div className="sm:col-span-2 flex items-center gap-2">
        <input type="checkbox" id="is_active" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} className="w-4 h-4 accent-violet-500" />
        <label htmlFor="is_active" className="text-sm text-white/70">Profil actif</label>
      </div>
    </div>
  );
}
