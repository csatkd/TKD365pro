'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Archive, Search, Filter, X, Download, ChevronDown, ChevronRight, ChevronLeft,
  Trophy, Swords, Star, Layers, Calendar, MapPin, Users, FileText, AlertTriangle,
  CheckCircle2, Clock, BarChart2, Medal, RefreshCw, Eye, Table2
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  type: string;
  status: string;
  level: string;
  date_start: string;
  date_end: string | null;
  city: string | null;
  venue: string | null;
  organizer: string | null;
  participant_count: number | null;
  division: string | null;
}

interface CompetitionOutcome {
  id: string;
  competition_id: string;
  event_type: string;
  category: string;
  stage: string;
  winner_name: string;
  winner_club: string;
  score_red: number;
  score_blue: number;
  athlete_red_name: string;
  athlete_blue_name: string;
  is_final: boolean;
  created_at: string;
}

interface BracketExportOutcome extends CompetitionOutcome {
  match_number?: number | null;
  penalties_red?: number | null;
  penalties_blue?: number | null;
}

interface AttendanceExportRow {
  athlete_name: string | null;
  club_name: string | null;
  category: string | null;
  check_in_status: string | null;
  checked_in_at: string | null;
  checked_in_by: string | null;
}

interface ProtestExportRow {
  match_id: string | null;
  category: string | null;
  protesting_club: string | null;
  protest_type: string | null;
  description: string | null;
  status: string | null;
  resolution: string | null;
  resolved_by: string | null;
  created_at: string;
}

interface ArchiveStats {
  total: number;
  kyorugi: number;
  poomsae: number;
  casse: number;
  totalAthletes: number;
  totalProtests: number;
}

interface Filters {
  search: string;
  eventType: string;
  dateFrom: string;
  dateTo: string;
  division: string;
  winner: string;
  status: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 10;

const EVENT_TYPES = ['Tous', 'Kyorugi', 'Poomsae', 'Casse'];
const DIVISIONS = ['Toutes', 'U12', 'U14', 'U18', 'U21', 'Senior', 'Vétéran'];
const STATUSES = ['Tous', 'terminée', 'en cours', 'à venir'];

const typeConfig: Record<string, { icon: React.ElementType; color: string; bg: string }> = {
  Kyorugi: { icon: Swords, color: 'text-red-700', bg: 'bg-red-50' },
  Poomsae: { icon: Star, color: 'text-purple-700', bg: 'bg-purple-50' },
  Casse: { icon: Layers, color: 'text-amber-700', bg: 'bg-amber-50' },
};

const statusColors: Record<string, string> = {
  'terminée': 'bg-slate-100 text-slate-600',
  'en cours': 'bg-blue-100 text-blue-700',
  'à venir': 'bg-emerald-100 text-emerald-700',
};

const levelColors: Record<string, string> = {
  Local: 'bg-slate-100 text-slate-600',
  Régional: 'bg-blue-100 text-blue-700',
  National: 'bg-primary-100 text-primary-700',
  International: 'bg-purple-100 text-purple-700',
};

// ─── CSV Export Helpers ───────────────────────────────────────────────────────

function downloadCSV(filename: string, rows: unknown[][], headers: string[]) {
  const csvContent = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionArchivePage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [outcomes, setOutcomes] = useState<CompetitionOutcome[]>([]);
  const [outcomesLoading, setOutcomesLoading] = useState(false);
  const [stats, setStats] = useState<ArchiveStats>({ total: 0, kyorugi: 0, poomsae: 0, casse: 0, totalAthletes: 0, totalProtests: 0 });
  const [showFilters, setShowFilters] = useState(false);

  const [filters, setFilters] = useState<Filters>({
    search: '',
    eventType: 'Tous',
    dateFrom: '',
    dateTo: '',
    division: 'Toutes',
    winner: '',
    status: 'Tous',
  });

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Fetch competitions ────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async (currentPage: number, currentFilters: Filters) => {
    setLoading(true);
    try {
      let query = supabase
        .from('competitions')
        .select('id, name, type:comp_type, status, level, date_start, date_end, city, venue, organizer, participant_count:participants_count, division:level', { count: 'exact' });

      if (currentFilters.search) {
        query = query.ilike('name', `%${currentFilters.search}%`);
      }
      if (currentFilters.eventType !== 'Tous') {
        query = query.eq('type', currentFilters.eventType);
      }
      if (currentFilters.status !== 'Tous') {
        query = query.eq('status', currentFilters.status);
      }
      if (currentFilters.dateFrom) {
        query = query.gte('date_start', currentFilters.dateFrom);
      }
      if (currentFilters.dateTo) {
        query = query.lte('date_start', currentFilters.dateTo);
      }
      if (currentFilters.division && currentFilters.division !== 'Toutes') {
        query = query.ilike('division', `%${currentFilters.division}%`);
      }

      const from = currentPage * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.order('date_start', { ascending: false }).range(from, to);

      const { data, count, error } = await query;
      if (error) throw error;
      setCompetitions(data ?? []);
      setTotalCount(count ?? 0);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de chargement';
      addToast({ type: 'error', message: msg });
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  // ── Fetch stats ───────────────────────────────────────────────────────────

  const fetchStats = useCallback(async () => {
    const [total, kyorugi, poomsae, casse, protests] = await Promise.all([
      supabase.from('competitions').select('id', { count: 'exact', head: true }),
      supabase.from('competitions').select('id', { count: 'exact', head: true }).eq('comp_type', 'Kyorugi'),
      supabase.from('competitions').select('id', { count: 'exact', head: true }).eq('comp_type', 'Poomsae'),
      supabase.from('competitions').select('id', { count: 'exact', head: true }).eq('comp_type', 'Casse'),
      supabase.from('match_protests').select('id', { count: 'exact', head: true }),
    ]);
    const athletes = await supabase.from('athletes').select('id', { count: 'exact', head: true });
    setStats({
      total: total.count ?? 0,
      kyorugi: kyorugi.count ?? 0,
      poomsae: poomsae.count ?? 0,
      casse: casse.count ?? 0,
      totalAthletes: athletes.count ?? 0,
      totalProtests: protests.count ?? 0,
    });
  }, [supabase]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setPage(0);
      fetchCompetitions(0, filters);
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [filters, fetchCompetitions]);

  useEffect(() => {
    fetchCompetitions(page, filters);
  }, [page, fetchCompetitions]);

  // ── Load outcomes for selected competition ────────────────────────────────

  const loadOutcomes = async (comp: Competition) => {
    setSelectedComp(comp);
    setOutcomesLoading(true);
    const { data } = await supabase
      .from('competition_outcomes')
      .select('*')
      .eq('competition_id', comp.id)
      .order('created_at', { ascending: false })
      .limit(50);
    setOutcomes(data ?? []);
    setOutcomesLoading(false);
  };

  // ── Export functions ──────────────────────────────────────────────────────

  const exportBracketResults = async (comp: Competition) => {
    setExporting('bracket-' + comp.id);
    try {
      const { data } = await supabase
        .from('competition_outcomes')
        .select('*')
        .eq('competition_id', comp.id)
        .order('stage', { ascending: true });

      const rows = ((data ?? []) as BracketExportOutcome[]).map((r) => [
        r.event_type ?? '',
        r.category ?? '',
        r.stage ?? '',
        r.match_number ?? '',
        r.athlete_red_name ?? '',
        r.athlete_blue_name ?? '',
        r.score_red ?? 0,
        r.score_blue ?? 0,
        r.winner_name ?? '',
        r.winner_club ?? '',
        r.is_final ? 'Oui' : 'Non',
        formatDate(r.created_at),
      ]);

      downloadCSV(
        `bracket_${comp.name.replace(/\s+/g, '_')}_${comp.date_start}.csv`,
        rows,
        ['Type', 'Catégorie', 'Phase', 'N° Match', 'Athlète Rouge', 'Athlète Bleu', 'Score Rouge', 'Score Bleu', 'Vainqueur', 'Club Vainqueur', 'Finale', 'Date']
      );
      addToast({ type: 'success', message: 'Résultats du tableau exportés' });
    } catch {
      addToast({ type: 'error', message: 'Impossible d\'exporter les résultats' });
    } finally {
      setExporting(null);
    }
  };

  const exportFinalScores = async (comp: Competition) => {
    setExporting('scores-' + comp.id);
    try {
      const { data } = await supabase
        .from('competition_outcomes')
        .select('*')
        .eq('competition_id', comp.id)
        .eq('is_final', true);

      const rows = ((data ?? []) as BracketExportOutcome[]).map((r) => [
        r.event_type ?? '',
        r.category ?? '',
        r.winner_name ?? '',
        r.winner_club ?? '',
        r.score_red ?? 0,
        r.score_blue ?? 0,
        r.penalties_red ?? 0,
        r.penalties_blue ?? 0,
        formatDate(r.created_at),
      ]);

      downloadCSV(
        `scores_finaux_${comp.name.replace(/\s+/g, '_')}_${comp.date_start}.csv`,
        rows,
        ['Type', 'Catégorie', 'Champion', 'Club', 'Score Rouge', 'Score Bleu', 'Pénalités Rouge', 'Pénalités Bleu', 'Date']
      );
      addToast({ type: 'success', message: 'Scores finaux exportés' });
    } catch {
      addToast({ type: 'error', message: 'Impossible d\'exporter les scores' });
    } finally {
      setExporting(null);
    }
  };

  const exportAttendance = async (comp: Competition) => {
    setExporting('attendance-' + comp.id);
    try {
      const { data } = await supabase
        .from('event_checkins')
        .select('*')
        .eq('event_id', comp.id)
        .order('checkin_at', { ascending: true });

      const rows = ((data ?? []) as AttendanceExportRow[]).map((r) => [
        r.athlete_name ?? '',
        r.club_name ?? '',
        r.category ?? '',
        r.check_in_status ?? '',
        r.checked_in_at ? formatDate(r.checked_in_at) : '—',
        r.checked_in_by ?? '',
      ]);

      downloadCSV(
        `presence_${comp.name.replace(/\s+/g, '_')}_${comp.date_start}.csv`,
        rows,
        ['Athlète', 'Club', 'Catégorie', 'Statut', 'Heure d\'arrivée', 'Enregistré par']
      );
      addToast({ type: 'success', message: 'Présences exportées' });
    } catch {
      addToast({ type: 'error', message: 'Impossible d\'exporter les présences' });
    } finally {
      setExporting(null);
    }
  };

  const exportDisputes = async (comp: Competition) => {
    setExporting('disputes-' + comp.id);
    try {
      const { data } = await supabase
        .from('match_protests')
        .select('*')
        .eq('competition_id', comp.id)
        .order('created_at', { ascending: false });

      const rows = ((data ?? []) as ProtestExportRow[]).map((r) => [
        r.match_id ?? '',
        r.category ?? '',
        r.protesting_club ?? '',
        r.protest_type ?? '',
        r.description ?? '',
        r.status ?? '',
        r.resolution ?? '',
        r.resolved_by ?? '',
        formatDate(r.created_at),
      ]);

      downloadCSV(
        `reclamations_${comp.name.replace(/\s+/g, '_')}_${comp.date_start}.csv`,
        rows,
        ['ID Match', 'Catégorie', 'Club', 'Type', 'Description', 'Statut', 'Résolution', 'Résolu par', 'Date']
      );
      addToast({ type: 'success', message: 'Réclamations exportées' });
    } catch {
      addToast({ type: 'error', message: 'Impossible d\'exporter les réclamations' });
    } finally {
      setExporting(null);
    }
  };

  const exportAllAudit = async (comp: Competition) => {
    setExporting('all-' + comp.id);
    try {
      await Promise.all([
        exportBracketResults(comp),
        exportFinalScores(comp),
        exportAttendance(comp),
        exportDisputes(comp),
      ]);
      addToast({ type: 'success', message: 'Tous les fichiers d\'audit ont été téléchargés' });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de l\'export complet' });
    } finally {
      setExporting(null);
    }
  };

  // ── Pagination ────────────────────────────────────────────────────────────

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const hasActiveFilters = filters.search || filters.eventType !== 'Tous' || filters.dateFrom || filters.dateTo || filters.division !== 'Toutes' || filters.winner || filters.status !== 'Tous';

  const resetFilters = () => {
    setFilters({ search: '', eventType: 'Tous', dateFrom: '', dateTo: '', division: 'Toutes', winner: '', status: 'Tous' });
    setPage(0);
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Archive size={20} className="text-primary-300" />
                <span className="text-primary-300 text-sm font-600">Archives</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-800 text-white">Archives des Compétitions</h1>
              <p className="text-navy-300 text-sm mt-1">Historique complet avec filtres avancés et exports d'audit</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => fetchCompetitions(page, filters)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all min-h-[40px]"
              >
                <RefreshCw size={14} />
                Actualiser
              </button>
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6">
            {[
              { label: 'Total', value: stats.total, icon: Archive, color: 'text-white' },
              { label: 'Kyorugi', value: stats.kyorugi, icon: Swords, color: 'text-red-300' },
              { label: 'Poomsae', value: stats.poomsae, icon: Star, color: 'text-purple-300' },
              { label: 'Casse', value: stats.casse, icon: Layers, color: 'text-amber-300' },
              { label: 'Athlètes', value: stats.totalAthletes, icon: Users, color: 'text-blue-300' },
              { label: 'Réclamations', value: stats.totalProtests, icon: AlertTriangle, color: 'text-orange-300' },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label} className="bg-white/10 rounded-xl p-3 border border-white/10">
                <div className="flex items-center gap-2 mb-1">
                  <Icon size={14} className={color} />
                  <span className="text-xs text-navy-400">{label}</span>
                </div>
                <div className="text-xl font-800 text-white">{value.toLocaleString('fr-FR')}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        {/* ── Search & Filters ── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher une compétition..."
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50"
              />
            </div>

            {/* Type filter */}
            <div className="relative">
              <select
                value={filters.eventType}
                onChange={(e) => setFilters((f) => ({ ...f, eventType: e.target.value }))}
                className="appearance-none pl-3 pr-8 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50 cursor-pointer"
              >
                {EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            {/* Status filter */}
            <div className="relative">
              <select
                value={filters.status}
                onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                className="appearance-none pl-3 pr-8 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50 cursor-pointer"
              >
                {STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            {/* Toggle advanced filters */}
            <button
              onClick={() => setShowFilters((v) => !v)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all min-h-[44px] ${showFilters ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <Filter size={14} />
              Filtres avancés
              {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-primary-500" />}
            </button>

            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-red-200 text-red-600 text-sm font-600 hover:bg-red-50 transition-all min-h-[44px]"
              >
                <X size={14} />
                Réinitialiser
              </button>
            )}
          </div>

          {/* Advanced filters panel */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Date de début (depuis)</label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Date de fin (jusqu'à)</label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Division / Catégorie d'âge</label>
                <div className="relative">
                  <select
                    value={filters.division}
                    onChange={(e) => setFilters((f) => ({ ...f, division: e.target.value }))}
                    className="w-full appearance-none pl-3 pr-8 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50 cursor-pointer"
                  >
                    {DIVISIONS.map((d) => <option key={d}>{d}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Rechercher par vainqueur</label>
                <input
                  type="text"
                  placeholder="Nom du vainqueur..."
                  value={filters.winner}
                  onChange={(e) => setFilters((f) => ({ ...f, winner: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50"
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Results count ── */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">
            {loading ? 'Chargement...' : `${totalCount.toLocaleString('fr-FR')} compétition${totalCount !== 1 ? 's' : ''} trouvée${totalCount !== 1 ? 's' : ''}`}
          </p>
          {totalPages > 1 && (
            <p className="text-sm text-slate-500">Page {page + 1} / {totalPages}</p>
          )}
        </div>

        {/* ── Competition List ── */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-slate-200 animate-pulse" />
            ))}
          </div>
        ) : competitions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-slate-200">
            <Archive size={48} className="text-slate-300 mb-4" />
            <h3 className="text-lg font-700 text-slate-600 mb-2">Aucune compétition trouvée</h3>
            <p className="text-sm text-slate-400">Modifiez vos filtres ou ajoutez des compétitions</p>
            {hasActiveFilters && (
              <button onClick={resetFilters} className="mt-4 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all">
                Réinitialiser les filtres
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {competitions.map((comp) => {
              const cfg = typeConfig[comp.type] ?? { icon: Trophy, color: 'text-slate-600', bg: 'bg-slate-50' };
              const Icon = cfg.icon;
              const isExpanded = selectedComp?.id === comp.id;

              return (
                <div key={comp.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-md transition-all">
                  {/* Competition row */}
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      {/* Icon + Info */}
                      <div className="flex items-start gap-4 flex-1 min-w-0">
                        <div className={`w-12 h-12 rounded-xl ${cfg.bg} flex items-center justify-center shrink-0`}>
                          <Icon size={20} className={cfg.color} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h3 className="font-700 text-navy-800 text-sm sm:text-base truncate">{comp.name}</h3>
                            <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${statusColors[comp.status] ?? 'bg-slate-100 text-slate-600'}`}>
                              {comp.status}
                            </span>
                            {comp.level && (
                              <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${levelColors[comp.level] ?? 'bg-slate-100 text-slate-600'}`}>
                                {comp.level}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                            <span className="flex items-center gap-1">
                              <Calendar size={11} />
                              {formatDate(comp.date_start)}{comp.date_end ? ` — ${formatDate(comp.date_end)}` : ''}
                            </span>
                            {comp.city && (
                              <span className="flex items-center gap-1">
                                <MapPin size={11} />
                                {comp.city}{comp.venue ? ` — ${comp.venue}` : ''}
                              </span>
                            )}
                            {comp.participant_count != null && (
                              <span className="flex items-center gap-1">
                                <Users size={11} />
                                {comp.participant_count} participants
                              </span>
                            )}
                            {comp.division && (
                              <span className="flex items-center gap-1">
                                <Medal size={11} />
                                {comp.division}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {/* View outcomes */}
                        <button
                          onClick={() => isExpanded ? setSelectedComp(null) : loadOutcomes(comp)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-600 hover:bg-slate-50 transition-all min-h-[36px]"
                        >
                          <Eye size={13} />
                          Résultats
                          {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {/* Export dropdown */}
                        <div className="relative group">
                          <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-all min-h-[36px]">
                            <Download size={13} />
                            Exporter
                            <ChevronDown size={12} />
                          </button>
                          <div className="absolute right-0 top-full mt-1 w-52 bg-white rounded-xl border border-slate-200 shadow-lg z-20 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all">
                            <div className="p-1">
                              <button
                                onClick={() => exportBracketResults(comp)}
                                disabled={exporting === 'bracket-' + comp.id}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-600 text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
                              >
                                <Table2 size={13} className="text-blue-600" />
                                Résultats du tableau
                              </button>
                              <button
                                onClick={() => exportFinalScores(comp)}
                                disabled={exporting === 'scores-' + comp.id}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-600 text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
                              >
                                <Trophy size={13} className="text-amber-600" />
                                Scores finaux
                              </button>
                              <button
                                onClick={() => exportAttendance(comp)}
                                disabled={exporting === 'attendance-' + comp.id}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-600 text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
                              >
                                <Users size={13} className="text-emerald-600" />
                                Présences
                              </button>
                              <button
                                onClick={() => exportDisputes(comp)}
                                disabled={exporting === 'disputes-' + comp.id}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-600 text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
                              >
                                <AlertTriangle size={13} className="text-red-600" />
                                Réclamations
                              </button>
                              <div className="border-t border-slate-100 mt-1 pt-1">
                                <button
                                  onClick={() => exportAllAudit(comp)}
                                  disabled={!!exporting}
                                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-700 text-primary-700 hover:bg-primary-50 transition-all disabled:opacity-50"
                                >
                                  <Download size={13} />
                                  Export complet (audit)
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Expanded outcomes panel */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50 p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-sm font-700 text-navy-800 flex items-center gap-2">
                          <BarChart2 size={14} className="text-primary-600" />
                          Résultats — {comp.name}
                        </h4>
                        <button onClick={() => setSelectedComp(null)} className="text-slate-400 hover:text-slate-600">
                          <X size={16} />
                        </button>
                      </div>

                      {outcomesLoading ? (
                        <div className="flex items-center justify-center py-8">
                          <RefreshCw size={20} className="animate-spin text-primary-500" />
                        </div>
                      ) : outcomes.length === 0 ? (
                        <div className="text-center py-8 text-sm text-slate-400">
                          <FileText size={32} className="mx-auto mb-2 text-slate-300" />
                          Aucun résultat enregistré pour cette compétition
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-slate-200">
                                <th className="text-left py-2 px-2 font-700 text-slate-600">Type</th>
                                <th className="text-left py-2 px-2 font-700 text-slate-600">Catégorie</th>
                                <th className="text-left py-2 px-2 font-700 text-slate-600">Phase</th>
                                <th className="text-left py-2 px-2 font-700 text-slate-600">Rouge</th>
                                <th className="text-left py-2 px-2 font-700 text-slate-600">Bleu</th>
                                <th className="text-center py-2 px-2 font-700 text-slate-600">Score</th>
                                <th className="text-left py-2 px-2 font-700 text-slate-600">Vainqueur</th>
                                <th className="text-center py-2 px-2 font-700 text-slate-600">Finale</th>
                              </tr>
                            </thead>
                            <tbody>
                              {outcomes.map((o) => (
                                <tr key={o.id} className="border-b border-slate-100 hover:bg-white transition-colors">
                                  <td className="py-2 px-2 text-slate-600">{o.event_type}</td>
                                  <td className="py-2 px-2 font-600 text-navy-700">{o.category}</td>
                                  <td className="py-2 px-2 text-slate-500">{o.stage}</td>
                                  <td className="py-2 px-2 text-red-700">{o.athlete_red_name}</td>
                                  <td className="py-2 px-2 text-blue-700">{o.athlete_blue_name}</td>
                                  <td className="py-2 px-2 text-center font-700 text-navy-800">{o.score_red} — {o.score_blue}</td>
                                  <td className="py-2 px-2">
                                    <span className="flex items-center gap-1 text-emerald-700 font-600">
                                      <Trophy size={11} />
                                      {o.winner_name}
                                    </span>
                                  </td>
                                  <td className="py-2 px-2 text-center">
                                    {o.is_final ? (
                                      <CheckCircle2 size={14} className="text-emerald-500 mx-auto" />
                                    ) : (
                                      <Clock size={14} className="text-slate-300 mx-auto" />
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── Pagination ── */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="flex items-center gap-1 px-4 py-2 rounded-xl border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all min-h-[40px]"
            >
              <ChevronLeft size={14} />
              Précédent
            </button>

            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum: number;
                if (totalPages <= 5) {
                  pageNum = i;
                } else if (page < 3) {
                  pageNum = i;
                } else if (page > totalPages - 4) {
                  pageNum = totalPages - 5 + i;
                } else {
                  pageNum = page - 2 + i;
                }
                return (
                  <button
                    key={pageNum}
                    onClick={() => setPage(pageNum)}
                    className={`w-9 h-9 rounded-xl text-sm font-600 transition-all ${pageNum === page ? 'bg-primary-600 text-white' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                  >
                    {pageNum + 1}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="flex items-center gap-1 px-4 py-2 rounded-xl border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all min-h-[40px]"
            >
              Suivant
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
