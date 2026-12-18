'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, RefreshCw, Trash2, CheckCircle2, Clock, ChevronDown, ChevronRight, Play, Trophy, Shuffle, MapPin, Users, Filter, Loader2, X, Edit2, Save } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { shuffleForDraw } from '@/lib/randomDraw';

// ─── Types ────────────────────────────────────────────────────────────────────

type MatchFormat = 'round_robin' | 'knockout';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type Gender = 'H' | 'F' | 'Mixte';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface Athlete {
  id: string;
  athlete_name: string;
  athlete_license: string;
  weight_category: string;
  age_category: string;
  gender: Gender;
  club?: string;
}

interface MatchPairing {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: Gender;
  format: MatchFormat;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_license: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_license: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  time_slot: string | null;
  duration_minutes: number;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  notes: string;
}

interface CategoryGroup {
  key: string;
  weight_category: string;
  age_category: string;
  gender: Gender;
  athletes: Athlete[];
  matches: MatchPairing[];
  expanded: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const WEIGHT_CATS_H = [
  'Fin (-54kg)', 'Fin (-58kg)', 'Léger (-63kg)', 'Welter (-68kg)',
  'Moyen (-74kg)', 'Mi-Lourd (-80kg)', 'Lourd (-87kg)', 'Super Lourd (+87kg)',
];
const WEIGHT_CATS_F = [
  'Fin (-46kg)', 'Fin (-49kg)', 'Léger (-53kg)', 'Welter (-57kg)',
  'Moyen (-62kg)', 'Mi-Lourd (-67kg)', 'Lourd (-73kg)', 'Super Lourd (+73kg)',
];
const AGE_CATS = [
  'Poussin (8-9 ans)', 'Benjamin (10-11 ans)', 'Minime (12-13 ans)',
  'Cadet (14-15 ans)', 'Junior (16-17 ans)', 'Senior (18-35 ans)', 'Vétéran (36+ ans)',
];
const TATAMIS = ['Tatami 1', 'Tatami 2', 'Tatami 3', 'Tatami 4', 'Tatami 5', 'Tatami 6'];

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:     { label: 'En attente',  color: 'bg-gray-100 text-gray-600',   icon: <Clock size={12} /> },
  in_progress: { label: 'En cours',    color: 'bg-amber-100 text-amber-700', icon: <Play size={12} /> },
  completed:   { label: 'Terminé',     color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={12} /> },
  cancelled:   { label: 'Annulé',      color: 'bg-red-100 text-red-600',     icon: <X size={12} /> },
};

// ─── Pairing Algorithms ───────────────────────────────────────────────────────

function generateRoundRobin(athletes: Athlete[], competitionId: string, tatami: string, baseTime: Date, durationMin: number): Omit<MatchPairing, 'id'>[] {
  const matches: Omit<MatchPairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  // Standard round-robin rotation algorithm
  const list = [...athletes];
  if (n % 2 !== 0) list.push({ id: 'bye', athlete_name: 'BYE', athlete_license: '', weight_category: '', age_category: '', gender: 'H' });
  const total = list.length;
  const rounds = total - 1;
  let matchNum = 1;
  let slotTime = new Date(baseTime);

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < total / 2; i++) {
      const a1 = list[i];
      const a2 = list[total - 1 - i];
      const isBye = a1.id === 'bye' || a2.id === 'bye';
      const real1 = a1.id === 'bye' ? a2 : a1;
      const real2 = a2.id === 'bye' ? a1 : a2;
      matches.push({
        competition_id: competitionId,
        weight_category: athletes[0].weight_category,
        age_category: athletes[0].age_category,
        gender: athletes[0].gender,
        format: 'round_robin',
        round_number: r + 1,
        match_number: matchNum++,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club || '',
        athlete2_name: isBye ? 'BYE' : real2.athlete_name,
        athlete2_license: isBye ? '' : real2.athlete_license,
        athlete2_club: isBye ? '' : (real2.club || ''),
        is_bye: isBye,
        tatami,
        time_slot: slotTime.toISOString(),
        duration_minutes: durationMin,
        status: 'pending',
        winner_name: '',
        score_athlete1: '',
        score_athlete2: '',
        notes: '',
      });
      slotTime = new Date(slotTime.getTime() + (durationMin + 2) * 60000);
    }
    // Rotate: fix first element, rotate rest
    const last = list.pop()!;
    list.splice(1, 0, last);
  }
  return matches;
}

function generateKnockout(athletes: Athlete[], competitionId: string, tatami: string, baseTime: Date, durationMin: number): Omit<MatchPairing, 'id'>[] {
  const matches: Omit<MatchPairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  // Seed athletes (shuffle for fairness)
  const seeded = shuffleForDraw(athletes);
  // Pad to next power of 2
  const size = Math.pow(2, Math.ceil(Math.log2(n)));
  while (seeded.length < size) seeded.push({ id: 'bye', athlete_name: 'BYE', athlete_license: '', weight_category: '', age_category: '', gender: 'H' });

  let matchNum = 1;
  let slotTime = new Date(baseTime);
  let round = 1;
  let current = seeded;

  while (current.length > 1) {
    const next: Athlete[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a1 = current[i];
      const a2 = current[i + 1];
      const isBye = a1.id === 'bye' || a2.id === 'bye';
      const real1 = a1.id === 'bye' ? a2 : a1;
      const real2 = a2.id === 'bye' ? a1 : a2;
      matches.push({
        competition_id: competitionId,
        weight_category: athletes[0].weight_category,
        age_category: athletes[0].age_category,
        gender: athletes[0].gender,
        format: 'knockout',
        round_number: round,
        match_number: matchNum++,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club || '',
        athlete2_name: isBye ? 'BYE' : real2.athlete_name,
        athlete2_license: isBye ? '' : real2.athlete_license,
        athlete2_club: isBye ? '' : (real2.club || ''),
        is_bye: isBye,
        tatami,
        time_slot: slotTime.toISOString(),
        duration_minutes: durationMin,
        status: isBye ? 'completed' : 'pending',
        winner_name: isBye ? real1.athlete_name : '',
        score_athlete1: '',
        score_athlete2: '',
        notes: isBye ? 'Exemption (BYE)' : '',
      });
      slotTime = new Date(slotTime.getTime() + (durationMin + 2) * 60000);
      // Winner placeholder for next round
      next.push(isBye ? real1 : { ...real1, id: `winner_${matchNum}` });
    }
    current = next;
    round++;
  }
  return matches;
}

// ─── Round label helper ───────────────────────────────────────────────────────

function getRoundLabel(format: MatchFormat, roundNum: number, totalRounds: number): string {
  if (format === 'round_robin') return `Tour ${roundNum}`;
  const remaining = totalRounds - roundNum;
  if (remaining === 0) return 'Finale';
  if (remaining === 1) return 'Demi-finale';
  if (remaining === 2) return 'Quart de finale';
  return `Tour ${roundNum}`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function KyorugiMatchPairingsPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [format, setFormat] = useState<MatchFormat>('knockout');
  const [filterGender, setFilterGender] = useState<string>('all');
  const [filterWeight, setFilterWeight] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [defaultTatami, setDefaultTatami] = useState<string>('Tatami 1');
  const [baseTimeStr, setBaseTimeStr] = useState<string>('');
  const [durationMin, setDurationMin] = useState<number>(3);
  const [categories, setCategories] = useState<CategoryGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingMatch, setEditingMatch] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<MatchPairing>>({});

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .order('date_start', { ascending: false })
        .limit(30);
      if (data) setCompetitions(data);
    };
    load();
  }, []);

  // ── Load existing pairings ─────────────────────────────────────────────────
  const loadPairings = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    try {
      // Load registrations for athletes
      const { data: regs } = await supabase
        .from('kyorugi_registrations')
        .select('id, athlete_name, athlete_license, weight_category, age_category, athlete_gender')
        .eq('competition_id', selectedComp)
        .eq('registration_status', 'approved');

      // Load existing pairings
      const { data: pairings } = await supabase
        .from('kyorugi_match_pairings')
        .select('*')
        .eq('competition_id', selectedComp)
        .order('weight_category')
        .order('round_number')
        .order('match_number');

      // Group by category
      const athletes: Athlete[] = (regs || []).map((r: any) => ({
        id: r.id,
        athlete_name: r.athlete_name,
        athlete_license: r.athlete_license || '',
        weight_category: r.weight_category,
        age_category: r.age_category,
        gender: r.athlete_gender || 'H',
        club: '',
      }));

      const catMap = new Map<string, CategoryGroup>();
      athletes.forEach(a => {
        const key = `${a.weight_category}|${a.age_category}|${a.gender}`;
        if (!catMap.has(key)) {
          catMap.set(key, {
            key,
            weight_category: a.weight_category,
            age_category: a.age_category,
            gender: a.gender,
            athletes: [],
            matches: [],
            expanded: true,
          });
        }
        catMap.get(key)!.athletes.push(a);
      });

      // Attach pairings to categories
      (pairings || []).forEach((p: any) => {
        const key = `${p.weight_category}|${p.age_category}|${p.gender}`;
        if (!catMap.has(key)) {
          catMap.set(key, {
            key,
            weight_category: p.weight_category,
            age_category: p.age_category,
            gender: p.gender,
            athletes: [],
            matches: [],
            expanded: true,
          });
        }
        catMap.get(key)!.matches.push(p as MatchPairing);
      });

      setCategories(Array.from(catMap.values()));
    } finally {
      setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => { loadPairings(); }, [loadPairings]);

  // ── Generate pairings ──────────────────────────────────────────────────────
  const handleGenerate = async () => {
    if (!selectedComp) { showToast('Sélectionnez une compétition', 'error'); return; }
    setGenerating(true);
    try {
      const base = baseTimeStr ? new Date(baseTimeStr) : new Date();
      const allNew: Omit<MatchPairing, 'id'>[] = [];

      categories.forEach(cat => {
        if (cat.athletes.length < 2) return;
        const generated = format === 'round_robin'
          ? generateRoundRobin(cat.athletes, selectedComp, defaultTatami, base, durationMin)
          : generateKnockout(cat.athletes, selectedComp, defaultTatami, base, durationMin);
        allNew.push(...generated);
      });

      if (allNew.length === 0) {
        showToast('Aucun athlète approuvé trouvé pour générer des matchs', 'error');
        return;
      }

      // Delete existing pairings for this competition
      await supabase.from('kyorugi_match_pairings').delete().eq('competition_id', selectedComp);

      // Insert new
      const { error } = await supabase.from('kyorugi_match_pairings').insert(allNew);
      if (error) throw error;

      showToast(`${allNew.length} appariements générés avec succès`, 'success');
      await loadPairings();
    } catch (e: any) {
      showToast(e.message || 'Erreur lors de la génération', 'error');
    } finally {
      setGenerating(false);
    }
  };

  // ── Update match status ────────────────────────────────────────────────────
  const updateStatus = async (matchId: string, status: MatchStatus) => {
    const { error } = await supabase
      .from('kyorugi_match_pairings')
      .update({ status })
      .eq('id', matchId);
    if (error) { showToast('Erreur mise à jour statut', 'error'); return; }
    setCategories(prev => prev.map(cat => ({
      ...cat,
      matches: cat.matches.map(m => m.id === matchId ? { ...m, status } : m),
    })));
  };

  // ── Save edit ──────────────────────────────────────────────────────────────
  const saveEdit = async (matchId: string) => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from('kyorugi_match_pairings')
        .update(editValues)
        .eq('id', matchId);
      if (error) throw error;
      setCategories(prev => prev.map(cat => ({
        ...cat,
        matches: cat.matches.map(m => m.id === matchId ? { ...m, ...editValues } : m),
      })));
      setEditingMatch(null);
      setEditValues({});
      showToast('Match mis à jour', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Delete all pairings ────────────────────────────────────────────────────
  const deleteAll = async () => {
    if (!selectedComp) return;
    if (!confirm('Supprimer tous les appariements de cette compétition ?')) return;
    await supabase.from('kyorugi_match_pairings').delete().eq('competition_id', selectedComp);
    showToast('Appariements supprimés', 'success');
    await loadPairings();
  };

  // ── Toggle category expand ─────────────────────────────────────────────────
  const toggleCat = (key: string) => {
    setCategories(prev => prev.map(c => c.key === key ? { ...c, expanded: !c.expanded } : c));
  };

  // ── Filtered categories ────────────────────────────────────────────────────
  const filteredCats = categories.filter(cat => {
    if (filterGender !== 'all' && cat.gender !== filterGender) return false;
    if (filterWeight !== 'all' && cat.weight_category !== filterWeight) return false;
    return true;
  });

  // ── KPIs ───────────────────────────────────────────────────────────────────
  const allMatches = categories.flatMap(c => c.matches);
  const kpis = {
    total: allMatches.length,
    pending: allMatches.filter(m => m.status === 'pending').length,
    inProgress: allMatches.filter(m => m.status === 'in_progress').length,
    completed: allMatches.filter(m => m.status === 'completed').length,
  };

  const totalAthletes = categories.reduce((s, c) => s + c.athletes.length, 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="bg-gradient-to-r from-[#0a1628] to-[#1a3a5c] text-white px-4 py-6 md:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2 bg-white/10 rounded-xl">
              <Swords size={22} className="text-orange-400" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-700 leading-tight">
                Appariements Kyorugi — Round-Robin & Élimination Directe
              </h1>
              <p className="text-white/60 text-sm mt-0.5">
                Génération automatique par catégorie de poids · Créneaux horaires · Tatami · Statut en direct
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 space-y-6">

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Matchs', value: kpis.total, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'En attente', value: kpis.pending, color: 'text-gray-600', bg: 'bg-gray-50' },
            { label: 'En cours', value: kpis.inProgress, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Terminés', value: kpis.completed, color: 'text-green-600', bg: 'bg-green-50' },
          ].map(k => (
            <div key={k.label} className={`${k.bg} rounded-2xl p-4 border border-white shadow-sm`}>
              <p className="text-xs text-gray-500 font-500">{k.label}</p>
              <p className={`text-3xl font-700 mt-1 ${k.color}`}>{k.value}</p>
            </div>
          ))}
        </div>

        {/* ── Config Panel ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
          <h2 className="text-base font-700 text-gray-800 mb-4 flex items-center gap-2">
            <Shuffle size={16} className="text-orange-500" />
            Configuration des Appariements
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Competition */}
            <div>
              <label className="block text-xs font-600 text-gray-600 mb-1">Compétition *</label>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-gray-50"
              >
                <option value="">— Sélectionner —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* Format */}
            <div>
              <label className="block text-xs font-600 text-gray-600 mb-1">Format</label>
              <div className="flex gap-2">
                {(['knockout', 'round_robin'] as MatchFormat[]).map(f => (
                  <button
                    key={f}
                    onClick={() => setFormat(f)}
                    className={`flex-1 py-2.5 rounded-xl text-sm font-600 border transition-all ${
                      format === f
                        ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:border-orange-300'
                    }`}
                  >
                    {f === 'knockout' ? '🏆 Élimination' : '🔄 Round-Robin'}
                  </button>
                ))}
              </div>
            </div>

            {/* Tatami */}
            <div>
              <label className="block text-xs font-600 text-gray-600 mb-1">Tatami par défaut</label>
              <select
                value={defaultTatami}
                onChange={e => setDefaultTatami(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-gray-50"
              >
                {TATAMIS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            {/* Base time */}
            <div>
              <label className="block text-xs font-600 text-gray-600 mb-1">Heure de début</label>
              <input
                type="datetime-local"
                value={baseTimeStr}
                onChange={e => setBaseTimeStr(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-gray-50"
              />
            </div>

            {/* Duration */}
            <div>
              <label className="block text-xs font-600 text-gray-600 mb-1">Durée par match (min)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={durationMin}
                onChange={e => setDurationMin(Number(e.target.value))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-gray-50"
              />
            </div>

            {/* Athletes info */}
            <div className="flex items-end">
              <div className="w-full bg-blue-50 rounded-xl px-4 py-2.5 border border-blue-100">
                <p className="text-xs text-blue-600 font-500">Athlètes approuvés</p>
                <p className="text-2xl font-700 text-blue-700">{totalAthletes}</p>
                <p className="text-xs text-blue-500">{categories.length} catégorie(s)</p>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-3 mt-5 pt-4 border-t border-gray-100">
            <button
              onClick={handleGenerate}
              disabled={!selectedComp || generating}
              className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-sm font-600 disabled:opacity-50 transition-colors shadow-sm"
            >
              {generating ? <Loader2 size={15} className="animate-spin" /> : <Shuffle size={15} />}
              Générer les Appariements
            </button>
            <button
              onClick={loadPairings}
              disabled={!selectedComp || loading}
              className="flex items-center gap-2 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-sm font-600 transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            {allMatches.length > 0 && (
              <button
                onClick={deleteAll}
                className="flex items-center gap-2 px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-sm font-600 transition-colors"
              >
                <Trash2 size={15} />
                Supprimer tout
              </button>
            )}
          </div>
        </div>

        {/* ── Filters ── */}
        {allMatches.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-600 text-gray-600">
                <Filter size={14} />
                Filtres :
              </div>
              <select
                value={filterGender}
                onChange={e => setFilterGender(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-orange-400"
              >
                <option value="all">Tous genres</option>
                <option value="H">Hommes</option>
                <option value="F">Femmes</option>
              </select>
              <select
                value={filterWeight}
                onChange={e => setFilterWeight(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-orange-400"
              >
                <option value="all">Toutes catégories poids</option>
                {[...WEIGHT_CATS_H, ...WEIGHT_CATS_F].filter((v, i, a) => a.indexOf(v) === i).map(w => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-orange-400"
              >
                <option value="all">Tous statuts</option>
                <option value="pending">En attente</option>
                <option value="in_progress">En cours</option>
                <option value="completed">Terminés</option>
              </select>
            </div>
          </div>
        )}

        {/* ── Loading ── */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={32} className="animate-spin text-orange-400" />
          </div>
        )}

        {/* ── No competition selected ── */}
        {!selectedComp && !loading && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-12 text-center">
            <Swords size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-500">Sélectionnez une compétition pour voir ou générer les appariements</p>
          </div>
        )}

        {/* ── No matches yet ── */}
        {selectedComp && !loading && allMatches.length === 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-12 text-center">
            <Shuffle size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-600 font-600 mb-1">Aucun appariement généré</p>
            <p className="text-gray-400 text-sm">
              {totalAthletes > 0
                ? `${totalAthletes} athlète(s) approuvé(s) disponibles — cliquez sur "Générer les Appariements"`
                : 'Aucun athlète approuvé pour cette compétition'}
            </p>
          </div>
        )}

        {/* ── Category Groups ── */}
        {!loading && filteredCats.map(cat => {
          const catMatches = filterStatus === 'all'
            ? cat.matches
            : cat.matches.filter(m => m.status === filterStatus);
          const rounds = [...new Set(catMatches.map(m => m.round_number))].sort((a, b) => a - b);
          const maxRound = Math.max(...cat.matches.map(m => m.round_number), 1);

          return (
            <div key={cat.key} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
              {/* Category header */}
              <button
                onClick={() => toggleCat(cat.key)}
                className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-orange-50 rounded-xl">
                    <Scale size={16} className="text-orange-500" />
                  </div>
                  <div className="text-left">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-700 text-gray-800">{cat.weight_category}</span>
                      <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full font-500">{cat.age_category}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${cat.gender === 'H' ? 'bg-blue-100 text-blue-700' : 'bg-pink-100 text-pink-700'}`}>
                        {cat.gender === 'H' ? '♂ Hommes' : '♀ Femmes'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                      <span className="flex items-center gap-1"><Users size={11} />{cat.athletes.length} athlètes</span>
                      <span className="flex items-center gap-1"><Swords size={11} />{cat.matches.length} matchs</span>
                      <span className="flex items-center gap-1"><CheckCircle2 size={11} className="text-green-500" />{cat.matches.filter(m => m.status === 'completed').length} terminés</span>
                    </div>
                  </div>
                </div>
                {cat.expanded ? <ChevronDown size={18} className="text-gray-400" /> : <ChevronRight size={18} className="text-gray-400" />}
              </button>

              {cat.expanded && (
                <div className="border-t border-gray-100">
                  {catMatches.length === 0 ? (
                    <p className="text-center text-gray-400 text-sm py-6">Aucun match pour ce filtre</p>
                  ) : (
                    rounds.map(roundNum => {
                      const roundMatches = catMatches.filter(m => m.round_number === roundNum);
                      const roundLabel = getRoundLabel(cat.matches[0]?.format || 'knockout', roundNum, maxRound);
                      return (
                        <div key={roundNum} className="px-5 py-4">
                          <div className="flex items-center gap-2 mb-3">
                            <div className="h-px flex-1 bg-gray-100" />
                            <span className="text-xs font-700 text-gray-500 uppercase tracking-wide px-2">{roundLabel}</span>
                            <div className="h-px flex-1 bg-gray-100" />
                          </div>
                          <div className="space-y-3">
                            {roundMatches.map(match => {
                              const isEditing = editingMatch === match.id;
                              const cfg = STATUS_CONFIG[match.status];
                              return (
                                <div
                                  key={match.id}
                                  className={`rounded-xl border p-4 transition-all ${
                                    match.status === 'in_progress' ? 'border-amber-300 bg-amber-50/50' :
                                    match.status === 'completed'? 'border-green-200 bg-green-50/30' : 'border-gray-200 bg-gray-50/50'
                                  }`}
                                >
                                  {isEditing ? (
                                    /* Edit mode */
                                    <div className="space-y-3">
                                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                        <div>
                                          <label className="text-xs font-600 text-gray-500 block mb-1">Tatami</label>
                                          <select
                                            value={editValues.tatami ?? match.tatami}
                                            onChange={e => setEditValues(v => ({ ...v, tatami: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                                          >
                                            {TATAMIS.map(t => <option key={t} value={t}>{t}</option>)}
                                          </select>
                                        </div>
                                        <div>
                                          <label className="text-xs font-600 text-gray-500 block mb-1">Statut</label>
                                          <select
                                            value={editValues.status ?? match.status}
                                            onChange={e => setEditValues(v => ({ ...v, status: e.target.value as MatchStatus }))}
                                            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                                          >
                                            <option value="pending">En attente</option>
                                            <option value="in_progress">En cours</option>
                                            <option value="completed">Terminé</option>
                                            <option value="cancelled">Annulé</option>
                                          </select>
                                        </div>
                                        <div>
                                          <label className="text-xs font-600 text-gray-500 block mb-1">Score {match.athlete1_name.split(' ')[0]}</label>
                                          <input
                                            value={editValues.score_athlete1 ?? match.score_athlete1}
                                            onChange={e => setEditValues(v => ({ ...v, score_athlete1: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                                            placeholder="ex: 12"
                                          />
                                        </div>
                                        <div>
                                          <label className="text-xs font-600 text-gray-500 block mb-1">Score {match.athlete2_name?.split(' ')[0]}</label>
                                          <input
                                            value={editValues.score_athlete2 ?? match.score_athlete2}
                                            onChange={e => setEditValues(v => ({ ...v, score_athlete2: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                                            placeholder="ex: 8"
                                          />
                                        </div>
                                      </div>
                                      <div>
                                        <label className="text-xs font-600 text-gray-500 block mb-1">Vainqueur</label>
                                        <select
                                          value={editValues.winner_name ?? match.winner_name}
                                          onChange={e => setEditValues(v => ({ ...v, winner_name: e.target.value }))}
                                          className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                                        >
                                          <option value="">— Aucun —</option>
                                          <option value={match.athlete1_name}>{match.athlete1_name}</option>
                                          {!match.is_bye && <option value={match.athlete2_name}>{match.athlete2_name}</option>}
                                        </select>
                                      </div>
                                      <div className="flex gap-2">
                                        <button
                                          onClick={() => saveEdit(match.id)}
                                          disabled={saving}
                                          className="flex items-center gap-1.5 px-3 py-1.5 bg-green-500 text-white rounded-lg text-xs font-600"
                                        >
                                          {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                                          Enregistrer
                                        </button>
                                        <button
                                          onClick={() => { setEditingMatch(null); setEditValues({}); }}
                                          className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-600 rounded-lg text-xs font-600"
                                        >
                                          <X size={12} />
                                          Annuler
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    /* View mode */
                                    <div className="flex flex-col md:flex-row md:items-center gap-3">
                                      {/* Match number */}
                                      <div className="shrink-0 w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-xs font-700 text-gray-600">
                                        {match.match_number}
                                      </div>

                                      {/* Athletes */}
                                      <div className="flex-1 flex items-center gap-2 min-w-0">
                                        <div className="flex-1 min-w-0">
                                          <p className="font-600 text-gray-800 text-sm truncate">{match.athlete1_name}</p>
                                          {match.athlete1_club && <p className="text-xs text-gray-400 truncate">{match.athlete1_club}</p>}
                                          {match.score_athlete1 && <p className="text-xs font-700 text-blue-600">{match.score_athlete1} pts</p>}
                                        </div>
                                        <div className="shrink-0 px-2 py-1 bg-gray-200 rounded-lg text-xs font-700 text-gray-500">VS</div>
                                        <div className="flex-1 min-w-0 text-right">
                                          {match.is_bye ? (
                                            <p className="text-xs text-gray-400 italic">BYE (Exemption)</p>
                                          ) : (
                                            <>
                                              <p className="font-600 text-gray-800 text-sm truncate">{match.athlete2_name}</p>
                                              {match.athlete2_club && <p className="text-xs text-gray-400 truncate">{match.athlete2_club}</p>}
                                              {match.score_athlete2 && <p className="text-xs font-700 text-blue-600">{match.score_athlete2} pts</p>}
                                            </>
                                          )}
                                        </div>
                                      </div>

                                      {/* Meta */}
                                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        {match.tatami && (
                                          <span className="flex items-center gap-1 text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded-lg">
                                            <MapPin size={11} />{match.tatami}
                                          </span>
                                        )}
                                        {match.time_slot && (
                                          <span className="flex items-center gap-1 text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded-lg">
                                            <Clock size={11} />
                                            {new Date(match.time_slot).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                          </span>
                                        )}
                                        {match.winner_name && (
                                          <span className="flex items-center gap-1 text-xs text-yellow-700 bg-yellow-100 px-2 py-1 rounded-lg font-600">
                                            <Trophy size={11} />{match.winner_name}
                                          </span>
                                        )}
                                        {/* Status badge */}
                                        <span className={`flex items-center gap-1 text-xs px-2 py-1 rounded-lg font-600 ${cfg.color}`}>
                                          {cfg.icon}{cfg.label}
                                        </span>
                                      </div>

                                      {/* Quick actions */}
                                      <div className="flex items-center gap-1 shrink-0">
                                        {match.status === 'pending' && (
                                          <button
                                            onClick={() => updateStatus(match.id, 'in_progress')}
                                            title="Démarrer"
                                            className="p-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-700 transition-colors"
                                          >
                                            <Play size={13} />
                                          </button>
                                        )}
                                        {match.status === 'in_progress' && (
                                          <button
                                            onClick={() => updateStatus(match.id, 'completed')}
                                            title="Terminer"
                                            className="p-1.5 rounded-lg bg-green-100 hover:bg-green-200 text-green-700 transition-colors"
                                          >
                                            <CheckCircle2 size={13} />
                                          </button>
                                        )}
                                        <button
                                          onClick={() => { setEditingMatch(match.id); setEditValues({}); }}
                                          title="Modifier"
                                          className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 transition-colors"
                                        >
                                          <Edit2 size={13} />
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Scale icon (not in lucide by default, use a simple SVG)
function Scale({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M16 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z" />
      <path d="M2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z" />
      <path d="M7 21h10" />
      <path d="M12 3v18" />
      <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
    </svg>
  );
}
