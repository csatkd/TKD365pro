'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Star, Plus, Users, Trophy, Search, X, Save, Clock, RefreshCw, Upload, Image as ImageIcon, Loader2, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';

type RegType = 'individual' | 'pair' | 'team';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'remboursé';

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

interface PoomsaeReg {
  id: string;
  competition_id: string;
  club_name: string;
  registrant_type: RegType;
  athlete_name: string;
  athlete_license: string;
  athlete_dob: string | null;
  athlete_gender: string;
  belt_grade: string;
  age_category: string;
  poomsae_pattern: string;
  id_photo_url: string | null;
  coach1_name: string;
  coach1_license: string;
  coach2_name: string;
  coach2_license: string;
  team_name: string;
  team_members: { name: string; license: string; belt: string }[];
  pair_partner_name: string;
  pair_partner_license: string;
  registration_status: RegStatus;
  payment_status: PaymentStatus;
  notes: string;
  created_at: string;
}

const AGE_CATEGORIES = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
const BELT_GRADES = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];
const POOMSAE_PATTERNS = [
  'Taegeuk 1 Jang', 'Taegeuk 2 Jang', 'Taegeuk 3 Jang', 'Taegeuk 4 Jang',
  'Taegeuk 5 Jang', 'Taegeuk 6 Jang', 'Taegeuk 7 Jang', 'Taegeuk 8 Jang',
  'Koryo', 'Keumgang', 'Taebaek', 'Pyongwon', 'Sipjin', 'Jitae', 'Cheonkwon', 'Hansu', 'Ilyeo',
];

const STATUS_CONFIG: Record<RegStatus, { label: string; color: string; icon: React.ElementType }> = {
  pending:    { label: 'En attente',  color: 'bg-yellow-100 text-yellow-700 border-yellow-200', icon: Clock },
  approved:   { label: 'Approuvé',    color: 'bg-green-100 text-green-700 border-green-200',   icon: CheckCircle2 },
  rejected:   { label: 'Refusé',      color: 'bg-red-100 text-red-700 border-red-200',         icon: XCircle },
  waitlisted: { label: 'Liste d\'att.', color: 'bg-blue-100 text-blue-700 border-blue-200',    icon: AlertCircle },
};

const PAYMENT_CONFIG: Record<PaymentStatus, { label: string; color: string }> = {
  en_attente: { label: 'En attente', color: 'bg-orange-100 text-orange-700' },
  payé:       { label: 'Payé',       color: 'bg-green-100 text-green-700' },
  exonéré:    { label: 'Exonéré',    color: 'bg-purple-100 text-purple-700' },
  remboursé:  { label: 'Remboursé',  color: 'bg-gray-100 text-gray-600' },
};

const TYPE_CONFIG: Record<RegType, { label: string; icon: string }> = {
  individual: { label: 'Individuel', icon: '🥋' },
  pair:       { label: 'Paire',      icon: '👥' },
  team:       { label: 'Équipe',     icon: '🏆' },
};

export default function PoomsaeRegistrationManagementPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [activeView, setActiveView] = useState<'list' | 'form'>('list');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [registrations, setRegistrations] = useState<PoomsaeReg[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RegStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<RegType | 'all'>('all');
  const [selectedReg, setSelectedReg] = useState<PoomsaeReg | null>(null);

  // Photo upload
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [regType, setRegType] = useState<RegType>('individual');
  const [form, setForm] = useState({
    club_name: '', athlete_name: '', athlete_license: '', athlete_dob: '',
    athlete_gender: 'H', belt_grade: '', age_category: '', poomsae_pattern: '',
    coach1_name: '', coach1_license: '', coach2_name: '', coach2_license: '',
    team_name: '', pair_partner_name: '', pair_partner_license: '', notes: '',
  });
  const [teamMembers, setTeamMembers] = useState<{ name: string; license: string; belt: string }[]>([
    { name: '', license: '', belt: '' }
  ]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [compRes, regRes] = await Promise.all([
      supabase.from('competitions').select('*').eq('comp_type', 'Poomsae').order('date_start', { ascending: false }),
      supabase.from('poomsae_registrations').select('*').order('created_at', { ascending: false }),
    ]);
    if (compRes.data) { setCompetitions(compRes.data); if (!selectedComp && compRes.data.length > 0) setSelectedComp(compRes.data[0]); }
    if (regRes.data) setRegistrations(regRes.data);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    const ch = supabase.channel('poomsae-regs-mgmt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poomsae_registrations' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { addToast({ type: 'error', message: 'La photo ne doit pas dépasser 5 Mo' }); return; }
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onloadend = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const uploadPhoto = async (): Promise<string | null> => {
    if (!photoFile) return null;
    setUploadingPhoto(true);
    try {
      const ext = photoFile.name.split('.').pop();
      const fileName = `poomsae/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('id-photos').upload(fileName, photoFile, { upsert: true });
      if (error) throw error;
      const { data: urlData } = supabase.storage.from('id-photos').getPublicUrl(fileName);
      return urlData?.publicUrl || null;
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur upload: ${err.message}` });
      return null;
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedComp) { addToast({ type: 'error', message: 'Sélectionnez une compétition' }); return; }
    if (!form.club_name.trim()) { addToast({ type: 'error', message: 'Le nom du club est requis' }); return; }
    if (regType === 'individual' && !form.athlete_name.trim()) { addToast({ type: 'error', message: 'Le nom de l\'athlète est requis' }); return; }
    if (regType === 'team' && !form.team_name.trim()) { addToast({ type: 'error', message: 'Le nom de l\'équipe est requis' }); return; }

    setSaving(true);
    const uploadedPhotoUrl = await uploadPhoto();
    const payload = {
      competition_id: selectedComp.id,
      club_name: form.club_name,
      registrant_type: regType,
      athlete_name: form.athlete_name,
      athlete_license: form.athlete_license,
      athlete_dob: form.athlete_dob || null,
      athlete_gender: form.athlete_gender,
      belt_grade: form.belt_grade,
      age_category: form.age_category,
      poomsae_pattern: form.poomsae_pattern,
      id_photo_url: uploadedPhotoUrl,
      coach1_name: form.coach1_name,
      coach1_license: form.coach1_license,
      coach2_name: form.coach2_name,
      coach2_license: form.coach2_license,
      team_name: regType === 'team' ? form.team_name : '',
      team_members: regType === 'team' ? teamMembers : [],
      pair_partner_name: regType === 'pair' ? form.pair_partner_name : '',
      pair_partner_license: regType === 'pair' ? form.pair_partner_license : '',
      registration_status: 'pending',
      payment_status: 'en_attente',
      notes: form.notes,
      submitted_by: user?.id || null,
    };
    const { error } = await supabase.from('poomsae_registrations').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Inscription soumise avec succès !' });
    setForm({ club_name: '', athlete_name: '', athlete_license: '', athlete_dob: '', athlete_gender: 'H', belt_grade: '', age_category: '', poomsae_pattern: '', coach1_name: '', coach1_license: '', coach2_name: '', coach2_license: '', team_name: '', pair_partner_name: '', pair_partner_license: '', notes: '' });
    setTeamMembers([{ name: '', license: '', belt: '' }]);
    setPhotoFile(null); setPhotoPreview(null);
    setActiveView('list'); fetchData();
  };

  const updateStatus = async (id: string, registration_status: RegStatus) => {
    const { error } = await supabase.from('poomsae_registrations').update({ registration_status, reviewed_by: user?.id, reviewed_at: new Date().toISOString() }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut mis à jour' }); fetchData(); }
  };

  const updatePayment = async (id: string, payment_status: PaymentStatus) => {
    const { error } = await supabase.from('poomsae_registrations').update({ payment_status }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Paiement mis à jour' }); fetchData(); }
  };

  const deleteReg = async (id: string) => {
    const { error } = await supabase.from('poomsae_registrations').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Inscription supprimée' }); setSelectedReg(null); fetchData(); }
  };

  const compRegs = registrations.filter(r => !selectedComp || r.competition_id === selectedComp.id);
  const filtered = compRegs.filter(r => {
    const matchSearch = !search || r.athlete_name.toLowerCase().includes(search.toLowerCase()) || r.club_name.toLowerCase().includes(search.toLowerCase()) || r.team_name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
    const matchType = typeFilter === 'all' || r.registrant_type === typeFilter;
    return matchSearch && matchStatus && matchType;
  });

  const kpis = {
    total: compRegs.length,
    pending: compRegs.filter(r => r.registration_status === 'pending').length,
    approved: compRegs.filter(r => r.registration_status === 'approved').length,
    paid: compRegs.filter(r => r.payment_status === 'payé').length,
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
                  <Star size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Inscriptions Poomsae</h1>
              </div>
              <p className="text-navy-300 text-sm">Gestion des formulaires d'inscription — Individuel, Paire & Équipe</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp?.id || ''}
                onChange={e => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={fetchData} className="p-2 rounded-xl bg-white/10 border border-white/20 text-white hover:bg-white/20 transition-all">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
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
            { label: 'Total inscriptions', value: kpis.total, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-100' },
            { label: 'En attente', value: kpis.pending, icon: Clock, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-100' },
            { label: 'Approuvées', value: kpis.approved, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-100' },
            { label: 'Paiements reçus', value: kpis.paid, icon: Trophy, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-100' },
          ].map(kpi => (
            <div key={kpi.label} className={`rounded-2xl border ${kpi.border} ${kpi.bg} p-4 flex items-center gap-3`}>
              <div className={`p-2.5 rounded-xl bg-white shadow-sm`}>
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
              <h2 className="text-lg font-700 text-navy-800">Nouvelle inscription Poomsae</h2>
              <button onClick={() => setActiveView('list')} className="p-2 rounded-xl hover:bg-slate-100 text-navy-400 hover:text-navy-600 transition-all">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-6">
              {/* Type selector */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-2">Type d'inscription</label>
                <div className="flex gap-3">
                  {(['individual', 'pair', 'team'] as RegType[]).map(t => (
                    <button
                      key={t}
                      onClick={() => setRegType(t)}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all ${regType === t ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-navy-200 text-navy-600 hover:border-primary-200'}`}
                    >
                      <span>{TYPE_CONFIG[t].icon}</span> {TYPE_CONFIG[t].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Club *</label>
                  <input className={inputClass} placeholder="Nom du club" value={form.club_name} onChange={e => setForm(p => ({ ...p, club_name: e.target.value }))} />
                </div>
                {regType === 'team' ? (
                  <div>
                    <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom de l'équipe *</label>
                    <input className={inputClass} placeholder="Nom de l'équipe" value={form.team_name} onChange={e => setForm(p => ({ ...p, team_name: e.target.value }))} />
                  </div>
                ) : (
                  <div>
                    <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom de l'athlète *</label>
                    <input className={inputClass} placeholder="Prénom Nom" value={form.athlete_name} onChange={e => setForm(p => ({ ...p, athlete_name: e.target.value }))} />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">N° Licence</label>
                  <input className={inputClass} placeholder="Numéro de licence" value={form.athlete_license} onChange={e => setForm(p => ({ ...p, athlete_license: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Date de naissance</label>
                  <input type="date" className={inputClass} value={form.athlete_dob} onChange={e => setForm(p => ({ ...p, athlete_dob: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Genre</label>
                  <select className={inputClass} value={form.athlete_gender} onChange={e => setForm(p => ({ ...p, athlete_gender: e.target.value }))}>
                    <option value="H">Homme</option>
                    <option value="F">Femme</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Catégorie d'âge</label>
                  <select className={inputClass} value={form.age_category} onChange={e => setForm(p => ({ ...p, age_category: e.target.value }))}>
                    <option value="">Sélectionner...</option>
                    {AGE_CATEGORIES.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Grade / Ceinture</label>
                  <select className={inputClass} value={form.belt_grade} onChange={e => setForm(p => ({ ...p, belt_grade: e.target.value }))}>
                    <option value="">Sélectionner...</option>
                    {BELT_GRADES.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Forme Poomsae</label>
                  <select className={inputClass} value={form.poomsae_pattern} onChange={e => setForm(p => ({ ...p, poomsae_pattern: e.target.value }))}>
                    <option value="">Sélectionner...</option>
                    {POOMSAE_PATTERNS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
              </div>

              {/* Pair partner */}
              {regType === 'pair' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-blue-50 rounded-xl border border-blue-100">
                  <div>
                    <label className="block text-sm font-600 text-navy-700 mb-1.5">Partenaire (Paire)</label>
                    <input className={inputClass} placeholder="Nom du partenaire" value={form.pair_partner_name} onChange={e => setForm(p => ({ ...p, pair_partner_name: e.target.value }))} />
                  </div>
                  <div>
                    <label className="block text-sm font-600 text-navy-700 mb-1.5">Licence partenaire</label>
                    <input className={inputClass} placeholder="N° licence partenaire" value={form.pair_partner_license} onChange={e => setForm(p => ({ ...p, pair_partner_license: e.target.value }))} />
                  </div>
                </div>
              )}

              {/* Team members */}
              {regType === 'team' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-600 text-navy-700">Membres de l'équipe</label>
                    <button onClick={() => setTeamMembers(p => [...p, { name: '', license: '', belt: '' }])} className="text-xs text-primary-600 font-600 hover:text-primary-700">+ Ajouter membre</button>
                  </div>
                  {teamMembers.map((m, i) => (
                    <div key={i} className="grid grid-cols-3 gap-2 p-3 bg-slate-50 rounded-xl border border-navy-100">
                      <input className={inputClass} placeholder="Nom" value={m.name} onChange={e => setTeamMembers(p => p.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                      <input className={inputClass} placeholder="Licence" value={m.license} onChange={e => setTeamMembers(p => p.map((x, j) => j === i ? { ...x, license: e.target.value } : x))} />
                      <div className="flex gap-2">
                        <select className={inputClass} value={m.belt} onChange={e => setTeamMembers(p => p.map((x, j) => j === i ? { ...x, belt: e.target.value } : x))}>
                          <option value="">Ceinture</option>
                          {BELT_GRADES.map(b => <option key={b} value={b}>{b}</option>)}
                        </select>
                        {teamMembers.length > 1 && (
                          <button onClick={() => setTeamMembers(p => p.filter((_, j) => j !== i))} className="p-2 text-red-400 hover:text-red-600 transition-colors">
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Coaches */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Coach 1</label>
                  <input className={inputClass} placeholder="Nom du coach" value={form.coach1_name} onChange={e => setForm(p => ({ ...p, coach1_name: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Licence Coach 1</label>
                  <input className={inputClass} placeholder="N° licence" value={form.coach1_license} onChange={e => setForm(p => ({ ...p, coach1_license: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Coach 2</label>
                  <input className={inputClass} placeholder="Nom du coach" value={form.coach2_name} onChange={e => setForm(p => ({ ...p, coach2_name: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Licence Coach 2</label>
                  <input className={inputClass} placeholder="N° licence" value={form.coach2_license} onChange={e => setForm(p => ({ ...p, coach2_license: e.target.value }))} />
                </div>
              </div>

              {/* Photo upload */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-2">Photo d'identité</label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-navy-200 rounded-xl p-6 text-center cursor-pointer hover:border-primary-300 hover:bg-primary-50/30 transition-all"
                >
                  {photoPreview ? (
                    <img src={photoPreview} alt="Aperçu photo identité" className="w-24 h-24 object-cover rounded-xl mx-auto" />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-navy-400">
                      {uploadingPhoto ? <Loader2 size={24} className="animate-spin" /> : <Upload size={24} />}
                      <span className="text-sm">{uploadingPhoto ? 'Upload en cours...' : 'Cliquez pour ajouter une photo'}</span>
                    </div>
                  )}
                </div>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
              </div>

              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Notes</label>
                <textarea className={`${inputClass} resize-none`} rows={3} placeholder="Remarques ou informations complémentaires..." value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setActiveView('list')} className="px-5 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-600 hover:bg-slate-50 transition-all">Annuler</button>
                <button
                  onClick={handleSubmit}
                  disabled={saving || uploadingPhoto}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-60"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Soumettre l'inscription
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
                  placeholder="Rechercher athlète, club, équipe..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as RegStatus | 'all')} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                <option value="all">Tous statuts</option>
                {(Object.keys(STATUS_CONFIG) as RegStatus[]).map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
              </select>
              <select value={typeFilter} onChange={e => setTypeFilter(e.target.value as RegType | 'all')} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                <option value="all">Tous types</option>
                {(Object.keys(TYPE_CONFIG) as RegType[]).map(t => <option key={t} value={t}>{TYPE_CONFIG[t].label}</option>)}
              </select>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-primary-400" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16">
                <Star size={36} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucune inscription trouvée</p>
                <p className="text-navy-400 text-sm mt-1">Créez la première inscription Poomsae</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-slate-50 border-b border-navy-100">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète / Équipe</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Club</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Type</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Forme</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Paiement</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filtered.map(reg => {
                      const sc = STATUS_CONFIG[reg.registration_status];
                      const pc = PAYMENT_CONFIG[reg.payment_status];
                      const tc = TYPE_CONFIG[reg.registrant_type];
                      return (
                        <tr key={reg.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              {reg.id_photo_url ? (
                                <img src={reg.id_photo_url} alt={`Photo de ${reg.athlete_name || reg.team_name}`} className="w-8 h-8 rounded-lg object-cover border border-navy-100" />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-navy-300">
                                  <ImageIcon size={14} />
                                </div>
                              )}
                              <div>
                                <p className="text-sm font-600 text-navy-800">{reg.registrant_type === 'team' ? reg.team_name : reg.athlete_name}</p>
                                {reg.athlete_license && <p className="text-xs text-navy-400">{reg.athlete_license}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-sm text-navy-600">{reg.club_name}</td>
                          <td className="px-4 py-3">
                            <span className="text-sm">{tc.icon} {tc.label}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-xs text-navy-600">
                              <span className="font-600">{reg.age_category}</span>
                              {reg.belt_grade && <span className="text-navy-400"> · {reg.belt_grade}</span>}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-navy-600">{reg.poomsae_pattern || '—'}</td>
                          <td className="px-4 py-3">
                            <select
                              value={reg.registration_status}
                              onChange={e => updateStatus(reg.id, e.target.value as RegStatus)}
                              className={`text-xs font-600 px-2 py-1 rounded-lg border cursor-pointer focus:outline-none ${sc.color}`}
                            >
                              {(Object.keys(STATUS_CONFIG) as RegStatus[]).map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={reg.payment_status}
                              onChange={e => updatePayment(reg.id, e.target.value as PaymentStatus)}
                              className={`text-xs font-600 px-2 py-1 rounded-lg cursor-pointer focus:outline-none ${pc.color}`}
                            >
                              {(Object.keys(PAYMENT_CONFIG) as PaymentStatus[]).map(s => <option key={s} value={s}>{PAYMENT_CONFIG[s].label}</option>)}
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
    </div>
  );
}
