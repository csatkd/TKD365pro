'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Calendar, MapPin, Plus, Trash2, Edit2, Save, X, Loader2, Swords, Star, Zap, Search, Shield, LayoutGrid, List } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'postponed' | 'cancelled';
type ViewMode = 'calendar' | 'list';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
}

interface BracketPool {
  id: string;
  pool_label: string;
  discipline: Discipline;
  age_category: string;
  gender: string;
  weight_min: number | null;
  weight_max: number | null;
  bracket_status: string;
  athlete_count: number;
}

interface ScheduledMatch {
  id: string;
  competition_id: string;
  bracket_session_id: string | null;
  pool_label: string;
  discipline: Discipline;
  ring_number: string;
  match_date: string;
  match_time: string;
  round_label: string;
  match_number: number;
  athlete_a_name: string;
  athlete_a_club: string;
  athlete_b_name: string;
  athlete_b_club: string;
  status: MatchStatus;
  notes: string;
  created_by: string | null;
}

interface MatchFormData {
  competition_id: string;
  bracket_session_id: string;
  pool_label: string;
  discipline: Discipline;
  ring_number: string;
  match_date: string;
  match_time: string;
  round_label: string;
  match_number: number;
  athlete_a_name: string;
  athlete_a_club: string;
  athlete_b_name: string;
  athlete_b_club: string;
  status: MatchStatus;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { value: Discipline; label: string; color: string; bg: string; border: string; icon: React.ReactNode }[] = [
  { value: 'kyorugi', label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  { value: 'poomsae', label: 'Poomsae',  color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={13} /> },
  { value: 'casse',   label: 'Cassé',    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={13} /> },
];

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
  scheduled:   { label: 'Planifié',    color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',    color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  completed:   { label: 'Terminé',     color: 'text-slate-600',   bg: 'bg-slate-100',  border: 'border-slate-200',   dot: 'bg-slate-400' },
  postponed:   { label: 'Reporté',     color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200',   dot: 'bg-amber-500' },
  cancelled:   { label: 'Annulé',      color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200',     dot: 'bg-red-500' },
};

const ROUND_OPTIONS = [
  'Tour de qualification', 'Huitièmes de finale', 'Quarts de finale',
  'Demi-finales', 'Finale Bronze', 'Finale', 'Repêchage'
];

const RING_OPTIONS = Array.from({ length: 12 }, (_, i) => `Ring ${i + 1}`);

const EMPTY_FORM: MatchFormData = {
  competition_id: '',
  bracket_session_id: '',
  pool_label: '',
  discipline: 'kyorugi',
  ring_number: 'Ring 1',
  match_date: new Date().toISOString().split('T')[0],
  match_time: '09:00',
  round_label: 'Tour de qualification',
  match_number: 1,
  athlete_a_name: '',
  athlete_a_club: '',
  athlete_b_name: '',
  athlete_b_club: '',
  status: 'scheduled',
  notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getDisciplineConfig(d: Discipline) {
  return DISCIPLINES.find(x => x.value === d) ?? DISCIPLINES[0];
}

function groupByDate(matches: ScheduledMatch[]): Record<string, ScheduledMatch[]> {
  return matches.reduce((acc, m) => {
    const key = m.match_date;
    if (!acc[key]) acc[key] = [];
    acc[key].push(m);
    return acc;
  }, {} as Record<string, ScheduledMatch[]>);
}

function groupByRing(matches: ScheduledMatch[]): Record<string, ScheduledMatch[]> {
  return matches.reduce((acc, m) => {
    const key = m.ring_number;
    if (!acc[key]) acc[key] = [];
    acc[key].push(m);
    return acc;
  }, {} as Record<string, ScheduledMatch[]>);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function TournamentMatchCalendarPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const supabase = createClient();

  // State
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [bracketPools, setBracketPools] = useState<BracketPool[]>([]);
  const [matches, setMatches] = useState<ScheduledMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [poolsLoading, setPoolsLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MatchFormData>({ ...EMPTY_FORM });

  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'all'>('all');
  const [filterRing, setFilterRing] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<MatchStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, city')
        .order('date_start', { ascending: false })
        .limit(30);
      if (error) { console.log('competitions fetch error:', error.message); return; }
      setCompetitions(data ?? []);
      if (data && data.length > 0 && !selectedCompetition) {
        setSelectedCompetition(data[0].id);
      }
    } catch (e: any) { console.log('fetchCompetitions error:', e.message); }
  }, [supabase, selectedCompetition]);

  const fetchBracketPools = useCallback(async (compId: string) => {
    if (!compId) return;
    setPoolsLoading(true);
    try {
      const { data, error } = await supabase
        .from('bracket_generation_sessions')
        .select('id, pool_label, discipline, age_category, gender, weight_min, weight_max, bracket_status, athlete_count')
        .eq('competition_id', compId)
        .order('created_at', { ascending: true });
      if (error) { console.log('pools fetch error:', error.message); return; }
      setBracketPools(data ?? []);
    } catch (e: any) { console.log('fetchBracketPools error:', e.message); }
    finally { setPoolsLoading(false); }
  }, [supabase]);

  const fetchMatches = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('tournament_match_calendar')
        .select('*')
        .eq('competition_id', compId)
        .order('match_date', { ascending: true })
        .order('match_time', { ascending: true });
      if (error) { console.log('matches fetch error:', error.message); return; }
      setMatches(data ?? []);
    } catch (e: any) { console.log('fetchMatches error:', e.message); }
    finally { setLoading(false); }
  }, [supabase]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  useEffect(() => {
    if (selectedCompetition) {
      fetchBracketPools(selectedCompetition);
      fetchMatches(selectedCompetition);
      setForm(f => ({ ...f, competition_id: selectedCompetition }));
    }
  }, [selectedCompetition, fetchBracketPools, fetchMatches]);

  // ─── CRUD ───────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!form.competition_id || !form.pool_label || !form.athlete_a_name || !form.athlete_b_name) {
      showToast('Veuillez remplir tous les champs obligatoires.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        competition_id: form.competition_id,
        bracket_session_id: form.bracket_session_id || null,
        pool_label: form.pool_label,
        discipline: form.discipline,
        ring_number: form.ring_number,
        match_date: form.match_date,
        match_time: form.match_time,
        round_label: form.round_label,
        match_number: form.match_number,
        athlete_a_name: form.athlete_a_name,
        athlete_a_club: form.athlete_a_club,
        athlete_b_name: form.athlete_b_name,
        athlete_b_club: form.athlete_b_club,
        status: form.status,
        notes: form.notes,
        created_by: user?.id ?? null,
      };

      if (editingId) {
        const { error } = await supabase
          .from('tournament_match_calendar')
          .update(payload)
          .eq('id', editingId);
        if (error) { showToast('Erreur lors de la mise à jour.', 'error'); return; }
        showToast('Match mis à jour avec succès.', 'success');
      } else {
        const { error } = await supabase
          .from('tournament_match_calendar')
          .insert(payload);
        if (error) { showToast('Erreur lors de la création.', 'error'); return; }
        showToast('Match planifié avec succès.', 'success');
      }

      setShowForm(false);
      setEditingId(null);
      setForm({ ...EMPTY_FORM, competition_id: selectedCompetition });
      fetchMatches(selectedCompetition);
    } catch (e: any) { showToast('Erreur inattendue.', 'error'); }
    finally { setSaving(false); }
  };

  const handleEdit = (match: ScheduledMatch) => {
    setForm({
      competition_id: match.competition_id,
      bracket_session_id: match.bracket_session_id ?? '',
      pool_label: match.pool_label,
      discipline: match.discipline,
      ring_number: match.ring_number,
      match_date: match.match_date,
      match_time: match.match_time,
      round_label: match.round_label,
      match_number: match.match_number,
      athlete_a_name: match.athlete_a_name,
      athlete_a_club: match.athlete_a_club,
      athlete_b_name: match.athlete_b_name,
      athlete_b_club: match.athlete_b_club,
      status: match.status,
      notes: match.notes,
    });
    setEditingId(match.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer ce match du calendrier ?')) return;
    try {
      const { error } = await supabase
        .from('tournament_match_calendar')
        .delete()
        .eq('id', id);
      if (error) { showToast('Erreur lors de la suppression.', 'error'); return; }
      showToast('Match supprimé.', 'success');
      fetchMatches(selectedCompetition);
    } catch (e: any) { showToast('Erreur inattendue.', 'error'); }
  };

  const handleStatusChange = async (id: string, status: MatchStatus) => {
    try {
      const { error } = await supabase
        .from('tournament_match_calendar')
        .update({ status })
        .eq('id', id);
      if (error) { showToast('Erreur mise à jour statut.', 'error'); return; }
      setMatches(prev => prev.map(m => m.id === id ? { ...m, status } : m));
    } catch (e: any) { showToast('Erreur inattendue.', 'error'); }
  };

  const handlePoolSelect = (pool: BracketPool) => {
    setForm(f => ({
      ...f,
      bracket_session_id: pool.id,
      pool_label: pool.pool_label,
      discipline: pool.discipline as Discipline,
    }));
  };

  // ─── Filtered Matches ───────────────────────────────────────────────────────

  const filteredMatches = matches.filter(m => {
    if (filterDiscipline !== 'all' && m.discipline !== filterDiscipline) return false;
    if (filterRing !== 'all' && m.ring_number !== filterRing) return false;
    if (filterStatus !== 'all' && m.status !== filterStatus) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        m.athlete_a_name.toLowerCase().includes(q) ||
        m.athlete_b_name.toLowerCase().includes(q) ||
        m.pool_label.toLowerCase().includes(q) ||
        m.round_label.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const byDate = groupByDate(filteredMatches);
  const byRing = groupByRing(filteredMatches);
  const sortedDates = Object.keys(byDate).sort();
  const sortedRings = Object.keys(byRing).sort();

  const usedRings = [...new Set(matches.map(m => m.ring_number))].sort();

  // ─── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: matches.length,
    scheduled: matches.filter(m => m.status === 'scheduled').length,
    inProgress: matches.filter(m => m.status === 'in_progress').length,
    completed: matches.filter(m => m.status === 'completed').length,
    rings: usedRings.length,
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Calendar size={22} className="text-blue-600" />
              Calendrier Tournoi — Planification Matchs
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Planifiez les horaires, rings et appariements athlètes par pool de bracket
            </p>
          </div>
          <button
            onClick={() => {
              setForm({ ...EMPTY_FORM, competition_id: selectedCompetition });
              setEditingId(null);
              setShowForm(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            <Plus size={15} />
            Planifier un match
          </button>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Compétition
          </label>
          <select
            value={selectedCompetition}
            onChange={e => setSelectedCompetition(e.target.value)}
            className="w-full sm:w-96 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">— Sélectionner une compétition —</option>
            {competitions.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}{c.city ? ` — ${c.city}` : ''}{c.date_start ? ` (${c.date_start})` : ''}
              </option>
            ))}
          </select>
        </div>

        {selectedCompetition && (
          <>
            {/* ── Stats Row ── */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: 'Total matchs', value: stats.total, color: 'text-slate-700', bg: 'bg-white' },
                { label: 'Planifiés', value: stats.scheduled, color: 'text-blue-700', bg: 'bg-blue-50' },
                { label: 'En cours', value: stats.inProgress, color: 'text-emerald-700', bg: 'bg-emerald-50' },
                { label: 'Terminés', value: stats.completed, color: 'text-slate-500', bg: 'bg-slate-100' },
                { label: 'Rings actifs', value: stats.rings, color: 'text-violet-700', bg: 'bg-violet-50' },
              ].map(s => (
                <div key={s.label} className={`${s.bg} rounded-xl border border-slate-200 p-3 text-center`}>
                  <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>

            {/* ── Bracket Pools Panel ── */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <Shield size={15} className="text-slate-400" />
                  Pools de Brackets disponibles
                </h2>
                {poolsLoading && <Loader2 size={14} className="animate-spin text-slate-400" />}
              </div>
              {bracketPools.length === 0 ? (
                <p className="text-sm text-slate-400 italic">
                  Aucun pool de bracket trouvé pour cette compétition.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {bracketPools.map(pool => {
                    const disc = getDisciplineConfig(pool.discipline as Discipline);
                    return (
                      <button
                        key={pool.id}
                        onClick={() => handlePoolSelect(pool)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${disc.bg} ${disc.border} ${disc.color} hover:opacity-80`}
                      >
                        {disc.icon}
                        <span>{pool.pool_label}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{pool.athlete_count} athlètes</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── Schedule Form ── */}
            {showForm && (
              <div className="bg-white rounded-xl border border-blue-200 shadow-sm p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-slate-800">
                    {editingId ? 'Modifier le match' : 'Planifier un nouveau match'}
                  </h2>
                  <button
                    onClick={() => { setShowForm(false); setEditingId(null); }}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Pool Label */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Pool / Catégorie *</label>
                    <input
                      value={form.pool_label}
                      onChange={e => setForm(f => ({ ...f, pool_label: e.target.value }))}
                      placeholder="ex: -58kg H Senior"
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Discipline */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Discipline</label>
                    <select
                      value={form.discipline}
                      onChange={e => setForm(f => ({ ...f, discipline: e.target.value as Discipline }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {DISCIPLINES.map(d => (
                        <option key={d.value} value={d.value}>{d.label}</option>
                      ))}
                    </select>
                  </div>

                  {/* Ring */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Ring / Tatami</label>
                    <select
                      value={form.ring_number}
                      onChange={e => setForm(f => ({ ...f, ring_number: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {RING_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>

                  {/* Date */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Date du match *</label>
                    <input
                      type="date"
                      value={form.match_date}
                      onChange={e => setForm(f => ({ ...f, match_date: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Time */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Heure</label>
                    <input
                      type="time"
                      value={form.match_time}
                      onChange={e => setForm(f => ({ ...f, match_time: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Round */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Tour / Round</label>
                    <select
                      value={form.round_label}
                      onChange={e => setForm(f => ({ ...f, round_label: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {ROUND_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>

                  {/* Match Number */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">N° Match</label>
                    <input
                      type="number"
                      min={1}
                      value={form.match_number}
                      onChange={e => setForm(f => ({ ...f, match_number: parseInt(e.target.value) || 1 }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Status */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Statut</label>
                    <select
                      value={form.status}
                      onChange={e => setForm(f => ({ ...f, status: e.target.value as MatchStatus }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Athletes */}
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-blue-50 rounded-lg p-3 space-y-2">
                    <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Athlète A</p>
                    <input
                      value={form.athlete_a_name}
                      onChange={e => setForm(f => ({ ...f, athlete_a_name: e.target.value }))}
                      placeholder="Nom complet *"
                      className="w-full border border-blue-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                    <input
                      value={form.athlete_a_club}
                      onChange={e => setForm(f => ({ ...f, athlete_a_club: e.target.value }))}
                      placeholder="Club"
                      className="w-full border border-blue-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div className="bg-red-50 rounded-lg p-3 space-y-2">
                    <p className="text-xs font-semibold text-red-700 uppercase tracking-wide">Athlète B</p>
                    <input
                      value={form.athlete_b_name}
                      onChange={e => setForm(f => ({ ...f, athlete_b_name: e.target.value }))}
                      placeholder="Nom complet *"
                      className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 bg-white"
                    />
                    <input
                      value={form.athlete_b_club}
                      onChange={e => setForm(f => ({ ...f, athlete_b_club: e.target.value }))}
                      placeholder="Club"
                      className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 bg-white"
                    />
                  </div>
                </div>

                {/* Notes */}
                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                  <textarea
                    value={form.notes}
                    onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                    rows={2}
                    placeholder="Remarques, instructions spéciales..."
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  />
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="flex items-center gap-2 px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
                  >
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {editingId ? 'Mettre à jour' : 'Planifier'}
                  </button>
                  <button
                    onClick={() => { setShowForm(false); setEditingId(null); }}
                    className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            {/* ── Filters & View Toggle ── */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
                <div className="flex flex-wrap gap-2 items-center">
                  {/* Search */}
                  <div className="relative">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Rechercher athlète, pool..."
                      className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-48"
                    />
                  </div>

                  {/* Discipline filter */}
                  <select
                    value={filterDiscipline}
                    onChange={e => setFilterDiscipline(e.target.value as Discipline | 'all')}
                    className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Toutes disciplines</option>
                    {DISCIPLINES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>

                  {/* Ring filter */}
                  <select
                    value={filterRing}
                    onChange={e => setFilterRing(e.target.value)}
                    className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Tous les rings</option>
                    {usedRings.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>

                  {/* Status filter */}
                  <select
                    value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value as MatchStatus | 'all')}
                    className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Tous statuts</option>
                    {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>

                {/* View toggle */}
                <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1">
                  <button
                    onClick={() => setViewMode('calendar')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${viewMode === 'calendar' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <Calendar size={13} /> Par date
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${viewMode === 'list' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <LayoutGrid size={13} /> Par ring
                  </button>
                </div>
              </div>
            </div>

            {/* ── Match List ── */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={24} className="animate-spin text-blue-500" />
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <Calendar size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucun match planifié</p>
                <p className="text-sm text-slate-400 mt-1">
                  Cliquez sur &quot;Planifier un match&quot; pour commencer.
                </p>
              </div>
            ) : viewMode === 'calendar' ? (
              /* ── Calendar View (grouped by date) ── */
              <div className="space-y-5">
                {sortedDates.map(date => (
                  <div key={date} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center gap-2">
                      <Calendar size={15} className="text-blue-500" />
                      <span className="font-semibold text-slate-700 text-sm">
                        {new Date(date + 'T00:00:00').toLocaleDateString('fr-FR', {
                          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
                        })}
                      </span>
                      <span className="ml-auto text-xs text-slate-400">{byDate[date].length} match(s)</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {byDate[date]
                        .sort((a, b) => a.match_time.localeCompare(b.match_time))
                        .map(match => (
                          <MatchRow
                            key={match.id}
                            match={match}
                            onEdit={handleEdit}
                            onDelete={handleDelete}
                            onStatusChange={handleStatusChange}
                          />
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* ── Ring View (grouped by ring) ── */
              <div className="space-y-5">
                {sortedRings.map(ring => (
                  <div key={ring} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center gap-2">
                      <MapPin size={15} className="text-violet-500" />
                      <span className="font-semibold text-slate-700 text-sm">{ring}</span>
                      <span className="ml-auto text-xs text-slate-400">{byRing[ring].length} match(s)</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {byRing[ring]
                        .sort((a, b) => a.match_date.localeCompare(b.match_date) || a.match_time.localeCompare(b.match_time))
                        .map(match => (
                          <MatchRow
                            key={match.id}
                            match={match}
                            onEdit={handleEdit}
                            onDelete={handleDelete}
                            onStatusChange={handleStatusChange}
                          />
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Match Row Component ───────────────────────────────────────────────────────

interface MatchRowProps {
  match: ScheduledMatch;
  onEdit: (m: ScheduledMatch) => void;
  onDelete: (id: string) => void;
  onStatusChange: (id: string, status: MatchStatus) => void;
}

function MatchRow({ match, onEdit, onDelete, onStatusChange }: MatchRowProps) {
  const disc = getDisciplineConfig(match.discipline);
  const statusCfg = STATUS_CONFIG[match.status];

  return (
    <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-slate-50 transition-colors">
      {/* Time + Ring */}
      <div className="flex items-center gap-3 min-w-[120px]">
        <div className="text-center">
          <div className="text-sm font-bold text-slate-800">{match.match_time}</div>
          <div className="text-xs text-slate-400">{match.match_date}</div>
        </div>
        <div className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded font-medium">
          {match.ring_number}
        </div>
      </div>

      {/* Discipline + Pool + Round */}
      <div className="flex items-center gap-2 min-w-[180px]">
        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${disc.bg} ${disc.color} ${disc.border} border`}>
          {disc.icon} {disc.label}
        </span>
        <div>
          <div className="text-xs font-semibold text-slate-700">{match.pool_label}</div>
          <div className="text-xs text-slate-400">{match.round_label} · #{match.match_number}</div>
        </div>
      </div>

      {/* Athletes */}
      <div className="flex-1 flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-slate-800 truncate">{match.athlete_a_name}</div>
          <div className="text-xs text-slate-400 truncate">{match.athlete_a_club}</div>
        </div>
        <div className="flex-shrink-0">
          <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">VS</span>
        </div>
        <div className="flex-1 min-w-0 text-right">
          <div className="text-sm font-semibold text-slate-800 truncate">{match.athlete_b_name}</div>
          <div className="text-xs text-slate-400 truncate">{match.athlete_b_club}</div>
        </div>
      </div>

      {/* Status + Actions */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <select
          value={match.status}
          onChange={e => onStatusChange(match.id, e.target.value as MatchStatus)}
          className={`text-xs font-medium px-2 py-1 rounded-lg border focus:outline-none ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}
        >
          {Object.entries(STATUS_CONFIG).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <button
          onClick={() => onEdit(match)}
          className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"
          title="Modifier"
        >
          <Edit2 size={14} />
        </button>
        <button
          onClick={() => onDelete(match.id)}
          className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
          title="Supprimer"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
