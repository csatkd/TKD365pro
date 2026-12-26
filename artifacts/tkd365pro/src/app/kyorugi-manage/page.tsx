'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Plus, Trophy, Clock, CheckCircle2, X, Save, RefreshCw, Award, Play, Grid3X3, Pencil, Trash2 } from 'lucide-react';
import { syncKyorugiProgression } from '@/lib/syncKyorugiProgression';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
type WinMethod = '' | 'points' | 'gam_jeom' | 'RSC' | 'DSQ' | 'withdrawal';

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
}

interface KyorugiCategory {
  id: string;
  competition_id: string;
  name: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
  format: string;
  is_active: boolean;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  category_id: string | null;
  round_name: string;
  match_number: number;
  tatami: number;
  scheduled_time: string | null;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  win_method: WinMethod;
  match_status: MatchStatus;
  duration_secs: number;
  notes: string;
  created_at: string;
}

const WIN_METHODS: { value: WinMethod; label: string }[] = [
  { value: 'points', label: 'Points' },
  { value: 'gam_jeom', label: 'Gam-Jeom' },
  { value: 'RSC', label: 'RSC (Arrêt arbitre)' },
  { value: 'DSQ', label: 'DSQ (Disqualification)' },
  { value: 'withdrawal', label: 'Forfait' },
];

const ROUNDS = ['Poules', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale'];

export default function KyorugiManagePage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<'categories' | 'matches' | 'results'>('categories');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [categories, setCategories] = useState<KyorugiCategory[]>([]);
  const [matches, setMatches] = useState<KyorugiMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingCategory, setEditingCategory] = useState<Partial<KyorugiCategory> | null>(null);
  const [editingMatch, setEditingMatch] = useState<Partial<KyorugiMatch> | null>(null);
  const [scoringMatch, setScoringMatch] = useState<KyorugiMatch | null>(null);

  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const [catRes, matchRes] = await Promise.all([
      supabase.from('kyorugi_categories').select('*').eq('competition_id', selectedComp.id).order('name'),
      supabase.from('kyorugi_matches').select('*').eq('competition_id', selectedComp.id).order('match_number'),
    ]);
    if (catRes.data) setCategories(catRes.data);
    if (matchRes.data) setMatches(matchRes.data);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, status, date_start').eq('comp_type', 'Kyorugi').order('date_start', { ascending: false });
      if (data) { setCompetitions(data); if (data.length > 0) setSelectedComp(data[0]); }
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase.channel(`kyorugi-matches-${selectedComp.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp]);

  const saveCategory = async () => {
    if (!editingCategory || !selectedComp) return;
    setSaving(true);
    const payload = {
      competition_id: selectedComp.id,
      name: editingCategory.name || '',
      gender: editingCategory.gender || 'H',
      age_group: editingCategory.age_group || '',
      weight_min: editingCategory.weight_min ?? 0,
      weight_max: editingCategory.weight_max ?? 999,
      format: editingCategory.format || 'individual',
      is_active: editingCategory.is_active ?? true,
    };
    const catResult = editingCategory.id
      ? await supabase.from('kyorugi_categories').update(payload).eq('id', editingCategory.id)
      : await supabase.from('kyorugi_categories').insert(payload);
    const catError = catResult.error;
    setSaving(false);
    if (catError) addToast({ type: 'error', message: catError.message });
    else { addToast({ type: 'success', message: 'Catégorie sauvegardée' }); setEditingCategory(null); fetchData(); }
  };

  const deleteCategory = async (id: string) => {
    const { error } = await supabase.from('kyorugi_categories').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Catégorie supprimée' }); fetchData(); }
  };

  const saveMatch = async () => {
    if (!editingMatch || !selectedComp) return;
    setSaving(true);
    const payload = {
      competition_id: selectedComp.id,
      category_id: editingMatch.category_id || null,
      round_name: editingMatch.round_name || '',
      match_number: editingMatch.match_number ?? matches.length + 1,
      tatami: editingMatch.tatami ?? 1,
      scheduled_time: editingMatch.scheduled_time || null,
      red_name: editingMatch.red_name || '',
      red_club: editingMatch.red_club || '',
      red_score: editingMatch.red_score ?? 0,
      red_penalties: editingMatch.red_penalties ?? 0,
      blue_name: editingMatch.blue_name || '',
      blue_club: editingMatch.blue_club || '',
      blue_score: editingMatch.blue_score ?? 0,
      blue_penalties: editingMatch.blue_penalties ?? 0,
      winner_side: editingMatch.winner_side || null,
      win_method: editingMatch.win_method || '',
      match_status: editingMatch.match_status || 'scheduled',
      duration_secs: editingMatch.duration_secs ?? 0,
      notes: editingMatch.notes || '',
      recorded_by: user?.id || null,
    };
    const matchResult = editingMatch.id
      ? await supabase.from('kyorugi_matches').update(payload).eq('id', editingMatch.id)
      : await supabase.from('kyorugi_matches').insert(payload);
    const matchError = matchResult.error;
    setSaving(false);
    if (matchError) addToast({ type: 'error', message: matchError.message });
    else {
      addToast({ type: 'success', message: 'Combat sauvegardé' });
      const warning = await syncKyorugiProgression(selectedComp.id);
      if (warning) addToast({ type: 'error', message: warning });
      setEditingMatch(null);
      fetchData();
    }
  };

  const updateMatchScore = async () => {
    if (!scoringMatch) return;
    setSaving(true);
    const { error } = await supabase.from('kyorugi_matches').update({
      red_score: scoringMatch.red_score,
      red_penalties: scoringMatch.red_penalties,
      blue_score: scoringMatch.blue_score,
      blue_penalties: scoringMatch.blue_penalties,
      winner_side: scoringMatch.winner_side,
      win_method: scoringMatch.win_method,
      match_status: scoringMatch.match_status,
      duration_secs: scoringMatch.duration_secs,
      recorded_by: user?.id || null,
    }).eq('id', scoringMatch.id);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Score mis à jour' });
      const warning = await syncKyorugiProgression(scoringMatch.competition_id);
      if (warning) addToast({ type: 'error', message: warning });
      setScoringMatch(null);
      fetchData();
    }
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  const statusConfig: Record<MatchStatus, { label: string; color: string; icon: React.ElementType }> = {
    scheduled: { label: 'Planifié', color: 'bg-blue-100 text-blue-700', icon: Clock },
    in_progress: { label: 'En cours', color: 'bg-orange-100 text-orange-700', icon: Play },
    completed: { label: 'Terminé', color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
    cancelled: { label: 'Annulé', color: 'bg-gray-100 text-gray-600', icon: X },
  };

  const totalMatches = matches.length;
  const completedMatches = matches.filter(m => m.match_status === 'completed').length;
  const inProgressMatches = matches.filter(m => m.match_status === 'in_progress').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Swords size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Gestion des Compétitions Kyorugi (Combats)</h1>
              </div>
              <p className="text-navy-300 text-sm">Catégories, combats, scores — individuel et par équipe</p>
            </div>
            <div className="flex items-center gap-2">
              <select value={selectedComp?.id || ''} onChange={(e) => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30">
                <option value="">Sélectionner une compétition...</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {!selectedComp ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Swords size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Sélectionnez une compétition Kyorugi pour commencer</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
              {[
                { label: 'Catégories', value: categories.length, color: 'bg-blue-50 text-blue-700', icon: Grid3X3 },
                { label: 'Total combats', value: totalMatches, color: 'bg-navy-50 text-navy-700', icon: Swords },
                { label: 'En cours', value: inProgressMatches, color: 'bg-orange-50 text-orange-700', icon: Play },
                { label: 'Terminés', value: completedMatches, color: 'bg-green-50 text-green-700', icon: CheckCircle2 },
              ].map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className={`rounded-2xl p-4 ${kpi.color} border border-current/10`}>
                    <div className="flex items-center gap-2 mb-1"><Icon size={16} /><span className="text-xs font-600">{kpi.label}</span></div>
                    <p className="text-2xl font-800">{kpi.value}</p>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 mb-6">
              {[
                { key: 'categories', label: 'Catégories', icon: Grid3X3 },
                { key: 'matches', label: 'Combats', icon: Swords },
                { key: 'results', label: 'Résultats & Podium', icon: Trophy },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.key} onClick={() => setActiveTab(t.key as any)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all ${activeTab === t.key ? 'bg-primary-600 text-white shadow-sm' : 'bg-white text-navy-600 border border-navy-200 hover:bg-navy-50'}`}>
                    <Icon size={15} />{t.label}
                  </button>
                );
              })}
            </div>

            {activeTab === 'categories' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-700 text-navy-800">Catégories de la compétition</h2>
                  <button onClick={() => setEditingCategory({ gender: 'H', format: 'individual', is_active: true, weight_min: 0, weight_max: 999 })}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all">
                    <Plus size={14} />Nouvelle catégorie
                  </button>
                </div>
                {editingCategory && (
                  <div className="bg-white rounded-2xl border border-primary-200 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-700 text-navy-800">{editingCategory.id ? 'Modifier' : 'Nouvelle catégorie'}</h3>
                      <button onClick={() => setEditingCategory(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400"><X size={16} /></button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Nom *</label>
                        <input type="text" value={editingCategory.name || ''} onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })} placeholder="Ex: Senior Homme -68kg" className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Genre</label>
                        <select value={editingCategory.gender || 'H'} onChange={(e) => setEditingCategory({ ...editingCategory, gender: e.target.value })} className={inputClass}>
                          <option value="H">Homme</option><option value="F">Femme</option><option value="Mixte">Mixte</option>
                        </select></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Groupe d'âge</label>
                        <input type="text" value={editingCategory.age_group || ''} onChange={(e) => setEditingCategory({ ...editingCategory, age_group: e.target.value })} placeholder="Senior, Junior, Cadet..." className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Poids min (kg)</label>
                        <input type="number" value={editingCategory.weight_min ?? 0} onChange={(e) => setEditingCategory({ ...editingCategory, weight_min: parseFloat(e.target.value) })} className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Poids max (kg)</label>
                        <input type="number" value={editingCategory.weight_max ?? 999} onChange={(e) => setEditingCategory({ ...editingCategory, weight_max: parseFloat(e.target.value) })} className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Format</label>
                        <select value={editingCategory.format || 'individual'} onChange={(e) => setEditingCategory({ ...editingCategory, format: e.target.value })} className={inputClass}>
                          <option value="individual">Individuel</option><option value="team">Équipe</option>
                        </select></div>
                    </div>
                    <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-navy-100">
                      <button onClick={() => setEditingCategory(null)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
                      <button onClick={saveCategory} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-all">
                        <Save size={14} />{saving ? 'Sauvegarde...' : 'Sauvegarder'}
                      </button>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {categories.map((cat) => (
                    <div key={cat.id} className="bg-white rounded-xl border border-navy-100 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-700 text-navy-800 text-sm">{cat.name}</p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${cat.gender === 'H' ? 'bg-blue-100 text-blue-700' : cat.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-purple-100 text-purple-700'}`}>{cat.gender}</span>
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-600">{cat.format}</span>
                          </div>
                          <p className="text-xs text-navy-400 mt-1">{cat.weight_min}kg — {cat.weight_max === 999 ? '+' : cat.weight_max + 'kg'}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => setEditingCategory(cat)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors"><Pencil size={13} /></button>
                          <button onClick={() => deleteCategory(cat.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors"><Trash2 size={13} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {categories.length === 0 && !loading && (
                    <div className="sm:col-span-2 lg:col-span-3 bg-white rounded-xl border border-navy-100 p-8 text-center text-sm text-navy-400">Aucune catégorie. Créez les catégories de la compétition.</div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'matches' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-700 text-navy-800">Combats</h2>
                  <button onClick={() => setEditingMatch({ match_status: 'scheduled', tatami: 1, match_number: matches.length + 1, red_score: 0, blue_score: 0, red_penalties: 0, blue_penalties: 0 })}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all">
                    <Plus size={14} />Nouveau combat
                  </button>
                </div>

                {editingMatch && (
                  <div className="bg-white rounded-2xl border border-primary-200 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-700 text-navy-800">{editingMatch.id ? 'Modifier le combat' : 'Nouveau combat'}</h3>
                      <button onClick={() => setEditingMatch(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400"><X size={16} /></button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
                        <select value={editingMatch.category_id || ''} onChange={(e) => setEditingMatch({ ...editingMatch, category_id: e.target.value || null })} className={inputClass}>
                          <option value="">Aucune catégorie</option>
                          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Tour / Phase</label>
                        <select value={editingMatch.round_name || ''} onChange={(e) => setEditingMatch({ ...editingMatch, round_name: e.target.value })} className={inputClass}>
                          <option value="">Sélectionner...</option>
                          {ROUNDS.map(r => <option key={r} value={r}>{r}</option>)}
                        </select></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">N° Combat</label>
                        <input type="number" value={editingMatch.match_number ?? 1} onChange={(e) => setEditingMatch({ ...editingMatch, match_number: parseInt(e.target.value) })} className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Tatami</label>
                        <input type="number" min={1} value={editingMatch.tatami ?? 1} onChange={(e) => setEditingMatch({ ...editingMatch, tatami: parseInt(e.target.value) })} className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                        <select value={editingMatch.match_status || 'scheduled'} onChange={(e) => setEditingMatch({ ...editingMatch, match_status: e.target.value as MatchStatus })} className={inputClass}>
                          <option value="scheduled">Planifié</option><option value="in_progress">En cours</option><option value="completed">Terminé</option><option value="cancelled">Annulé</option>
                        </select></div>
                      <div><label className="block text-xs font-600 text-red-600 mb-1.5">🔴 Plastron Rouge — Nom</label>
                        <input type="text" value={editingMatch.red_name || ''} onChange={(e) => setEditingMatch({ ...editingMatch, red_name: e.target.value })} placeholder="Athlète en rouge" className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-red-600 mb-1.5">🔴 Club Rouge</label>
                        <input type="text" value={editingMatch.red_club || ''} onChange={(e) => setEditingMatch({ ...editingMatch, red_club: e.target.value })} placeholder="Club" className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-blue-600 mb-1.5">🔵 Plastron Bleu — Nom</label>
                        <input type="text" value={editingMatch.blue_name || ''} onChange={(e) => setEditingMatch({ ...editingMatch, blue_name: e.target.value })} placeholder="Athlète en bleu" className={inputClass} /></div>
                      <div><label className="block text-xs font-600 text-blue-600 mb-1.5">🔵 Club en Bleu</label>
                        <input type="text" value={editingMatch.blue_club || ''} onChange={(e) => setEditingMatch({ ...editingMatch, blue_club: e.target.value })} placeholder="Club" className={inputClass} /></div>
                    </div>
                    <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-navy-100">
                      <button onClick={() => setEditingMatch(null)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
                      <button onClick={saveMatch} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-all">
                        <Save size={14} />{saving ? 'Sauvegarde...' : 'Sauvegarder'}
                      </button>
                    </div>
                  </div>
                )}

                {scoringMatch && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
                      <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                        <h3 className="font-700 text-navy-800">Score — Combat #{scoringMatch.match_number}</h3>
                        <button onClick={() => setScoringMatch(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400"><X size={16} /></button>
                      </div>
                      <div className="p-6 space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="p-4 rounded-xl bg-red-50 border border-red-200">
                            <p className="font-700 text-red-700 text-sm mb-3">🔴 {scoringMatch.red_name || 'Rouge'}</p>
                            <div className="space-y-2">
                              <div><label className="text-xs font-600 text-red-600">Score</label>
                                <input type="number" min={0} value={scoringMatch.red_score} onChange={(e) => setScoringMatch({ ...scoringMatch, red_score: parseInt(e.target.value) || 0 })}
                                  className="w-full mt-1 px-3 py-2 rounded-lg border border-red-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white text-center text-lg font-800" /></div>
                              <div><label className="text-xs font-600 text-red-600">Gam-Jeom</label>
                                <input type="number" min={0} value={scoringMatch.red_penalties} onChange={(e) => setScoringMatch({ ...scoringMatch, red_penalties: parseInt(e.target.value) || 0 })}
                                  className="w-full mt-1 px-3 py-2 rounded-lg border border-red-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white text-center" /></div>
                            </div>
                          </div>
                          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
                            <p className="font-700 text-blue-700 text-sm mb-3">🔵 {scoringMatch.blue_name || 'Bleu'}</p>
                            <div className="space-y-2">
                              <div><label className="text-xs font-600 text-blue-600">Score</label>
                                <input type="number" min={0} value={scoringMatch.blue_score} onChange={(e) => setScoringMatch({ ...scoringMatch, blue_score: parseInt(e.target.value) || 0 })}
                                  className="w-full mt-1 px-3 py-2 rounded-lg border border-blue-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white text-center text-lg font-800" /></div>
                              <div><label className="text-xs font-600 text-blue-600">Gam-Jeom</label>
                                <input type="number" min={0} value={scoringMatch.blue_penalties} onChange={(e) => setScoringMatch({ ...scoringMatch, blue_penalties: parseInt(e.target.value) || 0 })}
                                  className="w-full mt-1 px-3 py-2 rounded-lg border border-blue-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white text-center" /></div>
                            </div>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Vainqueur</label>
                            <select value={scoringMatch.winner_side || ''} onChange={(e) => setScoringMatch({ ...scoringMatch, winner_side: e.target.value || null })} className={inputClass}>
                              <option value="">Pas encore décidé</option><option value="red">🔴 Rouge</option><option value="blue">🔵 Bleu</option><option value="draw">Égalité</option>
                            </select></div>
                          <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Méthode</label>
                            <select value={scoringMatch.win_method || ''} onChange={(e) => setScoringMatch({ ...scoringMatch, win_method: e.target.value as WinMethod })} className={inputClass}>
                              <option value="">—</option>
                              {WIN_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select></div>
                          <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                            <select value={scoringMatch.match_status} onChange={(e) => setScoringMatch({ ...scoringMatch, match_status: e.target.value as MatchStatus })} className={inputClass}>
                              <option value="scheduled">Planifié</option><option value="in_progress">En cours</option><option value="completed">Terminé</option><option value="cancelled">Annulé</option>
                            </select></div>
                          <div><label className="block text-xs font-600 text-navy-600 mb-1.5">Durée (sec)</label>
                            <input type="number" min={0} value={scoringMatch.duration_secs} onChange={(e) => setScoringMatch({ ...scoringMatch, duration_secs: parseInt(e.target.value) || 0 })}
                              className={inputClass} /></div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2 border-t border-navy-100">
                          <button onClick={() => setScoringMatch(null)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
                          <button onClick={updateMatchScore} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 disabled:opacity-50 transition-all">
                            <Save size={14} />{saving ? 'Sauvegarde...' : 'Enregistrer'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[800px]">
                      <thead className="bg-navy-50">
                        <tr>
                          {['#', 'Tour', 'Tatami', 'Plastron Rouge', 'Score', 'Plastron Bleu', 'Statut', 'Actions'].map(h => (
                            <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {matches.map((combat) => {
                          const sc = statusConfig[combat.match_status];
                          const StatusIcon = sc.icon;
                          return (
                            <tr key={combat.id} className={`hover:bg-navy-50/50 transition-colors ${combat.match_status === 'in_progress' ? 'bg-orange-50/30' : ''}`}>
                              <td className="px-4 py-3 text-sm font-700 text-navy-600">#{combat.match_number}</td>
                              <td className="px-4 py-3 text-xs text-navy-600">{combat.round_name}</td>
                              <td className="px-4 py-3 text-xs text-navy-500">T{combat.tatami}</td>
                              <td className="px-4 py-3"><p className="text-sm font-600 text-red-700">{combat.red_name || '—'}</p><p className="text-xs text-navy-400">{combat.red_club}</p></td>
                              <td className="px-4 py-3 text-center">
                                <div className="flex items-center gap-2 justify-center">
                                  <span className={`text-lg font-800 ${combat.winner_side === 'red' ? 'text-red-600' : 'text-navy-600'}`}>{combat.red_score}</span>
                                  <span className="text-navy-300 text-sm">—</span>
                                  <span className={`text-lg font-800 ${combat.winner_side === 'blue' ? 'text-blue-600' : 'text-navy-600'}`}>{combat.blue_score}</span>
                                </div>
                                {combat.win_method && <p className="text-xs text-navy-400 text-center">{combat.win_method}</p>}
                              </td>
                              <td className="px-4 py-3"><p className="text-sm font-600 text-blue-700">{combat.blue_name || '—'}</p><p className="text-xs text-navy-400">{combat.blue_club}</p></td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${sc.color}`}>
                                  <StatusIcon size={11} />{sc.label}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1">
                                  <button onClick={() => setScoringMatch(combat)} className="px-2 py-1 rounded-lg bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-colors">Score</button>
                                  <button onClick={() => setEditingMatch(combat)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors"><Pencil size={13} /></button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {matches.length === 0 && (
                          <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-navy-400">Aucun combat. Créez les combats de la compétition.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'results' && (
              <div className="space-y-4">
                <h2 className="font-700 text-navy-800">Résultats & Podium</h2>
                {categories.map((cat) => {
                  const catMatches = matches.filter(m => m.category_id === cat.id && m.match_status === 'completed');
                  const finaleMatch = catMatches.find(m => m.round_name === 'Finale');
                  const petiteFinaleMatch = catMatches.find(m => m.round_name === 'Petite finale');
                  return (
                    <div key={cat.id} className="bg-white rounded-2xl border border-navy-100 p-5">
                      <div className="flex items-center gap-2 mb-4">
                        <Trophy size={18} className="text-primary-600" />
                        <h3 className="font-700 text-navy-800">{cat.name}</h3>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${cat.gender === 'H' ? 'bg-blue-100 text-blue-700' : 'bg-pink-100 text-pink-700'}`}>{cat.gender}</span>
                      </div>
                      {finaleMatch ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="text-center p-4 rounded-xl bg-yellow-50 border border-yellow-200">
                            <Award size={24} className="text-yellow-500 mx-auto mb-2" />
                            <p className="text-xs font-600 text-yellow-700 mb-1">🥇 Champion</p>
                            <p className="font-800 text-navy-800">{finaleMatch.winner_side === 'red' ? finaleMatch.red_name : finaleMatch.blue_name}</p>
                            <p className="text-xs text-navy-400">{finaleMatch.winner_side === 'red' ? finaleMatch.red_club : finaleMatch.blue_club}</p>
                          </div>
                          <div className="text-center p-4 rounded-xl bg-gray-50 border border-gray-200">
                            <Award size={24} className="text-gray-400 mx-auto mb-2" />
                            <p className="text-xs font-600 text-gray-600 mb-1">🥈 Finaliste</p>
                            <p className="font-800 text-navy-800">{finaleMatch.winner_side === 'red' ? finaleMatch.blue_name : finaleMatch.red_name}</p>
                            <p className="text-xs text-navy-400">{finaleMatch.winner_side === 'red' ? finaleMatch.blue_club : finaleMatch.red_club}</p>
                          </div>
                          {petiteFinaleMatch && (
                            <div className="text-center p-4 rounded-xl bg-orange-50 border border-orange-200">
                              <Award size={24} className="text-orange-400 mx-auto mb-2" />
                              <p className="text-xs font-600 text-orange-700 mb-1">🥉 3e place</p>
                              <p className="font-800 text-navy-800">{petiteFinaleMatch.winner_side === 'red' ? petiteFinaleMatch.red_name : petiteFinaleMatch.blue_name}</p>
                              <p className="text-xs text-navy-400">{petiteFinaleMatch.winner_side === 'red' ? petiteFinaleMatch.red_club : petiteFinaleMatch.blue_club}</p>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-navy-400 text-center py-4">Aucun résultat final disponible pour cette catégorie</p>
                      )}
                      {catMatches.length > 0 && (
                        <div className="mt-4 pt-4 border-t border-navy-100">
                          <p className="text-xs font-600 text-navy-500 mb-2">{catMatches.length} match(s) terminé(s)</p>
                          <div className="space-y-1">
                            {catMatches.map(m => (
                              <div key={m.id} className="flex items-center gap-3 text-xs text-navy-600 py-1">
                                <span className="text-navy-400 w-24 shrink-0">{m.round_name}</span>
                                <span className={`font-600 ${m.winner_side === 'red' ? 'text-red-600' : 'text-navy-500'}`}>{m.red_name}</span>
                                <span className="font-800 text-navy-800">{m.red_score} — {m.blue_score}</span>
                                <span className={`font-600 ${m.winner_side === 'blue' ? 'text-blue-600' : 'text-navy-500'}`}>{m.blue_name}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {categories.length === 0 && (
                  <div className="bg-white rounded-xl border border-navy-100 p-8 text-center text-sm text-navy-400">Aucune catégorie définie pour cette compétition.</div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
