'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { UserCheck, Plus, Search, Calendar, X, Award, CheckCircle2, XCircle, Clock, Phone, Mail, Building2, Star, Edit2, Trash2, ChevronDown, ChevronUp, BookOpen, LayoutList, LayoutGrid, RefreshCw,  } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type TrainerExpertise = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Arbitrage' | 'Coaching' | 'Multidiscipline';
type TrainerGrade = '1er Dan' | '2ème Dan' | '3ème Dan' | '4ème Dan' | '5ème Dan' | '6ème Dan' | '7ème Dan' | '8ème Dan' | '9ème Dan';
type AvailabilityStatus = 'disponible' | 'indisponible' | 'sous réserve';

interface TrainerProfile {
  id: string;
  full_name: string;
  email?: string;
  phone?: string;
  club_name?: string;
  grade?: TrainerGrade;
  expertise?: TrainerExpertise[];
  bio?: string;
  certifications?: string;
  national_license?: string;
  is_active: boolean;
  created_at?: string;
  stageCount?: number;
  currentAvailability?: AvailabilityStatus | null;
}

interface TrainerAvailability {
  id: string;
  trainer_id: string;
  date_start: string;
  date_end: string;
  status: AvailabilityStatus;
  notes?: string;
}

interface StageHistory {
  id: string;
  title: string;
  stage_type: string;
  level: string;
  status: string;
  start_date: string;
  end_date: string;
  location: string;
  registrationCount?: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const AVAIL_CFG: Record<AvailabilityStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  'disponible':    { label: 'Disponible',    color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <CheckCircle2 size={11} /> },
  'indisponible':  { label: 'Indisponible',  color: 'text-red-700',     bg: 'bg-red-50 border-red-200',         icon: <XCircle size={11} /> },
  'sous réserve':  { label: 'Sous réserve',  color: 'text-amber-700',   bg: 'bg-amber-50 border-amber-200',     icon: <Clock size={11} /> },
};

const EXPERTISE_COLORS: Record<TrainerExpertise, string> = {
  Kyorugi:         'bg-red-100 text-red-700',
  Poomsae:         'bg-blue-100 text-blue-700',
  Casse:           'bg-yellow-100 text-yellow-700',
  Arbitrage:       'bg-purple-100 text-purple-700',
  Coaching:        'bg-orange-100 text-orange-700',
  Multidiscipline: 'bg-teal-100 text-teal-700',
};

const GRADE_OPTIONS: TrainerGrade[] = ['1er Dan','2ème Dan','3ème Dan','4ème Dan','5ème Dan','6ème Dan','7ème Dan','8ème Dan','9ème Dan'];
const EXPERTISE_OPTIONS: TrainerExpertise[] = ['Kyorugi','Poomsae','Casse','Arbitrage','Coaching','Multidiscipline'];
const AVAIL_OPTIONS: AvailabilityStatus[] = ['disponible','indisponible','sous réserve'];

const EMPTY_TRAINER: Omit<TrainerProfile, 'id' | 'is_active' | 'created_at'> = {
  full_name: '', email: '', phone: '', club_name: '',
  grade: '3ème Dan', expertise: ['Kyorugi'], bio: '',
  certifications: '', national_license: '',
};

const EMPTY_AVAIL: Omit<TrainerAvailability, 'id' | 'trainer_id'> = {
  date_start: '', date_end: '', status: 'disponible', notes: '',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function TrainersPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [trainers, setTrainers] = useState<TrainerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterExpertise, setFilterExpertise] = useState<string>('all');
  const [filterAvail, setFilterAvail] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Modals
  const [showTrainerModal, setShowTrainerModal] = useState(false);
  const [showAvailModal, setShowAvailModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [editingTrainer, setEditingTrainer] = useState<TrainerProfile | null>(null);
  const [selectedTrainer, setSelectedTrainer] = useState<TrainerProfile | null>(null);
  const [trainerForm, setTrainerForm] = useState({ ...EMPTY_TRAINER });
  const [availForm, setAvailForm] = useState({ ...EMPTY_AVAIL });
  const [availabilities, setAvailabilities] = useState<TrainerAvailability[]>([]);
  const [stageHistory, setStageHistory] = useState<StageHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expandedTrainer, setExpandedTrainer] = useState<string | null>(null);

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchTrainers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('trainer_profiles')
        .select('*')
        .order('full_name', { ascending: true });

      if (error) { console.log('Fetch trainers error:', error.message); setLoading(false); return; }

      // Fetch stage counts per trainer name
      const { data: stages } = await supabase
        .from('technical_stages')
        .select('instructor, status');

      // Fetch latest availability per trainer
      const { data: avails } = await supabase
        .from('trainer_availability')
        .select('*')
        .order('date_start', { ascending: false });

      const today = new Date().toISOString().split('T')[0];

      const enriched: TrainerProfile[] = (data || []).map((t: any) => {
        const stageCount = stages?.filter(
          (s: any) => s.instructor?.toLowerCase().includes(t.full_name?.toLowerCase()) && s.status === 'terminé'
        ).length ?? 0;

        const currentAvail = avails?.find(
          (a: any) => a.trainer_id === t.id && a.date_start <= today && a.date_end >= today
        )?.status ?? null;

        return { ...t, stageCount, currentAvailability: currentAvail };
      });

      setTrainers(enriched);
    } catch (e) {
      console.log('Trainers fetch failed:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTrainers(); }, [fetchTrainers]);

  const fetchAvailabilities = async (trainerId: string) => {
    const { data } = await supabase
      .from('trainer_availability')
      .select('*')
      .eq('trainer_id', trainerId)
      .order('date_start', { ascending: true });
    setAvailabilities(data || []);
  };

  const fetchStageHistory = async (trainerName: string) => {
    setHistoryLoading(true);
    const { data } = await supabase
      .from('technical_stages')
      .select('id, title, stage_type, level, status, start_date, end_date, location')
      .ilike('instructor', `%${trainerName}%`)
      .order('start_date', { ascending: false });

    // Enrich with registration counts
    const enriched = await Promise.all((data || []).map(async (s: any) => {
      const { count } = await supabase
        .from('stage_registrations')
        .select('*', { count: 'exact', head: true })
        .eq('stage_id', s.id);
      return { ...s, registrationCount: count ?? 0 };
    }));

    setStageHistory(enriched);
    setHistoryLoading(false);
  };

  // ─── Trainer CRUD ───────────────────────────────────────────────────────────

  const openCreateTrainer = () => {
    setEditingTrainer(null);
    setTrainerForm({ ...EMPTY_TRAINER });
    setShowTrainerModal(true);
  };

  const openEditTrainer = (t: TrainerProfile) => {
    setEditingTrainer(t);
    setTrainerForm({
      full_name: t.full_name, email: t.email || '', phone: t.phone || '',
      club_name: t.club_name || '', grade: t.grade || '3ème Dan',
      expertise: t.expertise || ['Kyorugi'], bio: t.bio || '',
      certifications: t.certifications || '', national_license: t.national_license || '',
    });
    setShowTrainerModal(true);
  };

  const saveTrainer = async () => {
    if (!trainerForm.full_name.trim()) { showToast('Le nom complet est requis', 'error'); return; }
    setSaving(true);
    try {
      if (editingTrainer) {
        const { error } = await supabase
          .from('trainer_profiles')
          .update({ ...trainerForm, updated_at: new Date().toISOString() })
          .eq('id', editingTrainer.id);
        if (error) { showToast('Erreur lors de la mise à jour', 'error'); return; }
        showToast('Formateur mis à jour', 'success');
      } else {
        const { error } = await supabase
          .from('trainer_profiles')
          .insert({ ...trainerForm, is_active: true, created_by: user?.id });
        if (error) { showToast('Erreur lors de la création', 'error'); return; }
        showToast('Formateur créé avec succès', 'success');
      }
      setShowTrainerModal(false);
      fetchTrainers();
    } finally {
      setSaving(false);
    }
  };

  const deleteTrainer = async (id: string) => {
    if (!confirm('Supprimer ce formateur ?')) return;
    const { error } = await supabase.from('trainer_profiles').delete().eq('id', id);
    if (error) { showToast('Erreur lors de la suppression', 'error'); return; }
    showToast('Formateur supprimé', 'success');
    fetchTrainers();
  };

  // ─── Availability CRUD ──────────────────────────────────────────────────────

  const openAvailModal = async (t: TrainerProfile) => {
    setSelectedTrainer(t);
    setAvailForm({ ...EMPTY_AVAIL });
    await fetchAvailabilities(t.id);
    setShowAvailModal(true);
  };

  const saveAvailability = async () => {
    if (!availForm.date_start || !availForm.date_end) { showToast('Les dates sont requises', 'error'); return; }
    if (!selectedTrainer) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('trainer_availability')
        .insert({ ...availForm, trainer_id: selectedTrainer.id });
      if (error) { showToast('Erreur lors de l\'ajout', 'error'); return; }
      showToast('Disponibilité ajoutée', 'success');
      setAvailForm({ ...EMPTY_AVAIL });
      await fetchAvailabilities(selectedTrainer.id);
      fetchTrainers();
    } finally {
      setSaving(false);
    }
  };

  const deleteAvailability = async (id: string) => {
    const { error } = await supabase.from('trainer_availability').delete().eq('id', id);
    if (error) { showToast('Erreur lors de la suppression', 'error'); return; }
    if (selectedTrainer) await fetchAvailabilities(selectedTrainer.id);
    fetchTrainers();
  };

  // ─── History Modal ──────────────────────────────────────────────────────────

  const openHistoryModal = async (t: TrainerProfile) => {
    setSelectedTrainer(t);
    setShowHistoryModal(true);
    await fetchStageHistory(t.full_name);
  };

  // ─── Filters ────────────────────────────────────────────────────────────────

  const filtered = trainers.filter(t => {
    const matchSearch = !search || t.full_name.toLowerCase().includes(search.toLowerCase()) ||
      t.club_name?.toLowerCase().includes(search.toLowerCase());
    const matchExpertise = filterExpertise === 'all' || t.expertise?.includes(filterExpertise as TrainerExpertise);
    const matchAvail = filterAvail === 'all' || t.currentAvailability === filterAvail ||
      (filterAvail === 'none' && !t.currentAvailability);
    return matchSearch && matchExpertise && matchAvail;
  });

  const stats = {
    total: trainers.length,
    active: trainers.filter(t => t.is_active).length,
    available: trainers.filter(t => t.currentAvailability === 'disponible').length,
    totalStages: trainers.reduce((acc, t) => acc + (t.stageCount || 0), 0),
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="text-indigo-600" size={26} />
              Suivi des Formateurs
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">Disponibilités, profils et historique des stages animés</p>
          </div>
          <button
            onClick={openCreateTrainer}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} /> Nouveau formateur
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Formateurs', value: stats.total, icon: <UserCheck size={18} />, color: 'text-indigo-600', bg: 'bg-indigo-50' },
            { label: 'Actifs', value: stats.active, icon: <CheckCircle2 size={18} />, color: 'text-emerald-600', bg: 'bg-emerald-50' },
            { label: 'Disponibles', value: stats.available, icon: <Calendar size={18} />, color: 'text-sky-600', bg: 'bg-sky-50' },
            { label: 'Stages animés', value: stats.totalStages, icon: <BookOpen size={18} />, color: 'text-amber-600', bg: 'bg-amber-50' },
          ].map((s, i) => (
            <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className={`${s.bg} ${s.color} p-2 rounded-lg`}>{s.icon}</div>
              <div>
                <div className="text-xl font-bold text-slate-900">{s.value}</div>
                <div className="text-xs text-slate-500">{s.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-5 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher un formateur ou club..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </div>
          <select
            value={filterExpertise}
            onChange={e => setFilterExpertise(e.target.value)}
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
          >
            <option value="all">Toutes disciplines</option>
            {EXPERTISE_OPTIONS.map(e => <option key={e} value={e}>{e}</option>)}
          </select>
          <select
            value={filterAvail}
            onChange={e => setFilterAvail(e.target.value)}
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
          >
            <option value="all">Toutes disponibilités</option>
            {AVAIL_OPTIONS.map(a => <option key={a} value={a}>{AVAIL_CFG[a].label}</option>)}
            <option value="none">Non renseignée</option>
          </select>
          <div className="flex border border-slate-200 rounded-lg overflow-hidden">
            <button onClick={() => setViewMode('grid')} className={`p-2 ${viewMode === 'grid' ? 'bg-indigo-50 text-indigo-600' : 'text-slate-400 hover:bg-slate-50'}`}><LayoutGrid size={16} /></button>
            <button onClick={() => setViewMode('list')} className={`p-2 ${viewMode === 'list' ? 'bg-indigo-50 text-indigo-600' : 'text-slate-400 hover:bg-slate-50'}`}><LayoutList size={16} /></button>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw size={24} className="animate-spin text-indigo-400" />
            <span className="ml-3 text-slate-500">Chargement des formateurs...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 text-slate-400">
            <UserCheck size={40} className="mx-auto mb-3 opacity-30" />
            <p className="font-medium">Aucun formateur trouvé</p>
            <p className="text-sm mt-1">Modifiez vos filtres ou ajoutez un nouveau formateur</p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map(t => <TrainerCard key={t.id} trainer={t} onEdit={openEditTrainer} onDelete={deleteTrainer} onAvail={openAvailModal} onHistory={openHistoryModal} />)}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(t => (
              <TrainerRow
                key={t.id}
                trainer={t}
                expanded={expandedTrainer === t.id}
                onToggle={() => setExpandedTrainer(expandedTrainer === t.id ? null : t.id)}
                onEdit={openEditTrainer}
                onDelete={deleteTrainer}
                onAvail={openAvailModal}
                onHistory={openHistoryModal}
              />
            ))}
          </div>
        )}
      </div>

      {/* Trainer Modal */}
      {showTrainerModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h2 className="font-semibold text-slate-900">{editingTrainer ? 'Modifier le formateur' : 'Nouveau formateur'}</h2>
              <button onClick={() => setShowTrainerModal(false)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nom complet *</label>
                  <input value={trainerForm.full_name} onChange={e => setTrainerForm(f => ({ ...f, full_name: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="Maître / Coach..." />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Club / Structure</label>
                  <input value={trainerForm.club_name} onChange={e => setTrainerForm(f => ({ ...f, club_name: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="Nom du club..." />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input type="email" value={trainerForm.email} onChange={e => setTrainerForm(f => ({ ...f, email: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="email@exemple.com" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Téléphone</label>
                  <input value={trainerForm.phone} onChange={e => setTrainerForm(f => ({ ...f, phone: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="+225 XX XX XX XX XX" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Grade</label>
                  <select value={trainerForm.grade} onChange={e => setTrainerForm(f => ({ ...f, grade: e.target.value as TrainerGrade }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white">
                    {GRADE_OPTIONS.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Licence nationale</label>
                  <input value={trainerForm.national_license} onChange={e => setTrainerForm(f => ({ ...f, national_license: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="FN-XXXX-XXXX" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-2">Disciplines</label>
                <div className="flex flex-wrap gap-2">
                  {EXPERTISE_OPTIONS.map(e => (
                    <button key={e} type="button"
                      onClick={() => setTrainerForm(f => ({
                        ...f,
                        expertise: f.expertise?.includes(e)
                          ? f.expertise.filter(x => x !== e)
                          : [...(f.expertise || []), e]
                      }))}
                      className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${trainerForm.expertise?.includes(e) ? EXPERTISE_COLORS[e] + ' border-transparent' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}
                    >{e}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Biographie</label>
                <textarea value={trainerForm.bio} onChange={e => setTrainerForm(f => ({ ...f, bio: e.target.value }))} rows={3}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none" placeholder="Expérience, parcours..." />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Certifications</label>
                <input value={trainerForm.certifications} onChange={e => setTrainerForm(f => ({ ...f, certifications: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="Licences, diplômes..." />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-slate-100">
              <button onClick={() => setShowTrainerModal(false)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
              <button onClick={saveTrainer} disabled={saving} className="px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium disabled:opacity-50">
                {saving ? 'Enregistrement...' : editingTrainer ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Availability Modal */}
      {showAvailModal && selectedTrainer && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div>
                <h2 className="font-semibold text-slate-900">Disponibilités</h2>
                <p className="text-xs text-slate-500 mt-0.5">{selectedTrainer.full_name}</p>
              </div>
              <button onClick={() => setShowAvailModal(false)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
            </div>
            <div className="p-5">
              {/* Add availability form */}
              <div className="bg-slate-50 rounded-xl p-4 mb-5 border border-slate-200">
                <h3 className="text-sm font-medium text-slate-700 mb-3">Ajouter une période</h3>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Date début</label>
                    <input type="date" value={availForm.date_start} onChange={e => setAvailForm(f => ({ ...f, date_start: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Date fin</label>
                    <input type="date" value={availForm.date_end} onChange={e => setAvailForm(f => ({ ...f, date_end: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                  </div>
                </div>
                <div className="mb-3">
                  <label className="block text-xs text-slate-500 mb-1">Statut</label>
                  <select value={availForm.status} onChange={e => setAvailForm(f => ({ ...f, status: e.target.value as AvailabilityStatus }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white">
                    {AVAIL_OPTIONS.map(a => <option key={a} value={a}>{AVAIL_CFG[a].label}</option>)}
                  </select>
                </div>
                <div className="mb-3">
                  <label className="block text-xs text-slate-500 mb-1">Notes</label>
                  <input value={availForm.notes} onChange={e => setAvailForm(f => ({ ...f, notes: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="Motif, précisions..." />
                </div>
                <button onClick={saveAvailability} disabled={saving} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                  {saving ? 'Ajout...' : 'Ajouter la période'}
                </button>
              </div>

              {/* Existing availabilities */}
              <h3 className="text-sm font-medium text-slate-700 mb-3">Périodes enregistrées</h3>
              {availabilities.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Aucune disponibilité enregistrée</p>
              ) : (
                <div className="space-y-2">
                  {availabilities.map(a => {
                    const cfg = AVAIL_CFG[a.status];
                    return (
                      <div key={a.id} className={`flex items-start justify-between p-3 rounded-lg border ${cfg.bg}`}>
                        <div>
                          <div className={`flex items-center gap-1.5 text-xs font-medium ${cfg.color} mb-1`}>
                            {cfg.icon} {cfg.label}
                          </div>
                          <div className="text-xs text-slate-600">{a.date_start} → {a.date_end}</div>
                          {a.notes && <div className="text-xs text-slate-500 mt-0.5">{a.notes}</div>}
                        </div>
                        <button onClick={() => deleteAvailability(a.id)} className="text-slate-400 hover:text-red-500 ml-2 mt-0.5">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Stage History Modal */}
      {showHistoryModal && selectedTrainer && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div>
                <h2 className="font-semibold text-slate-900">Historique des stages</h2>
                <p className="text-xs text-slate-500 mt-0.5">{selectedTrainer.full_name}</p>
              </div>
              <button onClick={() => setShowHistoryModal(false)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
            </div>
            <div className="p-5">
              {historyLoading ? (
                <div className="flex items-center justify-center py-10">
                  <RefreshCw size={20} className="animate-spin text-indigo-400" />
                  <span className="ml-2 text-sm text-slate-500">Chargement...</span>
                </div>
              ) : stageHistory.length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <BookOpen size={32} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucun stage trouvé pour ce formateur</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {stageHistory.map(s => (
                    <div key={s.id} className="border border-slate-200 rounded-xl p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="font-medium text-slate-900 text-sm">{s.title}</div>
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${EXPERTISE_COLORS[s.stage_type as TrainerExpertise] || 'bg-slate-100 text-slate-600'}`}>{s.stage_type}</span>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{s.level}</span>
                          </div>
                          <div className="flex items-center gap-3 mt-2 text-xs text-slate-500">
                            <span className="flex items-center gap-1"><Calendar size={11} />{s.start_date} → {s.end_date}</span>
                            <span>{s.location}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-lg font-bold text-indigo-600">{s.registrationCount}</div>
                          <div className="text-xs text-slate-400">participants</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function AvailBadge({ status }: { status: AvailabilityStatus | null | undefined }) {
  if (!status) return <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">Non renseignée</span>;
  const cfg = AVAIL_CFG[status];
  return (
    <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium ${cfg.bg} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function TrainerCard({ trainer, onEdit, onDelete, onAvail, onHistory }: {
  trainer: TrainerProfile;
  onEdit: (t: TrainerProfile) => void;
  onDelete: (id: string) => void;
  onAvail: (t: TrainerProfile) => void;
  onHistory: (t: TrainerProfile) => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-sm">
            {trainer.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="font-semibold text-slate-900 text-sm">{trainer.full_name}</div>
            {trainer.grade && <div className="text-xs text-slate-500 flex items-center gap-1"><Star size={10} />{trainer.grade}</div>}
          </div>
        </div>
        <div className="flex gap-1">
          <button onClick={() => onEdit(trainer)} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"><Edit2 size={14} /></button>
          <button onClick={() => onDelete(trainer.id)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={14} /></button>
        </div>
      </div>

      {trainer.club_name && (
        <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-2">
          <Building2 size={11} /> {trainer.club_name}
        </div>
      )}

      <div className="flex flex-wrap gap-1 mb-3">
        {trainer.expertise?.map(e => (
          <span key={e} className={`text-xs px-2 py-0.5 rounded-full font-medium ${EXPERTISE_COLORS[e]}`}>{e}</span>
        ))}
      </div>

      <div className="flex items-center justify-between mb-4">
        <AvailBadge status={trainer.currentAvailability} />
        <div className="text-xs text-slate-500 flex items-center gap-1">
          <BookOpen size={11} /> {trainer.stageCount} stage{(trainer.stageCount || 0) > 1 ? 's' : ''} animé{(trainer.stageCount || 0) > 1 ? 's' : ''}
        </div>
      </div>

      <div className="flex gap-2 pt-3 border-t border-slate-100">
        <button onClick={() => onAvail(trainer)} className="flex-1 flex items-center justify-center gap-1.5 text-xs py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors">
          <Calendar size={12} /> Disponibilités
        </button>
        <button onClick={() => onHistory(trainer)} className="flex-1 flex items-center justify-center gap-1.5 text-xs py-1.5 rounded-lg border border-indigo-200 text-indigo-600 hover:bg-indigo-50 transition-colors">
          <BookOpen size={12} /> Historique
        </button>
      </div>
    </div>
  );
}

function TrainerRow({ trainer, expanded, onToggle, onEdit, onDelete, onAvail, onHistory }: {
  trainer: TrainerProfile;
  expanded: boolean;
  onToggle: () => void;
  onEdit: (t: TrainerProfile) => void;
  onDelete: (id: string) => void;
  onAvail: (t: TrainerProfile) => void;
  onHistory: (t: TrainerProfile) => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center gap-4 p-4 cursor-pointer hover:bg-slate-50" onClick={onToggle}>
        <div className="w-9 h-9 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xs shrink-0">
          {trainer.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-medium text-slate-900 text-sm truncate">{trainer.full_name}</div>
          <div className="text-xs text-slate-500 truncate">{trainer.club_name || '—'} {trainer.grade ? `· ${trainer.grade}` : ''}</div>
        </div>
        <div className="hidden sm:flex flex-wrap gap-1 max-w-[200px]">
          {trainer.expertise?.slice(0, 2).map(e => (
            <span key={e} className={`text-xs px-2 py-0.5 rounded-full font-medium ${EXPERTISE_COLORS[e]}`}>{e}</span>
          ))}
          {(trainer.expertise?.length || 0) > 2 && <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">+{(trainer.expertise?.length || 0) - 2}</span>}
        </div>
        <AvailBadge status={trainer.currentAvailability} />
        <div className="text-xs text-slate-500 hidden md:block shrink-0">{trainer.stageCount} stage{(trainer.stageCount || 0) > 1 ? 's' : ''}</div>
        <div className="flex gap-1 shrink-0">
          <button onClick={e => { e.stopPropagation(); onEdit(trainer); }} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"><Edit2 size={13} /></button>
          <button onClick={e => { e.stopPropagation(); onDelete(trainer.id); }} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={13} /></button>
          {expanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
        </div>
      </div>
      {expanded && (
        <div className="border-t border-slate-100 px-4 py-3 bg-slate-50 flex flex-wrap gap-2">
          {trainer.email && <span className="flex items-center gap-1 text-xs text-slate-600"><Mail size={11} />{trainer.email}</span>}
          {trainer.phone && <span className="flex items-center gap-1 text-xs text-slate-600"><Phone size={11} />{trainer.phone}</span>}
          {trainer.certifications && <span className="flex items-center gap-1 text-xs text-slate-600"><Award size={11} />{trainer.certifications}</span>}
          <div className="w-full flex gap-2 mt-2">
            <button onClick={() => onAvail(trainer)} className="flex items-center gap-1.5 text-xs py-1.5 px-3 rounded-lg border border-slate-200 text-slate-600 hover:bg-white transition-colors">
              <Calendar size={12} /> Disponibilités
            </button>
            <button onClick={() => onHistory(trainer)} className="flex items-center gap-1.5 text-xs py-1.5 px-3 rounded-lg border border-indigo-200 text-indigo-600 hover:bg-white transition-colors">
              <BookOpen size={12} /> Historique stages
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
