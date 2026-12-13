'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Zap, Plus, Users, Trophy, Search, X, Save, Clock, RefreshCw, Loader2, CheckCircle2, AlertCircle, XCircle, Weight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import EventCreateEditModal from '@/components/EventCreateEditModal';

type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'remboursé';
type BoardDifficulty = 'niveau_1' | 'niveau_2' | 'niveau_3' | 'niveau_4' | 'niveau_5';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string;
  date_end: string;
  location: string;
  registration_deadline: string;
}

interface CasseReg {
  id: string;
  competition_id: string;
  club_name: string;
  athlete_name: string;
  athlete_license: string;
  athlete_dob: string | null;
  athlete_gender: string;
  belt_grade: string;
  age_category: string;
  weight_category: string;
  board_difficulty: BoardDifficulty;
  board_count: number;
  technique_type: string;
  coach1_name: string;
  coach1_license: string;
  coach2_name: string;
  coach2_license: string;
  registration_status: RegStatus;
  payment_status: PaymentStatus;
  notes: string;
  created_at: string;
}

const AGE_CATEGORIES = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
const BELT_GRADES = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];
const WEIGHT_CATEGORIES_M = ['-30kg', '-33kg', '-37kg', '-41kg', '-45kg', '-49kg', '-53kg', '-57kg', '-61kg', '-65kg', '-73kg', '+73kg'];
const WEIGHT_CATEGORIES_F = ['-25kg', '-29kg', '-33kg', '-37kg', '-41kg', '-44kg', '-47kg', '-51kg', '-55kg', '-59kg', '-63kg', '+63kg'];
const TECHNIQUE_TYPES = [
  'Coup de pied sauté (Twio)', 'Coup de pied retourné (Dollyo)', 'Coup de pied retourné sauté',
  'Coup de pied circulaire (Naeryo)', 'Coup de pied axe (Naeryo)', 'Coup de pied retourné axe',
  'Coup de pied sauté retourné 360°', 'Combinaison libre',
];

const BOARD_DIFFICULTY_CONFIG: Record<BoardDifficulty, { label: string; color: string; boards: string; emoji: string }> = {
  niveau_1: { label: 'Niveau 1 — Débutant',     color: 'bg-green-100 text-green-700 border-green-200',     boards: '1 planche',  emoji: '🟢' },
  niveau_2: { label: 'Niveau 2 — Intermédiaire', color: 'bg-blue-100 text-blue-700 border-blue-200',       boards: '2 planches', emoji: '🔵' },
  niveau_3: { label: 'Niveau 3 — Avancé',        color: 'bg-yellow-100 text-yellow-700 border-yellow-200', boards: '3 planches', emoji: '🟡' },
  niveau_4: { label: 'Niveau 4 — Expert',         color: 'bg-orange-100 text-orange-700 border-orange-200', boards: '4 planches', emoji: '🟠' },
  niveau_5: { label: 'Niveau 5 — Élite',          color: 'bg-red-100 text-red-700 border-red-200',         boards: '5 planches', emoji: '🔴' },
};

const STATUS_CONFIG: Record<RegStatus, { label: string; color: string; icon: React.ElementType }> = {
  pending:    { label: 'En attente',   color: 'bg-yellow-100 text-yellow-700 border-yellow-200', icon: Clock },
  approved:   { label: 'Approuvé',     color: 'bg-green-100 text-green-700 border-green-200',   icon: CheckCircle2 },
  rejected:   { label: 'Refusé',       color: 'bg-red-100 text-red-700 border-red-200',         icon: XCircle },
  waitlisted: { label: "Liste d'att.", color: 'bg-blue-100 text-blue-700 border-blue-200',      icon: AlertCircle },
};

const PAYMENT_CONFIG: Record<PaymentStatus, { label: string; color: string }> = {
  en_attente: { label: 'En attente', color: 'bg-orange-100 text-orange-700' },
  payé:       { label: 'Payé',       color: 'bg-green-100 text-green-700' },
  exonéré:    { label: 'Exonéré',    color: 'bg-purple-100 text-purple-700' },
  remboursé:  { label: 'Remboursé',  color: 'bg-gray-100 text-gray-600' },
};

const emptyForm = {
  club_name: '', athlete_name: '', athlete_license: '', athlete_dob: '',
  athlete_gender: 'H', belt_grade: '', age_category: '', weight_category: '',
  board_difficulty: 'niveau_1' as BoardDifficulty, board_count: 1,
  technique_type: '', coach1_name: '', coach1_license: '',
  coach2_name: '', coach2_license: '', notes: '',
};

export default function CasseRegistrationManagementPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [activeView, setActiveView] = useState<'list' | 'form'>('list');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [registrations, setRegistrations] = useState<CasseReg[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RegStatus | 'all'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<BoardDifficulty | 'all'>('all');
  const [form, setForm] = useState(emptyForm);

  // Event modal state
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Competition | null>(null);

  const weightCategories = form.athlete_gender === 'F' ? WEIGHT_CATEGORIES_F : WEIGHT_CATEGORIES_M;

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [compRes, regRes] = await Promise.all([
      supabase.from('competitions').select('*').eq('comp_type', 'Cassé').order('date_start', { ascending: false }),
      supabase.from('casse_registrations').select('*').order('created_at', { ascending: false }),
    ]);
    if (compRes.data) {
      setCompetitions(compRes.data);
      if (!selectedComp && compRes.data.length > 0) setSelectedComp(compRes.data[0]);
    }
    if (regRes.data) setRegistrations(regRes.data);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    const ch = supabase.channel('casse-regs-mgmt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_registrations' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const handleSubmit = async () => {
    if (!selectedComp) { addToast({ type: 'error', message: 'Sélectionnez une compétition' }); return; }
    if (!form.club_name.trim()) { addToast({ type: 'error', message: 'Le nom du club est requis' }); return; }
    if (!form.athlete_name.trim()) { addToast({ type: 'error', message: "Le nom de l'athlète est requis" }); return; }
    if (!form.weight_category) { addToast({ type: 'error', message: 'La catégorie de poids est requise' }); return; }

    setSaving(true);
    const payload = {
      competition_id: selectedComp.id,
      club_name: form.club_name,
      athlete_name: form.athlete_name,
      athlete_license: form.athlete_license,
      athlete_dob: form.athlete_dob || null,
      athlete_gender: form.athlete_gender,
      belt_grade: form.belt_grade,
      age_category: form.age_category,
      weight_category: form.weight_category,
      board_difficulty: form.board_difficulty,
      board_count: form.board_count,
      technique_type: form.technique_type,
      coach1_name: form.coach1_name,
      coach1_license: form.coach1_license,
      coach2_name: form.coach2_name,
      coach2_license: form.coach2_license,
      registration_status: 'pending',
      payment_status: 'en_attente',
      notes: form.notes,
      submitted_by: user?.id || null,
    };
    const { error } = await supabase.from('casse_registrations').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Inscription soumise avec succès !' });
    setForm(emptyForm);
    setActiveView('list');
    fetchData();
  };

  const updateStatus = async (id: string, registration_status: RegStatus) => {
    const { error } = await supabase
      .from('casse_registrations')
      .update({ registration_status, reviewed_by: user?.id, reviewed_at: new Date().toISOString() })
      .eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut mis à jour' }); fetchData(); }
  };

  const updatePayment = async (id: string, payment_status: PaymentStatus) => {
    const { error } = await supabase.from('casse_registrations').update({ payment_status }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Paiement mis à jour' }); fetchData(); }
  };

  const deleteReg = async (id: string) => {
    const { error } = await supabase.from('casse_registrations').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Inscription supprimée' }); fetchData(); }
  };

  const compRegs = registrations.filter(r => !selectedComp || r.competition_id === selectedComp.id);
  const filtered = compRegs.filter(r => {
    const matchSearch = !search ||
      r.athlete_name.toLowerCase().includes(search.toLowerCase()) ||
      r.club_name.toLowerCase().includes(search.toLowerCase()) ||
      r.weight_category.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
    const matchDiff = difficultyFilter === 'all' || r.board_difficulty === difficultyFilter;
    return matchSearch && matchStatus && matchDiff;
  });

  const kpis = {
    total:    compRegs.length,
    pending:  compRegs.filter(r => r.registration_status === 'pending').length,
    approved: compRegs.filter(r => r.registration_status === 'approved').length,
    paid:     compRegs.filter(r => r.payment_status === 'payé').length,
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Zap size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Inscriptions aux Compétitions de Casse</h1>
              </div>
              <p className="text-navy-300 text-sm">Gestion des inscriptions — Difficulté des planches, catégorie de poids &amp; suivi paiements</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp?.id || ''}
                onChange={e => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={fetchData}
                className="p-2 rounded-xl bg-white/10 border border-white/20 text-white hover:bg-white/20 transition-all"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
              <button
                onClick={() => { setEditingEvent(null); setShowEventModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/15 border border-white/30 text-white text-sm font-600 hover:bg-white/25 transition-all"
              >
                <Plus size={14} />
                Nouvelle compétition
              </button>
              <button
                onClick={() => setActiveView('form')}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all"
              >
                <Plus size={14} /> Nouvelle inscription
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total inscriptions', value: kpis.total,    icon: Users,        color: 'text-blue-600',   bg: 'bg-blue-50',   border: 'border-blue-100' },
            { label: 'En attente',          value: kpis.pending,  icon: Clock,        color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-100' },
            { label: 'Approuvées',          value: kpis.approved, icon: CheckCircle2, color: 'text-green-600',  bg: 'bg-green-50',  border: 'border-green-100' },
            { label: 'Paiements reçus',     value: kpis.paid,     icon: Trophy,       color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-100' },
          ].map(kpi => (
            <div key={kpi.label} className={`rounded-2xl border ${kpi.border} ${kpi.bg} p-4 flex items-center gap-3`}>
              <div className="p-2.5 rounded-xl bg-white shadow-sm">
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <p className="text-2xl font-800 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {activeView === 'form' ? (
          /* ── Registration Form ── */
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">Nouvelle inscription Casse</h2>
              <button
                onClick={() => setActiveView('list')}
                className="p-2 rounded-xl hover:bg-slate-100 text-navy-400 hover:text-navy-600 transition-all"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-6">

              {/* Board Difficulty Selector */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-2">Difficulté des planches *</label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(Object.keys(BOARD_DIFFICULTY_CONFIG) as BoardDifficulty[]).map(d => {
                    const cfg = BOARD_DIFFICULTY_CONFIG[d];
                    const isSelected = form.board_difficulty === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setForm(p => ({ ...p, board_difficulty: d }))}
                        className={`flex flex-col items-center gap-1.5 px-3 py-3 rounded-xl border text-xs font-600 transition-all ${
                          isSelected
                            ? `${cfg.color} ring-2 ring-offset-1 ring-current`
                            : 'border-navy-200 text-navy-500 hover:border-primary-200 hover:bg-primary-50/30'
                        }`}
                      >
                        <span className="text-lg">{cfg.emoji}</span>
                        <span className="text-center leading-tight">{cfg.boards}</span>
                        <span className="text-center leading-tight font-500 opacity-80">{cfg.label.split(' — ')[1]}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-navy-400 mt-1.5">
                  Sélectionné : <span className="font-600 text-navy-600">{BOARD_DIFFICULTY_CONFIG[form.board_difficulty].label}</span>
                </p>
              </div>

              {/* Athlete Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Club *</label>
                  <input
                    className={inputClass}
                    placeholder="Nom du club"
                    value={form.club_name}
                    onChange={e => setForm(p => ({ ...p, club_name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom de l&apos;athlète *</label>
                  <input
                    className={inputClass}
                    placeholder="Prénom Nom"
                    value={form.athlete_name}
                    onChange={e => setForm(p => ({ ...p, athlete_name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">N° Licence</label>
                  <input
                    className={inputClass}
                    placeholder="Numéro de licence"
                    value={form.athlete_license}
                    onChange={e => setForm(p => ({ ...p, athlete_license: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Date de naissance</label>
                  <input
                    type="date"
                    className={inputClass}
                    value={form.athlete_dob}
                    onChange={e => setForm(p => ({ ...p, athlete_dob: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Genre</label>
                  <select
                    className={inputClass}
                    value={form.athlete_gender}
                    onChange={e => setForm(p => ({ ...p, athlete_gender: e.target.value, weight_category: '' }))}
                  >
                    <option value="H">Homme</option>
                    <option value="F">Femme</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Catégorie d&apos;âge</label>
                  <select
                    className={inputClass}
                    value={form.age_category}
                    onChange={e => setForm(p => ({ ...p, age_category: e.target.value }))}
                  >
                    <option value="">Sélectionner...</option>
                    {AGE_CATEGORIES.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5 flex items-center gap-1.5">
                    <Weight size={13} className="text-navy-400" /> Catégorie de poids *
                  </label>
                  <select
                    className={inputClass}
                    value={form.weight_category}
                    onChange={e => setForm(p => ({ ...p, weight_category: e.target.value }))}
                  >
                    <option value="">Sélectionner...</option>
                    {weightCategories.map(w => <option key={w} value={w}>{w}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Grade / Ceinture</label>
                  <select
                    className={inputClass}
                    value={form.belt_grade}
                    onChange={e => setForm(p => ({ ...p, belt_grade: e.target.value }))}
                  >
                    <option value="">Sélectionner...</option>
                    {BELT_GRADES.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Type de technique</label>
                  <select
                    className={inputClass}
                    value={form.technique_type}
                    onChange={e => setForm(p => ({ ...p, technique_type: e.target.value }))}
                  >
                    <option value="">Sélectionner...</option>
                    {TECHNIQUE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              {/* Coaches */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Coach 1</label>
                  <input
                    className={inputClass}
                    placeholder="Nom du coach"
                    value={form.coach1_name}
                    onChange={e => setForm(p => ({ ...p, coach1_name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Licence Coach 1</label>
                  <input
                    className={inputClass}
                    placeholder="N° licence"
                    value={form.coach1_license}
                    onChange={e => setForm(p => ({ ...p, coach1_license: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Coach 2</label>
                  <input
                    className={inputClass}
                    placeholder="Nom du coach"
                    value={form.coach2_name}
                    onChange={e => setForm(p => ({ ...p, coach2_name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Licence Coach 2</label>
                  <input
                    className={inputClass}
                    placeholder="N° licence"
                    value={form.coach2_license}
                    onChange={e => setForm(p => ({ ...p, coach2_license: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Notes</label>
                <textarea
                  className={`${inputClass} resize-none`}
                  rows={3}
                  placeholder="Remarques ou informations complémentaires..."
                  value={form.notes}
                  onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setActiveView('list')}
                  className="px-5 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-600 hover:bg-slate-50 transition-all"
                >
                  Annuler
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-60"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Soumettre l&apos;inscription
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ── Registration List ── */
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-navy-100">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
                <input
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  placeholder="Rechercher athlète, club, catégorie de poids..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as RegStatus | 'all')}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous statuts</option>
                {(Object.keys(STATUS_CONFIG) as RegStatus[]).map(s => (
                  <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                ))}
              </select>
              <select
                value={difficultyFilter}
                onChange={e => setDifficultyFilter(e.target.value as BoardDifficulty | 'all')}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Toutes difficultés</option>
                {(Object.keys(BOARD_DIFFICULTY_CONFIG) as BoardDifficulty[]).map(d => (
                  <option key={d} value={d}>{BOARD_DIFFICULTY_CONFIG[d].label}</option>
                ))}
              </select>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-primary-400" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16">
                <Zap size={36} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucune inscription trouvée</p>
                <p className="text-navy-400 text-sm mt-1">Créez la première inscription Cassé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-slate-50 border-b border-navy-100">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Club</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Poids</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Difficulté</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Paiement</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filtered.map(reg => {
                      const sc = STATUS_CONFIG[reg.registration_status];
                      const pc = PAYMENT_CONFIG[reg.payment_status];
                      const dc = BOARD_DIFFICULTY_CONFIG[reg.board_difficulty] ?? BOARD_DIFFICULTY_CONFIG['niveau_1'];
                      return (
                        <tr key={reg.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <div>
                              <p className="text-sm font-600 text-navy-800">{reg.athlete_name}</p>
                              <p className="text-xs text-navy-400">{reg.athlete_license || '—'} · {reg.athlete_gender}</p>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-sm text-navy-600">{reg.club_name}</td>
                          <td className="px-4 py-3">
                            <div className="text-xs text-navy-600">
                              <span className="font-600">{reg.age_category || '—'}</span>
                              {reg.belt_grade && <span className="text-navy-400"> · {reg.belt_grade}</span>}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 text-xs font-600 text-navy-700 bg-slate-100 px-2 py-1 rounded-lg">
                              <Weight size={11} className="text-navy-400" />
                              {reg.weight_category || '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-600 px-2 py-1 rounded-lg border ${dc.color}`}>
                              {dc.emoji} {dc.boards}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={reg.registration_status}
                              onChange={e => updateStatus(reg.id, e.target.value as RegStatus)}
                              className={`text-xs font-600 px-2 py-1 rounded-lg border cursor-pointer focus:outline-none ${sc.color}`}
                            >
                              {(Object.keys(STATUS_CONFIG) as RegStatus[]).map(s => (
                                <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={reg.payment_status}
                              onChange={e => updatePayment(reg.id, e.target.value as PaymentStatus)}
                              className={`text-xs font-600 px-2 py-1 rounded-lg cursor-pointer focus:outline-none ${pc.color}`}
                            >
                              {(Object.keys(PAYMENT_CONFIG) as PaymentStatus[]).map(s => (
                                <option key={s} value={s}>{PAYMENT_CONFIG[s].label}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => deleteReg(reg.id)}
                              className="p-1.5 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 transition-all"
                              title="Supprimer"
                            >
                              <X size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Event Create/Edit Modal */}
      {showEventModal && (
        <EventCreateEditModal
          event={editingEvent}
          lockedType="Casse"
          onClose={() => { setShowEventModal(false); setEditingEvent(null); }}
          onSaved={fetchData}
          addToast={addToast}
        />
      )}
    </div>
  );
}
