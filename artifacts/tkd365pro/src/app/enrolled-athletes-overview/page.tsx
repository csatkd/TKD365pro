'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Search, X, Filter, Users, Trophy, Download, Mail, RefreshCw, CheckCircle2, Clock, XCircle, ChevronDown, Swords, Layers, Zap, Building2, User, CheckSquare, Square, ArrowUpDown, Edit2 } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted' | '';
type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse' | '';

interface EnrolledAthlete {
  id: string;
  athlete_id: string;
  athlete_name: string;
  athlete_email: string;
  club_name: string;
  competition_id: string;
  competition_name: string;
  competition_type: string;
  category: string;
  weight_category: string | null;
  registration_status: string;
  payment_status: string;
  enrolled_at: string;
  license_no: string | null;
}

interface Competition {
  id: string;
  name: string;
  competition_type: string;
}

interface Filters {
  search: string;
  competition: string;
  discipline: Discipline;
  category: string;
  status: RegistrationStatus;
  paymentStatus: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  approved:   { label: 'Approuvé',    color: 'text-emerald-700', bg: 'bg-emerald-50 border border-emerald-200', icon: CheckCircle2 },
  pending:    { label: 'En attente',  color: 'text-amber-700',   bg: 'bg-amber-50 border border-amber-200',     icon: Clock },
  rejected:   { label: 'Refusé',      color: 'text-red-700',     bg: 'bg-red-50 border border-red-200',         icon: XCircle },
  waitlisted: { label: 'Liste att.',  color: 'text-blue-700',    bg: 'bg-blue-50 border border-blue-200',       icon: Users },
};

const PAYMENT_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  approved: { label: 'Payé',        color: 'text-emerald-700', bg: 'bg-emerald-50 border border-emerald-200' },
  pending:  { label: 'En attente',  color: 'text-amber-700',   bg: 'bg-amber-50 border border-amber-200' },
  rejected: { label: 'Refusé',      color: 'text-red-700',     bg: 'bg-red-50 border border-red-200' },
};

const DISCIPLINE_CONFIG: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  Kyorugi: { icon: <Swords className="w-3 h-3" />, color: 'text-red-700',   bg: 'bg-red-50 border border-red-200' },
  Poomsae: { icon: <Layers className="w-3 h-3" />, color: 'text-blue-700',  bg: 'bg-blue-50 border border-blue-200' },
  Casse:   { icon: <Zap className="w-3 h-3" />,   color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200' },
};

const DEFAULT_FILTERS: Filters = {
  search: '', competition: '', discipline: '', category: '', status: '', paymentStatus: '',
};

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, icon: Icon, color }: { label: string; value: number; icon: React.ElementType; color: string }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-2xl font-bold text-slate-900">{value}</p>
        <p className="text-xs text-slate-500 mt-0.5">{label}</p>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function EnrolledAthletesOverviewPage() {
  const supabase = createClient();
  const { showToast } = useToast();

  const [athletes, setAthletes] = useState<EnrolledAthlete[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [bulkStatusValue, setBulkStatusValue] = useState('');
  const [sortField, setSortField] = useState<'athlete_name' | 'competition_name' | 'enrolled_at'>('enrolled_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch competitions for filter dropdown
      const { data: compsData } = await supabase
        .from('competitions')
        .select('id, name, competition_type')
        .order('name');
      setCompetitions(compsData || []);

      // Build main query joining event_athlete_assignments with athletes, competitions, clubs
      let query = supabase
        .from('event_athlete_assignments')
        .select(`
          id,
          athlete_id,
          event_id,
          registration_status,
          payment_status,
          category,
          weight_category,
          created_at,
          athletes (
            id,
            full_name,
            email,
            license_no,
            clubs ( name )
          ),
          tkd_events (
            id,
            title,
            event_type,
            competition_id,
            competitions ( id, name, competition_type )
          )
        `)
        .order(sortField === 'enrolled_at' ? 'created_at' : sortField === 'athlete_name' ? 'athlete_id' : 'event_id', { ascending: sortDir === 'asc' })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      // Apply filters
      if (filters.status) query = query.eq('registration_status', filters.status);
      if (filters.paymentStatus) query = query.eq('payment_status', filters.paymentStatus);
      if (filters.category) query = query.ilike('category', `%${filters.category}%`);

      const { data: rawData, error } = await query;

      if (error) throw error;

      // Also try athlete_competition_entries as fallback/supplement
      let entriesQuery = supabase
        .from('athlete_competition_entries')
        .select(`
          id,
          athlete_id,
          competition_id,
          entry_discipline,
          weight_category,
          belt_category,
          registration_status,
          payment_status,
          created_at,
          athletes ( id, full_name, email, license_no, clubs ( name ) ),
          competitions ( id, name, competition_type )
        `)
        .order('created_at', { ascending: sortDir === 'asc' })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      if (filters.status) entriesQuery = entriesQuery.eq('registration_status', filters.status);
      if (filters.paymentStatus) entriesQuery = entriesQuery.eq('payment_status', filters.paymentStatus);

      const { data: entriesData } = await entriesQuery;

      // Normalize data from event_athlete_assignments
      const normalized1: EnrolledAthlete[] = (rawData || []).map((row: any) => ({
        id: `eaa-${row.id}`,
        athlete_id: row.athlete_id,
        athlete_name: row.athletes?.full_name || '—',
        athlete_email: row.athletes?.email || '',
        club_name: row.athletes?.clubs?.name || '—',
        competition_id: row.tkd_events?.competition_id || row.event_id,
        competition_name: row.tkd_events?.competitions?.name || row.tkd_events?.title || '—',
        competition_type: row.tkd_events?.competitions?.competition_type || row.tkd_events?.event_type || '—',
        category: row.category || '—',
        weight_category: row.weight_category,
        registration_status: row.registration_status || 'pending',
        payment_status: row.payment_status || 'pending',
        enrolled_at: row.created_at,
        license_no: row.athletes?.license_no || null,
      }));

      // Normalize data from athlete_competition_entries
      const normalized2: EnrolledAthlete[] = (entriesData || []).map((row: any) => ({
        id: `ace-${row.id}`,
        athlete_id: row.athlete_id,
        athlete_name: row.athletes?.full_name || '—',
        athlete_email: row.athletes?.email || '',
        club_name: row.athletes?.clubs?.name || '—',
        competition_id: row.competition_id,
        competition_name: row.competitions?.name || '—',
        competition_type: row.competitions?.competition_type || '—',
        category: row.belt_category || row.entry_discipline || '—',
        weight_category: row.weight_category,
        registration_status: row.registration_status || 'pending',
        payment_status: row.payment_status || 'pending',
        enrolled_at: row.created_at,
        license_no: row.athletes?.license_no || null,
      }));

      // Merge and deduplicate by athlete_id + competition_id
      const seen = new Set<string>();
      const merged: EnrolledAthlete[] = [];
      for (const item of [...normalized1, ...normalized2]) {
        const key = `${item.athlete_id}-${item.competition_id}-${item.category}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }

      // Client-side search filter
      let filtered = merged;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        filtered = merged.filter(a =>
          a.athlete_name.toLowerCase().includes(q) ||
          a.club_name.toLowerCase().includes(q) ||
          a.competition_name.toLowerCase().includes(q) ||
          (a.license_no || '').toLowerCase().includes(q)
        );
      }
      if (filters.competition) {
        filtered = filtered.filter(a => a.competition_id === filters.competition);
      }
      if (filters.discipline) {
        filtered = filtered.filter(a =>
          a.competition_type?.toLowerCase() === filters.discipline.toLowerCase() ||
          a.category?.toLowerCase().includes(filters.discipline.toLowerCase())
        );
      }

      setAthletes(filtered);

      // Extract unique categories
      const cats = Array.from(new Set(merged.map(a => a.category).filter(c => c && c !== '—')));
      setCategories(cats.sort());

    } catch (err: any) {
      showToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, sortField, sortDir, page]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Selection ──────────────────────────────────────────────────────────────

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === athletes.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(athletes.map(a => a.id)));
    }
  };

  // ── Bulk Actions ───────────────────────────────────────────────────────────

  const handleBulkStatusUpdate = async () => {
    if (!bulkStatusValue || selectedIds.size === 0) return;
    const selected = athletes.filter(a => selectedIds.has(a.id));
    let updated = 0;
    for (const athlete of selected) {
      const table = athlete.id.startsWith('eaa-') ? 'event_athlete_assignments' : 'athlete_competition_entries';
      const realId = athlete.id.replace(/^(eaa|ace)-/, '');
      const { error } = await supabase
        .from(table)
        .update({ registration_status: bulkStatusValue })
        .eq('id', realId);
      if (!error) updated++;
    }
    showToast(`${updated} inscription(s) mise(s) à jour`, 'success');
    setSelectedIds(new Set());
    setBulkMenuOpen(false);
    setBulkStatusValue('');
    fetchData();
  };

  const handleBulkExport = () => {
    const selected = athletes.filter(a => selectedIds.has(a.id));
    const rows = [
      ['Athlète', 'Email', 'Club', 'Compétition', 'Discipline', 'Catégorie', 'Statut', 'Paiement', 'Date inscription'],
      ...selected.map(a => [
        a.athlete_name, a.athlete_email, a.club_name, a.competition_name,
        a.competition_type, a.category, a.registration_status, a.payment_status,
        new Date(a.enrolled_at).toLocaleDateString('fr-FR'),
      ]),
    ];
    const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `athletes_inscrits_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`${selected.length} athlète(s) exporté(s)`, 'success');
  };

  const handleBulkEmail = () => {
    const selected = athletes.filter(a => selectedIds.has(a.id));
    const emails = selected.map(a => a.athlete_email).filter(Boolean).join(',');
    if (emails) {
      window.open(`mailto:${emails}?subject=Information Compétition TKD365`);
    } else {
      showToast('Aucun email disponible pour la sélection', 'error');
    }
  };

  // ── Sort ───────────────────────────────────────────────────────────────────

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  };

  // ── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: athletes.length,
    approved: athletes.filter(a => a.registration_status === 'approved').length,
    pending: athletes.filter(a => a.registration_status === 'pending').length,
    rejected: athletes.filter(a => a.registration_status === 'rejected').length,
  };

  const setFilter = (key: keyof Filters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPage(0);
    setSelectedIds(new Set());
  };

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setPage(0);
    setSelectedIds(new Set());
  };

  const hasActiveFilters = Object.values(filters).some(v => v !== '');

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-6 h-6 text-indigo-600" />
              Athlètes Inscrits — Vue Globale
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Tous les athlètes inscrits à travers les compétitions · Filtres, sélection groupée & actions
            </p>
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Actualiser
          </button>
        </div>

        {/* ── Stats ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Total inscrits" value={stats.total} icon={Users} color="bg-indigo-50 text-indigo-600" />
          <StatCard label="Approuvés" value={stats.approved} icon={CheckCircle2} color="bg-emerald-50 text-emerald-600" />
          <StatCard label="En attente" value={stats.pending} icon={Clock} color="bg-amber-50 text-amber-600" />
          <StatCard label="Refusés" value={stats.rejected} icon={XCircle} color="bg-red-50 text-red-600" />
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex flex-wrap gap-3">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, compétition..."
                value={filters.search}
                onChange={e => setFilter('search', e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50"
              />
              {filters.search && (
                <button onClick={() => setFilter('search', '')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Competition */}
            <div className="relative">
              <Trophy className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select
                value={filters.competition}
                onChange={e => setFilter('competition', e.target.value)}
                className="pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 appearance-none min-w-[180px]"
              >
                <option value="">Toutes compétitions</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Discipline */}
            <div className="relative">
              <Swords className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select
                value={filters.discipline}
                onChange={e => setFilter('discipline', e.target.value as Discipline)}
                className="pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 appearance-none min-w-[140px]"
              >
                <option value="">Toutes disciplines</option>
                <option value="Kyorugi">Kyorugi</option>
                <option value="Poomsae">Poomsae</option>
                <option value="Casse">Cassé</option>
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Category */}
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select
                value={filters.category}
                onChange={e => setFilter('category', e.target.value)}
                className="pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 appearance-none min-w-[150px]"
              >
                <option value="">Toutes catégories</option>
                {categories.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Status */}
            <div className="relative">
              <CheckCircle2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select
                value={filters.status}
                onChange={e => setFilter('status', e.target.value as RegistrationStatus)}
                className="pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 appearance-none min-w-[150px]"
              >
                <option value="">Tous statuts</option>
                <option value="approved">Approuvé</option>
                <option value="pending">En attente</option>
                <option value="rejected">Refusé</option>
                <option value="waitlisted">Liste d'attente</option>
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Payment */}
            <div className="relative">
              <select
                value={filters.paymentStatus}
                onChange={e => setFilter('paymentStatus', e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 appearance-none min-w-[140px]"
              >
                <option value="">Tout paiement</option>
                <option value="approved">Payé</option>
                <option value="pending">Paiement att.</option>
                <option value="rejected">Paiement refusé</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-500 hover:text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                Réinitialiser
              </button>
            )}
          </div>
        </div>

        {/* ── Bulk Action Bar ── */}
        {selectedIds.size > 0 && (
          <div className="bg-indigo-600 text-white rounded-2xl px-5 py-3 flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold">{selectedIds.size} sélectionné(s)</span>
            <div className="flex-1" />

            {/* Email */}
            <button
              onClick={handleBulkEmail}
              className="flex items-center gap-2 px-4 py-1.5 bg-white/20 hover:bg-white/30 rounded-xl text-sm font-medium transition-colors"
            >
              <Mail className="w-4 h-4" />
              Envoyer email
            </button>

            {/* Export */}
            <button
              onClick={handleBulkExport}
              className="flex items-center gap-2 px-4 py-1.5 bg-white/20 hover:bg-white/30 rounded-xl text-sm font-medium transition-colors"
            >
              <Download className="w-4 h-4" />
              Exporter CSV
            </button>

            {/* Status Update */}
            <div className="flex items-center gap-2">
              <select
                value={bulkStatusValue}
                onChange={e => setBulkStatusValue(e.target.value)}
                className="px-3 py-1.5 text-sm bg-white/20 border border-white/30 rounded-xl text-white placeholder-white/70 focus:outline-none focus:ring-2 focus:ring-white/50 appearance-none"
              >
                <option value="" className="text-slate-900">Changer statut…</option>
                <option value="approved" className="text-slate-900">Approuver</option>
                <option value="pending" className="text-slate-900">Mettre en attente</option>
                <option value="rejected" className="text-slate-900">Refuser</option>
                <option value="waitlisted" className="text-slate-900">Liste d'attente</option>
              </select>
              {bulkStatusValue && (
                <button
                  onClick={handleBulkStatusUpdate}
                  className="flex items-center gap-1.5 px-4 py-1.5 bg-white text-indigo-700 rounded-xl text-sm font-semibold hover:bg-indigo-50 transition-colors"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Appliquer
                </button>
              )}
            </div>

            <button
              onClick={() => setSelectedIds(new Set())}
              className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ── Table ── */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : athletes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
              <Users className="w-12 h-12 mb-3 opacity-30" />
              <p className="text-sm font-medium">Aucun athlète inscrit trouvé</p>
              {hasActiveFilters && (
                <button onClick={resetFilters} className="mt-2 text-xs text-indigo-600 hover:underline">
                  Réinitialiser les filtres
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <th className="px-4 py-3 text-left w-10">
                      <button onClick={toggleSelectAll} className="text-slate-400 hover:text-indigo-600 transition-colors">
                        {selectedIds.size === athletes.length && athletes.length > 0
                          ? <CheckSquare className="w-4 h-4 text-indigo-600" />
                          : <Square className="w-4 h-4" />
                        }
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left">
                      <button
                        onClick={() => handleSort('athlete_name')}
                        className="flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900 transition-colors"
                      >
                        Athlète
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Club</th>
                    <th className="px-4 py-3 text-left">
                      <button
                        onClick={() => handleSort('competition_name')}
                        className="flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900 transition-colors"
                      >
                        Compétition
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Discipline</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Catégorie</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Statut</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Paiement</th>
                    <th className="px-4 py-3 text-left">
                      <button
                        onClick={() => handleSort('enrolled_at')}
                        className="flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900 transition-colors"
                      >
                        Inscrit le
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {athletes.map(athlete => {
                    const statusCfg = STATUS_CONFIG[athlete.registration_status] || STATUS_CONFIG['pending'];
                    const paymentCfg = PAYMENT_CONFIG[athlete.payment_status] || PAYMENT_CONFIG['pending'];
                    const discKey = Object.keys(DISCIPLINE_CONFIG).find(k =>
                      athlete.competition_type?.toLowerCase().includes(k.toLowerCase()) ||
                      athlete.category?.toLowerCase().includes(k.toLowerCase())
                    );
                    const discCfg = discKey ? DISCIPLINE_CONFIG[discKey] : null;
                    const isSelected = selectedIds.has(athlete.id);

                    return (
                      <tr
                        key={athlete.id}
                        className={`hover:bg-slate-50 transition-colors ${isSelected ? 'bg-indigo-50/50' : ''}`}
                      >
                        <td className="px-4 py-3">
                          <button onClick={() => toggleSelect(athlete.id)} className="text-slate-400 hover:text-indigo-600 transition-colors">
                            {isSelected
                              ? <CheckSquare className="w-4 h-4 text-indigo-600" />
                              : <Square className="w-4 h-4" />
                            }
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
                              <User className="w-4 h-4 text-indigo-600" />
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900">{athlete.athlete_name}</p>
                              {athlete.license_no && (
                                <p className="text-xs text-slate-400">{athlete.license_no}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 text-slate-600">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                            <span className="text-sm">{athlete.club_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Trophy className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                            <span className="text-sm font-medium text-slate-700 max-w-[180px] truncate" title={athlete.competition_name}>
                              {athlete.competition_name}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {discCfg ? (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold border ${discCfg.bg} ${discCfg.color}`}>
                              {discCfg.icon}
                              {discKey}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">{athlete.competition_type || '—'}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-sm text-slate-600 max-w-[120px] truncate block" title={athlete.category}>
                            {athlete.category}
                            {athlete.weight_category && (
                              <span className="text-slate-400 ml-1">· {athlete.weight_category}</span>
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border ${statusCfg.bg} ${statusCfg.color}`}>
                            <statusCfg.icon className="w-3 h-3" />
                            {statusCfg.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-semibold border ${paymentCfg.bg} ${paymentCfg.color}`}>
                            {paymentCfg.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          {new Date(athlete.enrolled_at).toLocaleDateString('fr-FR', {
                            day: '2-digit', month: 'short', year: 'numeric'
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ── Footer / Pagination ── */}
          {!loading && athletes.length > 0 && (
            <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between bg-slate-50">
              <p className="text-xs text-slate-500">
                {athletes.length} résultat(s) · {selectedIds.size} sélectionné(s)
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(p => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-white transition-colors"
                >
                  ← Préc.
                </button>
                <span className="text-xs text-slate-500">Page {page + 1}</span>
                <button
                  onClick={() => setPage(p => p + 1)}
                  disabled={athletes.length < PAGE_SIZE}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-white transition-colors"
                >
                  Suiv. →
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
