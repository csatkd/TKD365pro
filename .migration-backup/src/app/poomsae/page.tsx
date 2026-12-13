'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Star, Plus, Users, Trophy, Calendar, MapPin, Search, X, Save, Clock, UserCheck, Shield, RefreshCw, Upload, Image as ImageIcon, Loader2, BarChart2, Award, Edit2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import EventCreateEditModal from '@/components/EventCreateEditModal';

type RegType = 'individual' | 'team' | 'pair';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string;
  date_end: string;
  location: string;
  registration_deadline: string;
  categories: string[];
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
  team_members: any[];
  pair_partner_name: string;
  pair_partner_license: string;
  registration_status: RegStatus;
  payment_status: string;
  notes: string;
  created_at: string;
}

interface PoomsaeScore {
  id: string;
  registration_id: string;
  round_number: number;
  score_accuracy: number;
  score_presentation: number;
  score_total: number;
  deductions: number;
  final_score: number | null;
  rank_position: number | null;
  judge_notes: string;
}

const AGE_CATEGORIES = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];

const BELT_GRADES = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];

const POOMSAE_PATTERNS = [
  'Taegeuk 1 Jang', 'Taegeuk 2 Jang', 'Taegeuk 3 Jang', 'Taegeuk 4 Jang',
  'Taegeuk 5 Jang', 'Taegeuk 6 Jang', 'Taegeuk 7 Jang', 'Taegeuk 8 Jang',
  'Koryo', 'Keumgang', 'Taebaek', 'Pyongwon', 'Sipjin', 'Jitae', 'Cheonkwon', 'Hansu', 'Ilyeo',
];

const BELT_CATEGORIES = [
  { label: 'Ceintures de couleur (Geup)', value: 'couleur', belts: ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge'] },
  { label: 'Ceintures noires (Dan)', value: 'dan', belts: ['1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'] },
];

export default function PoomsaePage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [activeView, setActiveView] = useState<'competitions' | 'register' | 'registrations' | 'manage' | 'scores'>('competitions');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [registrations, setRegistrations] = useState<PoomsaeReg[]>([]);
  const [scores, setScores] = useState<PoomsaeScore[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [selectedRegForScore, setSelectedRegForScore] = useState<PoomsaeReg | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RegStatus | 'all'>('all');
  const [beltFilter, setBeltFilter] = useState<string>('all');
  const [showScoreModal, setShowScoreModal] = useState(false);

  // Event modal state
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Competition | null>(null);

  // Photo upload
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Score form
  const [scoreForm, setScoreForm] = useState({
    round_number: 1,
    score_accuracy: '',
    score_presentation: '',
    deductions: '',
    judge_notes: '',
  });

  // Registration form
  const [regType, setRegType] = useState<RegType>('individual');
  const [form, setForm] = useState({
    club_name: '',
    athlete_name: '',
    athlete_license: '',
    athlete_dob: '',
    athlete_gender: 'H',
    belt_grade: '',
    age_category: '',
    poomsae_pattern: '',
    coach1_name: '',
    coach1_license: '',
    coach2_name: '',
    coach2_license: '',
    team_name: '',
    pair_partner_name: '',
    pair_partner_license: '',
    notes: '',
  });
  const [teamMembers, setTeamMembers] = useState<{ name: string; license: string; belt: string }[]>([
    { name: '', license: '', belt: '' }
  ]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [compRes, regRes, scoreRes] = await Promise.all([
      supabase.from('competitions').select('*').eq('comp_type', 'Poomsae').order('date_start', { ascending: false }),
      supabase.from('poomsae_registrations').select('*').order('created_at', { ascending: false }),
      supabase.from('poomsae_scores').select('*').order('created_at', { ascending: false }),
    ]);
    if (compRes.data) setCompetitions(compRes.data);
    if (regRes.data) setRegistrations(regRes.data);
    if (scoreRes.data) setScores(scoreRes.data);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const ch = supabase.channel('poomsae-regs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poomsae_registrations' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poomsae_scores' }, fetchData)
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
      addToast({ type: 'error', message: `Erreur upload photo: ${err.message}` });
      return null;
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitRegistration = async () => {
    if (!selectedComp) { addToast({ type: 'error', message: 'Veuillez sélectionner une compétition' }); return; }
    if (!form.club_name.trim()) { addToast({ type: 'error', message: 'Le nom du club est requis' }); return; }
    if (regType === 'individual' && !form.athlete_name.trim()) { addToast({ type: 'error', message: 'Le nom de l\'athlète est requis' }); return; }
    if (regType === 'team' && !form.team_name.trim()) { addToast({ type: 'error', message: 'Le nom de l\'équipe est requis' }); return; }
    if (regType === 'pair' && !form.athlete_name.trim()) { addToast({ type: 'error', message: 'Le nom du premier athlète est requis' }); return; }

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
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Inscription Poomsae soumise avec succès !' });
      setForm({ club_name: '', athlete_name: '', athlete_license: '', athlete_dob: '', athlete_gender: 'H', belt_grade: '', age_category: '', poomsae_pattern: '', coach1_name: '', coach1_license: '', coach2_name: '', coach2_license: '', team_name: '', pair_partner_name: '', pair_partner_license: '', notes: '' });
      setTeamMembers([{ name: '', license: '', belt: '' }]);
      setPhotoFile(null);
      setPhotoPreview(null);
      setActiveView('registrations');
      fetchData();
    }
  };

  const updateRegStatus = async (id: string, registration_status: RegStatus) => {
    const { error } = await supabase.from('poomsae_registrations').update({ registration_status }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut mis à jour' }); fetchData(); }
  };

  const handleSaveScore = async () => {
    if (!selectedRegForScore) return;
    const acc = parseFloat(scoreForm.score_accuracy);
    const pres = parseFloat(scoreForm.score_presentation);
    if (isNaN(acc) || isNaN(pres)) { addToast({ type: 'error', message: 'Les scores doivent être des nombres valides' }); return; }
    if (acc < 0 || acc > 10 || pres < 0 || pres > 10) { addToast({ type: 'error', message: 'Les scores doivent être entre 0 et 10' }); return; }

    const ded = parseFloat(scoreForm.deductions) || 0;
    const finalScore = acc + pres - ded;

    const { error } = await supabase.from('poomsae_scores').insert({
      registration_id: selectedRegForScore.id,
      competition_id: selectedRegForScore.competition_id,
      round_number: scoreForm.round_number,
      score_accuracy: acc,
      score_presentation: pres,
      deductions: ded,
      final_score: finalScore,
      judge_notes: scoreForm.judge_notes,
      recorded_by: user?.id || null,
    });

    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Score enregistré !' });
      setShowScoreModal(false);
      setScoreForm({ round_number: 1, score_accuracy: '', score_presentation: '', deductions: '', judge_notes: '' });
      fetchData();
    }
  };

  const filteredRegs = registrations.filter(r => {
    const matchSearch = !search || r.athlete_name?.toLowerCase().includes(search.toLowerCase()) || r.club_name?.toLowerCase().includes(search.toLowerCase()) || r.team_name?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
    const matchComp = !selectedComp || r.competition_id === selectedComp.id;
    const matchBelt = beltFilter === 'all' || (beltFilter === 'couleur' ? BELT_CATEGORIES[0].belts.includes(r.belt_grade) : BELT_CATEGORIES[1].belts.includes(r.belt_grade));
    return matchSearch && matchStatus && matchComp && matchBelt;
  });

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  const statusConfig: Record<RegStatus, { label: string; color: string }> = {
    pending: { label: 'En attente', color: 'bg-yellow-100 text-yellow-700' },
    approved: { label: 'Approuvée', color: 'bg-green-100 text-green-700' },
    rejected: { label: 'Rejetée', color: 'bg-red-100 text-red-700' },
    waitlisted: { label: 'Liste d\'attente', color: 'bg-blue-100 text-blue-700' },
  };

  const regTypeConfig: Record<RegType, { label: string; color: string }> = {
    individual: { label: 'Individuel', color: 'bg-blue-100 text-blue-700' },
    team: { label: 'Équipe', color: 'bg-purple-100 text-purple-700' },
    pair: { label: 'Paire', color: 'bg-amber-100 text-amber-700' },
  };

  // Scores grouped by registration
  const scoresByReg = scores.reduce<Record<string, PoomsaeScore[]>>((acc, s) => {
    if (!acc[s.registration_id]) acc[s.registration_id] = [];
    acc[s.registration_id].push(s);
    return acc;
  }, {});

  // Rankings: compute best final_score per registration
  const rankings = filteredRegs
    .filter(r => r.registration_status === 'approved')
    .map(r => {
      const regScores = scoresByReg[r.id] || [];
      const best = regScores.reduce<number | null>((max, s) => s.final_score !== null ? (max === null ? s.final_score : Math.max(max, s.final_score)) : max, null);
      return { reg: r, bestScore: best };
    })
    .sort((a, b) => (b.bestScore ?? -1) - (a.bestScore ?? -1));

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Score Entry Modal */}
      {showScoreModal && selectedRegForScore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
              <div>
                <h3 className="font-700 text-navy-800">Saisir un score Poomsae</h3>
                <p className="text-xs text-navy-500 mt-0.5">{selectedRegForScore.athlete_name || selectedRegForScore.team_name} — {selectedRegForScore.poomsae_pattern}</p>
              </div>
              <button onClick={() => setShowScoreModal(false)} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1.5">Round</label>
                  <select value={scoreForm.round_number} onChange={e => setScoreForm({ ...scoreForm, round_number: parseInt(e.target.value) })} className={inputClass}>
                    <option value={1}>Round 1 (Préliminaire)</option>
                    <option value={2}>Round 2 (Demi-finale)</option>
                    <option value={3}>Round 3 (Finale)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1.5">Déductions</label>
                  <input type="number" step="0.01" min="0" max="5" value={scoreForm.deductions} onChange={e => setScoreForm({ ...scoreForm, deductions: e.target.value })}
                    placeholder="0.00" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1.5">Score Précision (0–10)</label>
                  <input type="number" step="0.01" min="0" max="10" value={scoreForm.score_accuracy} onChange={e => setScoreForm({ ...scoreForm, score_accuracy: e.target.value })}
                    placeholder="0.00" className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1.5">Score Présentation (0–10)</label>
                  <input type="number" step="0.01" min="0" max="10" value={scoreForm.score_presentation} onChange={e => setScoreForm({ ...scoreForm, score_presentation: e.target.value })}
                    placeholder="0.00" className={inputClass} />
                </div>
              </div>
              {scoreForm.score_accuracy && scoreForm.score_presentation && (
                <div className="p-3 rounded-xl bg-primary-50 border border-primary-100">
                  <p className="text-xs text-primary-600 font-600">Score total estimé</p>
                  <p className="text-2xl font-800 text-primary-700 mt-0.5">
                    {(parseFloat(scoreForm.score_accuracy || '0') + parseFloat(scoreForm.score_presentation || '0') - parseFloat(scoreForm.deductions || '0')).toFixed(2)}
                  </p>
                </div>
              )}
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Notes du juge</label>
                <textarea rows={2} value={scoreForm.judge_notes} onChange={e => setScoreForm({ ...scoreForm, judge_notes: e.target.value })}
                  placeholder="Observations..." className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none bg-white" />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-navy-100 flex justify-end gap-3">
              <button onClick={() => setShowScoreModal(false)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
              <button onClick={handleSaveScore} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 transition-all">
                <Save size={14} />
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Event Create/Edit Modal */}
      {showEventModal && (
        <EventCreateEditModal
          event={editingEvent}
          lockedType="Poomsae"
          onClose={() => { setShowEventModal(false); setEditingEvent(null); }}
          onSaved={fetchData}
          addToast={addToast}
        />
      )}

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-amber-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/30">
                  <Star size={20} className="text-amber-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Espace Poomsae</h1>
              </div>
              <p className="text-navy-300 text-sm">Inscriptions aux compétitions de Poomsae — individuel, paire et équipe</p>
            </div>
            <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {/* View tabs */}
        <div className="flex flex-wrap gap-2 mb-6">
          {[
            { key: 'competitions', label: 'Compétitions', icon: Trophy },
            { key: 'register', label: 'S\'inscrire', icon: Plus },
            { key: 'registrations', label: 'Inscriptions', icon: Users },
            { key: 'manage', label: 'Gérer', icon: Shield },
            { key: 'scores', label: 'Scores & Classement', icon: BarChart2 },
          ].map((v) => {
            const VIcon = v.icon;
            return (
              <button key={v.key} onClick={() => setActiveView(v.key as any)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all ${activeView === v.key ? 'bg-amber-500 text-white shadow-sm' : 'bg-white text-navy-600 border border-navy-200 hover:bg-navy-50'}`}>
                <VIcon size={15} />
                {v.label}
              </button>
            );
          })}
        </div>

        {/* ── Competitions ── */}
        {activeView === 'competitions' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm text-navy-500">{competitions.length} compétition{competitions.length !== 1 ? 's' : ''} Poomsae</p>
              <button
                onClick={() => { setEditingEvent(null); setShowEventModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600 transition-all shadow-sm"
              >
                <Plus size={15} />
                Nouvelle compétition
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {competitions.map((comp) => (
                <div key={comp.id} className={`bg-white rounded-2xl border p-5 cursor-pointer transition-all hover:shadow-md ${selectedComp?.id === comp.id ? 'border-amber-400 ring-2 ring-amber-200' : 'border-navy-100'}`}
                  onClick={() => setSelectedComp(comp)}>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="p-2 rounded-xl bg-amber-50">
                      <Star size={18} className="text-amber-600" />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); setEditingEvent(comp); setShowEventModal(true); }}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                        title="Modifier"
                      >
                        <Edit2 size={13} />
                      </button>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${comp.status === 'à venir' ? 'bg-blue-100 text-blue-700' : comp.status === 'en cours' ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-600'}`}>
                        {comp.status}
                      </span>
                    </div>
                  </div>
                  <h3 className="font-700 text-navy-800 text-sm mb-2">{comp.name}</h3>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-navy-500"><Calendar size={12} /><span>{comp.date_start}</span></div>
                    <div className="flex items-center gap-2 text-xs text-navy-500"><MapPin size={12} /><span>{comp.location}</span></div>
                    {comp.registration_deadline && (
                      <div className="flex items-center gap-2 text-xs text-orange-600"><Clock size={12} /><span>Clôture: {comp.registration_deadline}</span></div>
                    )}
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); setSelectedComp(comp); setActiveView('register'); }}
                    className="mt-4 w-full py-2 rounded-xl bg-amber-50 text-amber-700 text-sm font-600 hover:bg-amber-100 transition-all">
                    S'inscrire
                  </button>
                </div>
              ))}
              {competitions.length === 0 && !loading && (
                <div className="sm:col-span-3 bg-white rounded-xl border border-navy-100 p-8 text-center">
                  <p className="text-sm text-navy-400 mb-3">Aucune compétition Poomsae disponible pour le moment.</p>
                  <button
                    onClick={() => { setEditingEvent(null); setShowEventModal(true); }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600 transition-all"
                  >
                    <Plus size={14} />
                    Créer la première compétition
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Registration Form ── */}
        {activeView === 'register' && (
          <div className="max-w-3xl mx-auto">
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-6 py-5 border-b border-navy-100 bg-amber-50">
                <h2 className="font-700 text-navy-800 text-lg">Formulaire d'inscription Poomsae</h2>
                <p className="text-sm text-navy-500 mt-0.5">Individuel, paire ou équipe — avec photo d'identité</p>
              </div>
              <div className="px-6 py-5 space-y-6">
                {/* Competition */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Compétition *</label>
                  <select value={selectedComp?.id || ''} onChange={(e) => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)} className={inputClass}>
                    <option value="">Sélectionner une compétition...</option>
                    {competitions.filter(c => c.status === 'à venir').map(c => (
                      <option key={c.id} value={c.id}>{c.name} — {c.date_start}</option>
                    ))}
                  </select>
                </div>

                {/* Type */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Type d'inscription *</label>
                  <div className="grid grid-cols-3 gap-3">
                    {(['individual', 'pair', 'team'] as RegType[]).map((t) => (
                      <button key={t} onClick={() => setRegType(t)}
                        className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 text-center transition-all ${regType === t ? 'border-amber-400 bg-amber-50' : 'border-navy-200 hover:border-navy-300'}`}>
                        <div className={`p-2 rounded-lg ${regType === t ? 'bg-amber-100' : 'bg-navy-50'}`}>
                          {t === 'individual' ? <UserCheck size={18} className={regType === t ? 'text-amber-600' : 'text-navy-400'} /> : t === 'pair' ? <Users size={18} className={regType === t ? 'text-amber-600' : 'text-navy-400'} /> : <Trophy size={18} className={regType === t ? 'text-amber-600' : 'text-navy-400'} />}
                        </div>
                        <p className={`font-700 text-xs ${regType === t ? 'text-amber-700' : 'text-navy-700'}`}>{t === 'individual' ? 'Individuel' : t === 'pair' ? 'Paire' : 'Équipe'}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Club */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Club</label>
                  <input type="text" value={form.club_name} onChange={(e) => setForm({ ...form, club_name: e.target.value })} placeholder="Nom officiel du club *" className={inputClass} />
                </div>

                {/* Coaches */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Coachs (max 2)</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="text" value={form.coach1_name} onChange={(e) => setForm({ ...form, coach1_name: e.target.value })} placeholder="Coach 1 — Nom" className={inputClass} />
                    <input type="text" value={form.coach1_license} onChange={(e) => setForm({ ...form, coach1_license: e.target.value })} placeholder="Coach 1 — N° Licence" className={inputClass} />
                    <input type="text" value={form.coach2_name} onChange={(e) => setForm({ ...form, coach2_name: e.target.value })} placeholder="Coach 2 — Nom (optionnel)" className={inputClass} />
                    <input type="text" value={form.coach2_license} onChange={(e) => setForm({ ...form, coach2_license: e.target.value })} placeholder="Coach 2 — N° Licence" className={inputClass} />
                  </div>
                </div>

                {/* Athlete info */}
                {(regType === 'individual' || regType === 'pair') && (
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">
                      {regType === 'pair' ? 'Athlète 1 (Principal)' : 'Informations de l\'Athlète'}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input type="text" value={form.athlete_name} onChange={(e) => setForm({ ...form, athlete_name: e.target.value })} placeholder="Nom complet *" className={inputClass} />
                      <input type="text" value={form.athlete_license} onChange={(e) => setForm({ ...form, athlete_license: e.target.value })} placeholder="N° Licence" className={inputClass} />
                      <input type="date" value={form.athlete_dob} onChange={(e) => setForm({ ...form, athlete_dob: e.target.value })} className={inputClass} />
                      <select value={form.athlete_gender} onChange={(e) => setForm({ ...form, athlete_gender: e.target.value })} className={inputClass}>
                        <option value="H">Homme</option>
                        <option value="F">Femme</option>
                      </select>
                      <select value={form.belt_grade} onChange={(e) => setForm({ ...form, belt_grade: e.target.value })} className={inputClass}>
                        <option value="">Grade / Ceinture...</option>
                        {BELT_GRADES.map(b => <option key={b} value={b}>{b}</option>)}
                      </select>
                      <select value={form.age_category} onChange={(e) => setForm({ ...form, age_category: e.target.value })} className={inputClass}>
                        <option value="">Catégorie d'âge...</option>
                        {AGE_CATEGORIES.map(a => <option key={a} value={a}>{a}</option>)}
                      </select>
                      <div className="sm:col-span-2">
                        <select value={form.poomsae_pattern} onChange={(e) => setForm({ ...form, poomsae_pattern: e.target.value })} className={inputClass}>
                          <option value="">Forme Poomsae à exécuter...</option>
                          {POOMSAE_PATTERNS.map(p => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </div>

                      {/* Photo upload */}
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Photo d'identité</label>
                        <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} className="hidden" />
                        <div className="flex items-start gap-4">
                          <div onClick={() => fileInputRef.current?.click()}
                            className={`relative w-24 h-28 rounded-xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden shrink-0 ${photoPreview ? 'border-amber-300 bg-amber-50' : 'border-navy-200 bg-navy-50 hover:border-amber-300 hover:bg-amber-50'}`}>
                            {photoPreview ? (
                              <>
                                <img src={photoPreview} alt="Aperçu de la photo d'identité de l'athlète" className="w-full h-full object-cover" />
                                <div className="absolute inset-0 bg-black/30 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Upload size={16} className="text-white" />
                                </div>
                              </>
                            ) : (
                              <>
                                <ImageIcon size={22} className="text-navy-300 mb-1" />
                                <span className="text-xs text-navy-400 text-center leading-tight px-1">Cliquer</span>
                              </>
                            )}
                          </div>
                          <div className="flex-1 space-y-2">
                            <button type="button" onClick={() => fileInputRef.current?.click()}
                              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 hover:bg-navy-50 transition-all font-600">
                              <Upload size={14} />
                              {photoFile ? 'Changer la photo' : 'Choisir une photo'}
                            </button>
                            {photoFile && (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-navy-500 truncate max-w-[180px]">{photoFile.name}</span>
                                <button type="button" onClick={() => { setPhotoFile(null); setPhotoPreview(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                                  className="p-1 rounded hover:bg-red-50 text-red-400 transition-colors"><X size={12} /></button>
                              </div>
                            )}
                            <p className="text-xs text-navy-400">JPG, PNG ou WebP — max 5 Mo</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Pair partner */}
                {regType === 'pair' && (
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Athlète 2 (Partenaire)</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input type="text" value={form.pair_partner_name} onChange={(e) => setForm({ ...form, pair_partner_name: e.target.value })} placeholder="Nom du partenaire *" className={inputClass} />
                      <input type="text" value={form.pair_partner_license} onChange={(e) => setForm({ ...form, pair_partner_license: e.target.value })} placeholder="N° Licence partenaire" className={inputClass} />
                    </div>
                  </div>
                )}

                {/* Team */}
                {regType === 'team' && (
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Équipe</label>
                    <div className="space-y-3">
                      <input type="text" value={form.team_name} onChange={(e) => setForm({ ...form, team_name: e.target.value })} placeholder="Nom de l'équipe *" className={inputClass} />
                      <select value={form.poomsae_pattern} onChange={(e) => setForm({ ...form, poomsae_pattern: e.target.value })} className={inputClass}>
                        <option value="">Forme Poomsae à exécuter...</option>
                        {POOMSAE_PATTERNS.map(p => <option key={p} value={p}>{p}</option>)}
                      </select>
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-600 text-navy-500">Membres (3 à 5 athlètes)</label>
                          <button onClick={() => setTeamMembers([...teamMembers, { name: '', license: '', belt: '' }])}
                            className="text-xs text-amber-600 hover:underline font-600">+ Ajouter</button>
                        </div>
                        <div className="space-y-2">
                          {teamMembers.map((m, i) => (
                            <div key={i} className="grid grid-cols-3 gap-2 items-center">
                              <input type="text" value={m.name} onChange={(e) => { const t = [...teamMembers]; t[i].name = e.target.value; setTeamMembers(t); }} placeholder={`Athlète ${i + 1}`} className={inputClass} />
                              <input type="text" value={m.license} onChange={(e) => { const t = [...teamMembers]; t[i].license = e.target.value; setTeamMembers(t); }} placeholder="N° Licence" className={inputClass} />
                              <div className="flex items-center gap-1">
                                <select value={m.belt} onChange={(e) => { const t = [...teamMembers]; t[i].belt = e.target.value; setTeamMembers(t); }} className={inputClass}>
                                  <option value="">Ceinture</option>
                                  {BELT_GRADES.map(b => <option key={b} value={b}>{b}</option>)}
                                </select>
                                {teamMembers.length > 1 && (
                                  <button onClick={() => setTeamMembers(teamMembers.filter((_, idx) => idx !== i))} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors shrink-0"><X size={14} /></button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Notes / Remarques..." className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none bg-white" />
                </div>

                <div className="flex justify-end gap-3 pt-2 border-t border-navy-100">
                  <button onClick={() => setActiveView('competitions')} className="px-5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
                  <button onClick={handleSubmitRegistration} disabled={saving || uploadingPhoto}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-700 hover:bg-amber-600 disabled:opacity-50 transition-all">
                    {(saving || uploadingPhoto) ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    {uploadingPhoto ? 'Upload...' : saving ? 'Envoi...' : 'Soumettre l\'inscription'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Registrations / Manage ── */}
        {(activeView === 'registrations' || activeView === 'manage') && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input type="text" placeholder="Rechercher..." value={search} onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white" />
              </div>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none bg-white">
                <option value="all">Tous statuts</option>
                <option value="pending">En attente</option>
                <option value="approved">Approuvées</option>
                <option value="rejected">Rejetées</option>
                <option value="waitlisted">Liste d'attente</option>
              </select>
              <select value={beltFilter} onChange={(e) => setBeltFilter(e.target.value)} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none bg-white">
                <option value="all">Toutes ceintures</option>
                <option value="couleur">Ceintures de couleur</option>
                <option value="dan">Ceintures noires (Dan)</option>
              </select>
              <select value={selectedComp?.id || ''} onChange={(e) => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none bg-white">
                <option value="">Toutes compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <h2 className="font-700 text-navy-800">Inscriptions Poomsae</h2>
                <span className="text-xs text-navy-400">{filteredRegs.length} inscription(s)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px]">
                  <thead className="bg-navy-50">
                    <tr>
                      {['Photo', 'Athlète / Équipe', 'Club', 'Type', 'Ceinture', 'Forme', 'Statut', 'Date', ...(activeView === 'manage' ? ['Actions'] : [])].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredRegs.map((reg) => (
                      <tr key={reg.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3">
                          {reg.id_photo_url ? (
                            <img src={reg.id_photo_url} alt={`Photo d'identité de ${reg.athlete_name || reg.team_name}`} className="w-9 h-11 rounded-lg object-cover border border-navy-100" />
                          ) : (
                            <div className="w-9 h-11 rounded-lg bg-navy-50 border border-navy-100 flex items-center justify-center">
                              <ImageIcon size={14} className="text-navy-300" />
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-sm font-600 text-navy-800">{reg.registrant_type === 'team' ? reg.team_name : reg.athlete_name}</p>
                          {reg.pair_partner_name && <p className="text-xs text-navy-400">+ {reg.pair_partner_name}</p>}
                          {reg.athlete_license && <p className="text-xs text-navy-400">{reg.athlete_license}</p>}
                        </td>
                        <td className="px-4 py-3 text-sm text-navy-600">{reg.club_name}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${regTypeConfig[reg.registrant_type]?.color}`}>
                            {regTypeConfig[reg.registrant_type]?.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-navy-600">{reg.belt_grade}</td>
                        <td className="px-4 py-3 text-xs text-navy-600">{reg.poomsae_pattern || '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${statusConfig[reg.registration_status]?.color}`}>
                            {statusConfig[reg.registration_status]?.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-navy-400">{new Date(reg.created_at).toLocaleDateString('fr-FR')}</td>
                        {activeView === 'manage' && (
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              {(['approved', 'rejected', 'waitlisted'] as RegStatus[]).map(s => (
                                <button key={s} onClick={() => updateRegStatus(reg.id, s)}
                                  className={`px-2 py-1 rounded text-xs font-600 transition-colors ${reg.registration_status === s ? 'bg-amber-100 text-amber-700' : 'bg-navy-50 text-navy-500 hover:bg-navy-100'}`}>
                                  {s === 'approved' ? '✓' : s === 'rejected' ? '✗' : '⏳'}
                                </button>
                              ))}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                    {filteredRegs.length === 0 && (
                      <tr><td colSpan={activeView === 'manage' ? 9 : 8} className="px-4 py-8 text-center text-sm text-navy-400">Aucune inscription trouvée</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Scores & Rankings ── */}
        {activeView === 'scores' && (
          <div className="space-y-6">
            {/* Filter by competition */}
            <div className="flex flex-col sm:flex-row gap-3">
              <select value={selectedComp?.id || ''} onChange={(e) => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none bg-white">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={beltFilter} onChange={(e) => setBeltFilter(e.target.value)} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none bg-white">
                <option value="all">Toutes ceintures</option>
                <option value="couleur">Ceintures de couleur</option>
                <option value="dan">Ceintures noires (Dan)</option>
              </select>
            </div>

            {/* Score entry section */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100">
                <h2 className="font-700 text-navy-800">Saisie des scores</h2>
                <p className="text-xs text-navy-400 mt-0.5">Cliquez sur un athlète pour saisir son score</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px]">
                  <thead className="bg-navy-50">
                    <tr>
                      {['Athlète / Équipe', 'Club', 'Ceinture', 'Forme', 'Scores enregistrés', 'Meilleur score', 'Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredRegs.filter(r => r.registration_status === 'approved').map((reg) => {
                      const regScores = scoresByReg[reg.id] || [];
                      const best = regScores.reduce<number | null>((max, s) => s.final_score !== null ? (max === null ? s.final_score : Math.max(max, s.final_score)) : max, null);
                      return (
                        <tr key={reg.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <p className="text-sm font-600 text-navy-800">{reg.registrant_type === 'team' ? reg.team_name : reg.athlete_name}</p>
                            {reg.pair_partner_name && <p className="text-xs text-navy-400">+ {reg.pair_partner_name}</p>}
                          </td>
                          <td className="px-4 py-3 text-sm text-navy-600">{reg.club_name}</td>
                          <td className="px-4 py-3 text-xs text-navy-600">{reg.belt_grade}</td>
                          <td className="px-4 py-3 text-xs text-navy-600">{reg.poomsae_pattern || '—'}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {regScores.map(s => (
                                <span key={s.id} className="px-2 py-0.5 rounded-full text-xs bg-amber-50 text-amber-700 font-600">
                                  R{s.round_number}: {s.final_score?.toFixed(2)}
                                </span>
                              ))}
                              {regScores.length === 0 && <span className="text-xs text-navy-400">Aucun score</span>}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {best !== null ? (
                              <span className="text-base font-800 text-amber-600">{best.toFixed(2)}</span>
                            ) : <span className="text-xs text-navy-400">—</span>}
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => { setSelectedRegForScore(reg); setShowScoreModal(true); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-600 hover:bg-amber-100 transition-colors">
                              <Plus size={12} />
                              Score
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredRegs.filter(r => r.registration_status === 'approved').length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-navy-400">Aucun athlète approuvé pour cette compétition</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Rankings podium */}
            {rankings.length > 0 && (
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="px-5 py-4 border-b border-navy-100 flex items-center gap-2">
                  <Award size={18} className="text-amber-500" />
                  <h2 className="font-700 text-navy-800">Classement Poomsae</h2>
                </div>
                <div className="p-5">
                  {/* Top 3 podium */}
                  {rankings.slice(0, 3).length > 0 && (
                    <div className="flex items-end justify-center gap-4 mb-6">
                      {[rankings[1], rankings[0], rankings[2]].filter(Boolean).map((item, idx) => {
                        const pos = idx === 0 ? 2 : idx === 1 ? 1 : 3;
                        const heights = { 1: 'h-24', 2: 'h-16', 3: 'h-12' };
                        const colors = { 1: 'bg-amber-400 text-white', 2: 'bg-slate-300 text-white', 3: 'bg-amber-700 text-white' };
                        const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
                        return (
                          <div key={item.reg.id} className="flex flex-col items-center gap-2">
                            <p className="text-xs font-700 text-navy-700 text-center max-w-[100px] truncate">{item.reg.athlete_name || item.reg.team_name}</p>
                            <p className="text-sm font-800 text-amber-600">{item.bestScore?.toFixed(2) ?? '—'}</p>
                            <div className={`${heights[pos as 1|2|3]} w-20 ${colors[pos as 1|2|3]} rounded-t-xl flex items-center justify-center text-2xl`}>
                              {medals[pos as 1|2|3]}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {/* Full ranking table */}
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-navy-50">
                        <tr>
                          {['#', 'Athlète / Équipe', 'Club', 'Ceinture', 'Forme', 'Meilleur Score'].map(h => (
                            <th key={h} className="px-4 py-2.5 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {rankings.map((item, idx) => (
                          <tr key={item.reg.id} className={`transition-colors ${idx < 3 ? 'bg-amber-50/50' : 'hover:bg-navy-50/50'}`}>
                            <td className="px-4 py-3">
                              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-800 ${idx === 0 ? 'bg-amber-400 text-white' : idx === 1 ? 'bg-slate-300 text-white' : idx === 2 ? 'bg-amber-700 text-white' : 'bg-navy-100 text-navy-600'}`}>
                                {idx + 1}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-sm font-600 text-navy-800">{item.reg.athlete_name || item.reg.team_name}</td>
                            <td className="px-4 py-3 text-sm text-navy-600">{item.reg.club_name}</td>
                            <td className="px-4 py-3 text-xs text-navy-600">{item.reg.belt_grade}</td>
                            <td className="px-4 py-3 text-xs text-navy-600">{item.reg.poomsae_pattern || '—'}</td>
                            <td className="px-4 py-3 text-base font-800 text-amber-600">{item.bestScore?.toFixed(2) ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
