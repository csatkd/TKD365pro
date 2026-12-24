'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import EntityVisual from '@/components/EntityVisual';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { Users, Search, Plus, RefreshCw, Pencil, Trash2, X, Save, Upload, Download, CheckCircle2, AlertCircle, Clock, TrendingUp, Shield, BarChart2, UserPlus, FileText, Activity, Star } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { issueNextOfficialLicenseNumber } from '@/lib/officialLicense';
import type { FederationRole } from '@/contexts/AuthContext';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type Gender = 'H' | 'F';
type ManageTab = 'list' | 'register' | 'import' | 'performance';

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  status: AthleteStatus;
  age: number;
  gender: Gender;
  weight: string;
  category: string;
  coach: string;
  phone: string;
  join_date: string;
  profile_photo_url?: string | null;
}

interface PerformanceMetric {
  id: string;
  athlete_id: string;
  period_label: string;
  wins: number;
  losses: number;
  draws: number;
  total_matches: number;
  win_rate: number;
  avg_score: number;
  poomsae_avg: number;
}

interface AthleteFormData {
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  status: AthleteStatus;
  age: string;
  gender: Gender;
  weight: string;
  coach: string;
  phone: string;
  join_date: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ALLOWED_ROLES: FederationRole[] = ['coach', 'federation', 'ligue', 'club', 'maitre'];

const BELT_OPTIONS = [
  'Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge',
  '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan',
];

function toBeltId(belt: string): string {
  return belt.toLowerCase().trim().replace(/\s+/g, '').replace(/^([1-9])(?:er|e)?dan$/, '$1dan');
}

function toBeltLabel(belt: string): string {
  const beltId = toBeltId(belt);
  return BELT_OPTIONS.find((option) => toBeltId(option) === beltId) ?? belt;
}

const statusConfig: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-navy-500',  bg: 'bg-slate-100 border border-slate-200', icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',     icon: AlertCircle },
};

const beltColorMap: Record<string, string> = {
  'Blanche':  'bg-gray-100 text-gray-700 border border-gray-300',
  'Jaune':    'bg-yellow-100 text-yellow-800 border border-yellow-300',
  'Orange':   'bg-orange-100 text-orange-800 border border-orange-300',
  'Verte':    'bg-green-100 text-green-800 border border-green-300',
  'Bleue':    'bg-blue-100 text-blue-800 border border-blue-300',
  'Rouge':    'bg-red-100 text-red-800 border border-red-300',
  '1er Dan':  'bg-gray-900 text-white border border-gray-700',
  '2e Dan':   'bg-gray-900 text-white border border-gray-700',
  '3e Dan':   'bg-gray-900 text-white border border-gray-700',
  '4e Dan':   'bg-gray-900 text-white border border-gray-700',
  '5e Dan':   'bg-gray-900 text-white border border-gray-700',
  '6e Dan':   'bg-gray-900 text-white border border-gray-700',
};

function computeCategory(age: number, gender: Gender, weight: string): string {
  const w = parseFloat(weight);
  const g = gender === 'H' ? 'H' : 'F';
  let ageGroup = 'Senior';
  if (age < 12) ageGroup = 'Poussin';
  else if (age < 15) ageGroup = 'Minime';
  else if (age < 18) ageGroup = 'Cadet';
  else if (age < 22) ageGroup = 'Junior';
  if (!w || isNaN(w)) return `${ageGroup} ${g}`;
  const maleWeights = [
    { max: 45, label: '-45kg' }, { max: 48, label: '-48kg' }, { max: 54, label: '-54kg' },
    { max: 58, label: '-58kg' }, { max: 63, label: '-63kg' }, { max: 68, label: '-68kg' },
    { max: 74, label: '-74kg' }, { max: 80, label: '-80kg' }, { max: 87, label: '-87kg' },
    { max: 999, label: '+87kg' },
  ];
  const femaleWeights = [
    { max: 42, label: '-42kg' }, { max: 46, label: '-46kg' }, { max: 49, label: '-49kg' },
    { max: 53, label: '-53kg' }, { max: 57, label: '-57kg' }, { max: 62, label: '-62kg' },
    { max: 67, label: '-67kg' }, { max: 73, label: '-73kg' }, { max: 999, label: '+73kg' },
  ];
  const cats = gender === 'H' ? maleWeights : femaleWeights;
  const cat = cats.find(c => w <= c.max);
  return `${ageGroup} ${g} ${cat?.label || ''}`.trim();
}

const emptyForm: AthleteFormData = {
  name: '', license_no: '', club: '', ligue: '', belt: 'Blanche',
  status: 'actif', age: '', gender: 'H', weight: '', coach: '', phone: '',
  join_date: new Date().toISOString().split('T')[0],
};

// ─── CSV Import helpers ───────────────────────────────────────────────────────

function parseCSV(text: string): Partial<AthleteFormData>[] {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => { obj[h] = vals[i] || ''; });
    return {
      name: obj['name'] || obj['nom'] || '',
      license_no: obj['license_no'] || obj['licence'] || '',
      club: obj['club'] || '',
      ligue: obj['ligue'] || '',
      belt: obj['belt'] || obj['ceinture'] || 'Blanche',
      status: (obj['status'] || obj['statut'] || 'actif') as AthleteStatus,
      age: obj['age'] || '',
      gender: (obj['gender'] || obj['genre'] || 'H') as Gender,
      weight: obj['weight'] || obj['poids'] || '',
      coach: obj['coach'] || '',
      phone: obj['phone'] || obj['telephone'] || '',
      join_date: obj['join_date'] || obj['date_inscription'] || new Date().toISOString().split('T')[0],
    };
  }).filter(r => r.name);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteManagementPage() {
  const supabase = createClient();
  const { user, role, isSuperAdmin } = useAuth();
  const canCreateOfficialAthletes = isSuperAdmin || role === 'federation';
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard(ALLOWED_ROLES);
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ManageTab>('list');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetric[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // List tab state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [beltFilter, setBeltFilter] = useState<string>('all');
  const [genderFilter, setGenderFilter] = useState<string>('all');
  const [editingAthlete, setEditingAthlete] = useState<Athlete | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState<AthleteFormData>(emptyForm);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Register tab state
  const [registerForm, setRegisterForm] = useState<AthleteFormData>(emptyForm);

  // Import tab state
  const [csvText, setCsvText] = useState('');
  const [importPreview, setImportPreview] = useState<Partial<AthleteFormData>[]>([]);
  const [importing, setImporting] = useState(false);

  // ─── Data fetching ──────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('athletes').select('*').order('name');
    if (error) addToast({ type: 'error', message: error.message });
    else setAthletes(((data as Athlete[]) || []).map((athlete) => ({
      ...athlete,
      belt: toBeltLabel(athlete.belt),
    })));
    setLoading(false);
  }, []);

  const fetchMetrics = useCallback(async () => {
    const { data, error } = await supabase
      .from('athlete_performance_metrics')
      .select('*')
      .order('period_label', { ascending: false });
    if (!error) setMetrics((data as PerformanceMetric[]) || []);
  }, []);

  useEffect(() => {
    if (isAuthorized) {
      fetchAthletes();
      fetchMetrics();
    }
  }, [isAuthorized, fetchAthletes, fetchMetrics]);

  // ─── Register ───────────────────────────────────────────────────────────────

  const handleRegister = async () => {
    if (!canCreateOfficialAthletes) {
      addToast({ type: 'error', message: 'La création de nouveaux profils est réservée à la Fédération.' });
      return;
    }
    if (!registerForm.name.trim()) {
      addToast({ type: 'error', message: 'Le nom est obligatoire.' });
      return;
    }
    setSaving(true);
    let licenseNumber: string;
    try {
      licenseNumber = await issueNextOfficialLicenseNumber();
    } catch (error) {
      setSaving(false);
      addToast({
        type: 'error',
        message: error instanceof Error ? error.message : 'Attribution automatique de la licence impossible.',
      });
      return;
    }
    const age = parseInt(registerForm.age) || 0;
    const payload = {
      name: uppercasePersonName(registerForm.name.trim()),
      license_no: licenseNumber,
      club: registerForm.club.trim(),
      ligue: registerForm.ligue.trim(),
      belt: toBeltId(registerForm.belt),
      status: registerForm.status,
      age,
      gender: registerForm.gender,
      weight: registerForm.weight,
      category: computeCategory(age, registerForm.gender, registerForm.weight),
      coach: uppercasePersonName(registerForm.coach.trim()),
      phone: registerForm.phone.trim(),
      join_date: registerForm.join_date,
    };
    const { error } = await supabase.from('athletes').insert(payload);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: `Athlète "${registerForm.name}" enregistré. Licence ${licenseNumber} attribuée automatiquement.` });
      setRegisterForm(emptyForm);
      fetchAthletes();
      setActiveTab('list');
    }
  };

  // ─── Edit ────────────────────────────────────────────────────────────────────

  const openEdit = (a: Athlete) => {
    setEditingAthlete(a);
    setEditForm({
      name: a.name, license_no: a.license_no, club: a.club, ligue: a.ligue,
      belt: a.belt, status: a.status, age: String(a.age), gender: a.gender,
      weight: a.weight, coach: a.coach, phone: a.phone, join_date: a.join_date,
    });
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    if (!editingAthlete) return;
    setSaving(true);
    const age = parseInt(editForm.age) || 0;
    const payload = {
      name: uppercasePersonName(editForm.name.trim()),
      license_no: editForm.license_no.trim(),
      club: editForm.club.trim(),
      ligue: editForm.ligue.trim(),
      belt: toBeltId(editForm.belt),
      status: editForm.status,
      age,
      gender: editForm.gender,
      weight: editForm.weight,
      category: computeCategory(age, editForm.gender, editForm.weight),
      coach: uppercasePersonName(editForm.coach.trim()),
      phone: editForm.phone.trim(),
      join_date: editForm.join_date,
    };
    const { error } = await supabase.from('athletes').update(payload).eq('id', editingAthlete.id);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Profil mis à jour.' });
      setShowEditModal(false);
      setEditingAthlete(null);
      fetchAthletes();
    }
  };

  // ─── Delete ──────────────────────────────────────────────────────────────────

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('athletes').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Athlète supprimé.' });
      setDeleteConfirmId(null);
      fetchAthletes();
    }
  };

  // ─── CSV Import ──────────────────────────────────────────────────────────────

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      setCsvText(text);
      setImportPreview(parseCSV(text));
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!canCreateOfficialAthletes) {
      addToast({ type: 'error', message: 'L’importation de profils est réservée à la Fédération.' });
      return;
    }
    if (!importPreview.length) return;
    setImporting(true);
    let successCount = 0;
    let errorCount = 0;
    for (const row of importPreview) {
      const age = parseInt(row.age || '0') || 0;
      const gender = (row.gender || 'H') as Gender;
      const payload = {
        name: uppercasePersonName(row.name || ''),
        license_no: row.license_no || '',
        club: row.club || '',
        ligue: row.ligue || '',
        belt: row.belt ? toBeltId(row.belt) : 'blanche',
        status: (row.status || 'actif') as AthleteStatus,
        age,
        gender,
        weight: row.weight || '',
        category: computeCategory(age, gender, row.weight || ''),
        coach: uppercasePersonName(row.coach || ''),
        phone: row.phone || '',
        join_date: row.join_date || new Date().toISOString().split('T')[0],
      };
      const { error } = await supabase.from('athletes').insert(payload);
      if (error) errorCount++;
      else successCount++;
    }
    setImporting(false);
    addToast({
      type: errorCount === 0 ? 'success' : 'error',
      message: `${successCount} athlète(s) importé(s)${errorCount > 0 ? `, ${errorCount} erreur(s)` : ''}.`,
    });
    if (successCount > 0) {
      setCsvText('');
      setImportPreview([]);
      fetchAthletes();
    }
  };

  const downloadTemplate = () => {
    const csv = 'name,license_no,club,ligue,belt,status,age,gender,weight,coach,phone,join_date\nAli Hassan,TKD-001,Club Atlas,Ligue Nord,Bleue,actif,18,H,68,Coach Karim,0600000001,2024-01-15\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'athletes_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // ─── Filtered list ───────────────────────────────────────────────────────────

  const filtered = athletes.filter(a => {
    const matchSearch = !search ||
      a.name?.toLowerCase().includes(search.toLowerCase()) ||
      a.license_no?.toLowerCase().includes(search.toLowerCase()) ||
      a.club?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    const matchBelt = beltFilter === 'all' || a.belt === beltFilter;
    const matchGender = genderFilter === 'all' || a.gender === genderFilter;
    return matchSearch && matchStatus && matchBelt && matchGender;
  });

  // ─── KPIs ────────────────────────────────────────────────────────────────────

  const kpis = {
    total: athletes.length,
    actif: athletes.filter(a => a.status === 'actif').length,
    dans: athletes.filter(a => a.belt?.includes('Dan')).length,
    avgWinRate: metrics.length
      ? Math.round(metrics.reduce((s, m) => s + (m.win_rate || 0), 0) / metrics.length)
      : 0,
  };

  // ─── Shared form renderer ────────────────────────────────────────────────────

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';
  const labelClass = 'block text-xs font-semibold text-navy-600 mb-1.5 uppercase tracking-wide';

  const renderAthleteForm = (
    form: AthleteFormData,
    setForm: React.Dispatch<React.SetStateAction<AthleteFormData>>,
    onSubmit: () => void,
    submitLabel: string
  ) => (
    <div className="space-y-6">
      {/* Personal Info */}
      <div>
        <h3 className="text-sm font-bold text-navy-700 mb-4 flex items-center gap-2">
          <Users className="w-4 h-4 text-primary-500" />
          Informations Personnelles
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Nom complet *</label>
            <input className={inputClass} placeholder="Prénom Nom" value={form.name} onChange={e => setForm(f => ({ ...f, name: uppercasePersonName(e.target.value) }))} />
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
            Le numéro de licence officiel sera attribué automatiquement par la Fédération à l’enregistrement.
          </div>
          <div>
            <label className={labelClass}>Âge</label>
            <input type="number" min="5" max="80" className={inputClass} placeholder="18" value={form.age} onChange={e => setForm(f => ({ ...f, age: e.target.value }))} />
          </div>
          <div>
            <label className={labelClass}>Genre</label>
            <select className={inputClass} value={form.gender} onChange={e => setForm(f => ({ ...f, gender: e.target.value as Gender }))}>
              <option value="H">Homme</option>
              <option value="F">Femme</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Poids (kg)</label>
            <input type="number" min="20" max="200" className={inputClass} placeholder="68" value={form.weight} onChange={e => setForm(f => ({ ...f, weight: e.target.value }))} />
          </div>
          <div>
            <label className={labelClass}>Téléphone</label>
            <input className={inputClass} placeholder="06XXXXXXXX" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          </div>
        </div>
      </div>

      {/* Club & Belt */}
      <div>
        <h3 className="text-sm font-bold text-navy-700 mb-4 flex items-center gap-2">
          <Shield className="w-4 h-4 text-primary-500" />
          Affiliation & Niveau
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Club</label>
            <input className={inputClass} placeholder="Nom du club" value={form.club} onChange={e => setForm(f => ({ ...f, club: e.target.value }))} />
          </div>
          <div>
            <label className={labelClass}>Ligue</label>
            <input className={inputClass} placeholder="Ligue régionale" value={form.ligue} onChange={e => setForm(f => ({ ...f, ligue: e.target.value }))} />
          </div>
          <div>
            <label className={labelClass}>Ceinture</label>
            <select className={inputClass} value={form.belt} onChange={e => setForm(f => ({ ...f, belt: e.target.value }))}>
              {BELT_OPTIONS.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass}>Statut</label>
            <select className={inputClass} value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as AthleteStatus }))}>
              <option value="actif">Actif</option>
              <option value="inactif">Inactif</option>
              <option value="suspendu">Suspendu</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Coach</label>
            <input className={inputClass} placeholder="Nom du coach" value={form.coach} onChange={e => setForm(f => ({ ...f, coach: uppercasePersonName(e.target.value) }))} />
          </div>
          <div>
            <label className={labelClass}>Date d'inscription</label>
            <input type="date" className={inputClass} value={form.join_date} onChange={e => setForm(f => ({ ...f, join_date: e.target.value }))} />
          </div>
        </div>
      </div>

      {/* Auto-computed category */}
      {(form.age || form.weight) && (
        <div className="bg-primary-50 border border-primary-200 rounded-xl px-4 py-3 flex items-center gap-3">
          <Star className="w-4 h-4 text-primary-500 shrink-0" />
          <div>
            <span className="text-xs font-semibold text-primary-700 uppercase tracking-wide">Catégorie calculée automatiquement : </span>
            <span className="text-sm font-bold text-primary-800">
              {computeCategory(parseInt(form.age) || 0, form.gender, form.weight)}
            </span>
          </div>
        </div>
      )}

      <div className="flex justify-end pt-2">
        <button
          onClick={onSubmit}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-semibold text-sm transition-all disabled:opacity-50 shadow-sm"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {submitLabel}
        </button>
      </div>
    </div>
  );

  // ─── Guard ───────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <RefreshCw className="w-6 h-6 animate-spin text-primary-500" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center">
              <Users className="w-5 h-5 text-primary-600" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-navy-900">Gestion des Athlètes</h1>
              <p className="text-sm text-navy-500">Enregistrement, import et suivi des profils athlètes</p>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total Athlètes', value: kpis.total, icon: Users, color: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-200' },
            { label: 'Actifs', value: kpis.actif, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200' },
            { label: 'Ceintures Noires', value: kpis.dans, icon: Shield, color: 'text-gray-700', bg: 'bg-gray-100', border: 'border-gray-300' },
            { label: 'Taux Victoire Moy.', value: `${kpis.avgWinRate}%`, icon: TrendingUp, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
          ].map(({ label, value, icon: Icon, color, bg, border }) => (
            <div key={label} className={`${bg} border ${border} rounded-2xl p-4 flex items-center gap-3`}>
              <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center`}>
                <Icon className={`w-5 h-5 ${color}`} />
              </div>
              <div>
                <p className="text-xs font-semibold text-navy-500 uppercase tracking-wide">{label}</p>
                <p className={`text-2xl font-bold ${color}`}>{value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-navy-100 rounded-2xl p-1.5 mb-6 w-fit shadow-sm">
          {([
            { key: 'list', label: 'Gérer', icon: Users },
            ...(canCreateOfficialAthletes ? [
              { key: 'register' as const, label: 'Enregistrer', icon: UserPlus },
              { key: 'import' as const, label: 'Importer CSV', icon: Upload },
            ] : []),
            { key: 'performance', label: 'Performance', icon: BarChart2 },
          ] as { key: ManageTab; label: string; icon: React.ElementType }[]).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                activeTab === key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-navy-500 hover:text-navy-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ── Tab: List ─────────────────────────────────────────────────────── */}
        {activeTab === 'list' && (
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
            {/* Toolbar */}
            <div className="p-4 border-b border-navy-100 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
                <input
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  placeholder="Rechercher par nom, licence, club…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
              <select className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="all">Tous statuts</option>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
              <select className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300" value={beltFilter} onChange={e => setBeltFilter(e.target.value)}>
                <option value="all">Toutes ceintures</option>
                {BELT_OPTIONS.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
              <select className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300" value={genderFilter} onChange={e => setGenderFilter(e.target.value)}>
                <option value="all">Tous genres</option>
                <option value="H">Homme</option>
                <option value="F">Femme</option>
              </select>
              <button onClick={fetchAthletes} className="p-2.5 rounded-xl border border-navy-200 text-navy-500 hover:text-primary-600 hover:border-primary-300 transition-all bg-white">
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button onClick={() => setActiveTab('register')} className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-sm font-semibold transition-all shadow-sm">
                <Plus className="w-4 h-4" />
                Nouvel athlète
              </button>
            </div>

            {/* Table */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw className="w-6 h-6 animate-spin text-primary-400" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                <Users className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">Aucun athlète trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-navy-100">
                      {['Nom', 'Licence', 'Club / Ligue', 'Ceinture', 'Catégorie', 'Coach', 'Statut', 'Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-bold text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filtered.map(a => {
                      const sc = statusConfig[a.status] || statusConfig.inactif;
                      const StatusIcon = sc.icon;
                      const beltClass = beltColorMap[a.belt] || 'bg-gray-100 text-gray-700 border border-gray-200';
                      return (
                        <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <EntityVisual kind="athlete" name={a.name} imageUrl={a.profile_photo_url} className="h-8 w-8 shrink-0" shape="square" />
                              <div>
                                <div className="font-semibold text-navy-800">{a.name}</div>
                                <div className="text-xs text-navy-400">{a.gender === 'H' ? 'Homme' : 'Femme'} · {a.age} ans · {a.weight ? `${a.weight} kg` : '—'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-navy-600 font-mono text-xs">{a.license_no || '—'}</td>
                          <td className="px-4 py-3">
                            <div className="text-navy-700 font-medium">{a.club || '—'}</div>
                            <div className="text-xs text-navy-400">{a.ligue || ''}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold ${beltClass}`}>
                              {a.belt || '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-navy-600">{a.category || '—'}</td>
                          <td className="px-4 py-3 text-xs text-navy-600">{a.coach || '—'}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${sc.bg} ${sc.color}`}>
                              <StatusIcon className="w-3 h-3" />
                              {sc.label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              <button onClick={() => openEdit(a)} className="p-1.5 rounded-lg text-navy-400 hover:text-primary-600 hover:bg-primary-50 transition-all">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {deleteConfirmId === a.id ? (
                                <div className="flex items-center gap-1">
                                  <button onClick={() => handleDelete(a.id)} className="px-2 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-all">Confirmer</button>
                                  <button onClick={() => setDeleteConfirmId(null)} className="px-2 py-1 rounded-lg bg-slate-100 text-navy-600 text-xs font-semibold hover:bg-slate-200 transition-all">Annuler</button>
                                </div>
                              ) : (
                                <button onClick={() => setDeleteConfirmId(a.id)} className="p-1.5 rounded-lg text-navy-400 hover:text-red-600 hover:bg-red-50 transition-all">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="px-4 py-3 border-t border-navy-100 text-xs text-navy-400 bg-slate-50">
                  {filtered.length} athlète(s) affiché(s) sur {athletes.length} total
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Register ─────────────────────────────────────────────────── */}
        {activeTab === 'register' && canCreateOfficialAthletes && (
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center">
                <UserPlus className="w-4 h-4 text-primary-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-navy-800">Enregistrer un nouvel athlète</h2>
                <p className="text-xs text-navy-500">Remplissez le formulaire pour créer un profil athlète</p>
              </div>
            </div>
            {renderAthleteForm(registerForm, setRegisterForm, handleRegister, 'Enregistrer l\'athlète')}
          </div>
        )}

        {/* ── Tab: Import ───────────────────────────────────────────────────── */}
        {activeTab === 'import' && canCreateOfficialAthletes && (
          <div className="space-y-6">
            {/* Instructions */}
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center">
                  <Upload className="w-4 h-4 text-blue-600" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-navy-800">Import CSV</h2>
                  <p className="text-xs text-navy-500">Importez plusieurs athlètes depuis un fichier CSV</p>
                </div>
              </div>

              <div className="bg-slate-50 border border-navy-100 rounded-xl p-4 mb-5">
                <p className="text-xs font-semibold text-navy-600 mb-2 uppercase tracking-wide">Colonnes attendues :</p>
                <div className="flex flex-wrap gap-2">
                  {['name', 'license_no', 'club', 'ligue', 'belt', 'status', 'age', 'gender', 'weight', 'coach', 'phone', 'join_date'].map(col => (
                    <span key={col} className="px-2.5 py-1 bg-white border border-navy-200 rounded-lg text-xs font-mono text-navy-700">{col}</span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <label className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-sm font-semibold cursor-pointer transition-all shadow-sm">
                  <Upload className="w-4 h-4" />
                  Choisir un fichier CSV
                  <input type="file" accept=".csv" className="hidden" onChange={handleFileUpload} />
                </label>
                <button onClick={downloadTemplate} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-navy-200 hover:border-primary-300 text-navy-700 rounded-xl text-sm font-semibold transition-all">
                  <Download className="w-4 h-4" />
                  Télécharger le modèle
                </button>
              </div>
            </div>

            {/* Preview */}
            {importPreview.length > 0 && (
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-navy-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary-500" />
                    <span className="text-sm font-bold text-navy-800">{importPreview.length} athlète(s) détecté(s)</span>
                  </div>
                  <button
                    onClick={handleImport}
                    disabled={importing}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-semibold transition-all disabled:opacity-50 shadow-sm"
                  >
                    {importing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Confirmer l'import
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-navy-100">
                        {['Nom', 'Licence', 'Club', 'Ceinture', 'Âge', 'Genre', 'Poids', 'Coach'].map(h => (
                          <th key={h} className="px-3 py-2.5 text-left font-bold text-navy-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {importPreview.slice(0, 20).map((row, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-navy-800">{row.name}</td>
                          <td className="px-3 py-2 text-navy-500 font-mono">{row.license_no || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.club || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.belt || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.age || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.gender || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.weight ? `${row.weight} kg` : '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.coach || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {importPreview.length > 20 && (
                    <div className="px-4 py-2 text-xs text-navy-400 bg-slate-50 border-t border-navy-100">
                      … et {importPreview.length - 20} ligne(s) supplémentaire(s)
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Performance ──────────────────────────────────────────────── */}
        {activeTab === 'performance' && (
          <div className="space-y-6">
            {/* Summary cards per athlete */}
            {athletes.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm flex flex-col items-center justify-center py-16 text-navy-400">
                <Activity className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">Aucune donnée de performance disponible</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {athletes.filter(a => a.status === 'actif').map(a => {
                  const athleteMetrics = metrics.filter(m => m.athlete_id === a.id);
                  const latest = athleteMetrics[0];
                  const totalWins = athleteMetrics.reduce((s, m) => s + (m.wins || 0), 0);
                  const totalLosses = athleteMetrics.reduce((s, m) => s + (m.losses || 0), 0);
                  const totalMatches = athleteMetrics.reduce((s, m) => s + (m.total_matches || 0), 0);
                  const winRate = totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;
                  const beltClass = beltColorMap[a.belt] || 'bg-gray-100 text-gray-700 border border-gray-200';

                  return (
                    <div key={a.id} className="bg-white rounded-2xl border border-navy-100 shadow-sm p-5 hover:shadow-md transition-shadow">
                      <div className="flex items-start justify-between mb-4">
                        <div className="flex items-center gap-3">
                          <EntityVisual kind="athlete" name={a.name} imageUrl={a.profile_photo_url} className="h-10 w-10 shrink-0" shape="square" />
                          <div>
                          <h3 className="font-bold text-navy-800 text-sm">{a.name}</h3>
                          <p className="text-xs text-navy-400 mt-0.5">{a.club || '—'} · {a.category || '—'}</p>
                          </div>
                        </div>
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold ${beltClass}`}>
                          {a.belt || '—'}
                        </span>
                      </div>

                      {/* Stats row */}
                      <div className="grid grid-cols-4 gap-2 mb-4">
                        {[
                          { label: 'V', value: totalWins, color: 'text-green-700 bg-green-50' },
                          { label: 'D', value: totalLosses, color: 'text-red-700 bg-red-50' },
                          { label: 'N', value: athleteMetrics.reduce((s, m) => s + (m.draws || 0), 0), color: 'text-navy-600 bg-slate-100' },
                          { label: 'Total', value: totalMatches, color: 'text-blue-700 bg-blue-50' },
                        ].map(({ label, value, color }) => (
                          <div key={label} className={`rounded-xl p-2 text-center ${color}`}>
                            <p className="text-lg font-bold">{value}</p>
                            <p className="text-xs font-semibold opacity-70">{label}</p>
                          </div>
                        ))}
                      </div>

                      {/* Win rate bar */}
                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <span className="text-xs font-semibold text-navy-500">Taux de victoire</span>
                          <span className={`text-sm font-bold ${winRate >= 60 ? 'text-green-600' : winRate >= 40 ? 'text-amber-600' : 'text-red-600'}`}>
                            {winRate}%
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${winRate >= 60 ? 'bg-green-500' : winRate >= 40 ? 'bg-amber-500' : 'bg-red-500'}`}
                            style={{ width: `${winRate}%` }}
                          />
                        </div>
                      </div>

                      {latest && (
                        <div className="mt-3 pt-3 border-t border-navy-50 flex items-center justify-between text-xs text-navy-400">
                          <span>Score moy. : <span className="font-semibold text-navy-600">{latest.avg_score?.toFixed(1) || '—'}</span></span>
                          <span>Poomsae : <span className="font-semibold text-navy-600">{latest.poomsae_avg?.toFixed(1) || '—'}</span></span>
                          <span className="text-navy-300">{latest.period_label}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Edit Modal ─────────────────────────────────────────────────────── */}
      {showEditModal && editingAthlete && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center">
                  <Pencil className="w-4 h-4 text-primary-600" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-navy-800">Modifier le profil</h2>
                  <p className="text-xs text-navy-500">{editingAthlete.name}</p>
                </div>
              </div>
              <button onClick={() => { setShowEditModal(false); setEditingAthlete(null); }} className="p-2 rounded-xl text-navy-400 hover:text-navy-700 hover:bg-slate-100 transition-all">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">
              {renderAthleteForm(editForm, setEditForm, handleSaveEdit, 'Sauvegarder les modifications')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
