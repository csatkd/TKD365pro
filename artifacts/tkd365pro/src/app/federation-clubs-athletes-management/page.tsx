'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { Building2, Users, Search, Filter, RefreshCw, Download, ChevronDown, CheckCircle2, Clock, XCircle, Shield, CheckSquare, Square, MoreHorizontal, X, ArrowUpDown, Loader2, UserCheck, Pause, Play, Mail, Phone, MapPin, Award, LayoutGrid, List, SlidersHorizontal, Star } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'clubs' | 'athletes';
type ClubStatus = 'actif' | 'inactif' | 'suspendu';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type ViewMode = 'table' | 'grid';
type SortField = 'name' | 'status' | 'created_at' | 'athletes_count' | 'members_count';
type SortDir = 'asc' | 'desc';

interface Club {
  id: string;
  name: string;
  code: string;
  ligue_name: string;
  status: ClubStatus;
  athletes_count: number;
  members_count: number;
  coaches_count: number;
  president: string;
  president_name: string | null;
  phone: string;
  email: string;
  address: string;
  city: string;
  district: string;
  disciplines: string[];
  founded: string;
  created_at: string;
}

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  status: AthleteStatus;
  age: number;
  gender: string;
  category: string;
  coach: string;
  phone: string;
  email: string;
  license_status: string;
  license_expiry_date: string | null;
  national_ranking: number | null;
  created_at: string;
}

// ─── Status Config ────────────────────────────────────────────────────────────

const statusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  actif:    { label: 'Actif',    color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  inactif:  { label: 'Inactif',  color: 'text-slate-600',   bg: 'bg-slate-50 border-slate-200',     icon: <Clock className="w-3.5 h-3.5" /> },
  suspendu: { label: 'Suspendu', color: 'text-red-700',     bg: 'bg-red-50 border-red-200',         icon: <XCircle className="w-3.5 h-3.5" /> },
};

const beltColors: Record<string, string> = {
  blanche: 'bg-white border-slate-300 text-slate-700',
  jaune:   'bg-yellow-100 border-yellow-300 text-yellow-800',
  orange:  'bg-orange-100 border-orange-300 text-orange-800',
  verte:   'bg-green-100 border-green-300 text-green-800',
  bleue:   'bg-blue-100 border-blue-300 text-blue-800',
  rouge:   'bg-red-100 border-red-300 text-red-800',
  '1dan':  'bg-slate-900 border-slate-700 text-white',
  '2dan':  'bg-slate-900 border-slate-700 text-white',
  '3dan':  'bg-slate-900 border-slate-700 text-white',
  '4dan':  'bg-slate-900 border-slate-700 text-white',
  '5dan':  'bg-slate-900 border-slate-700 text-white',
  '6dan':  'bg-slate-900 border-slate-700 text-white',
};

// ─── Bulk Action Menu ─────────────────────────────────────────────────────────

interface BulkMenuProps {
  count: number;
  onAction: (action: string) => void;
  onClose: () => void;
}

function BulkActionMenu({ count, onAction, onClose }: BulkMenuProps) {
  return (
    <div className="absolute top-full left-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
      <div className="px-3 py-2 bg-slate-50 border-b border-slate-100">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{count} sélectionné(s)</p>
      </div>
      <div className="py-1">
        <button onClick={() => onAction('actif')} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50">
          <Play className="w-4 h-4" /> Activer
        </button>
        <button onClick={() => onAction('inactif')} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
          <Pause className="w-4 h-4" /> Désactiver
        </button>
        <button onClick={() => onAction('suspendu')} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-700 hover:bg-red-50">
          <XCircle className="w-4 h-4" /> Suspendre
        </button>
      </div>
      <div className="border-t border-slate-100 py-1">
        <button onClick={onClose} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-slate-500 hover:bg-slate-50">
          <X className="w-4 h-4" /> Annuler
        </button>
      </div>
    </div>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const cfg = statusConfig[status] ?? statusConfig.inactif;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationClubsAthletesManagement() {
  const { profile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('clubs');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [loading, setLoading] = useState(false);

  // Clubs state
  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubsTotal, setClubsTotal] = useState(0);
  const [selectedClubs, setSelectedClubs] = useState<Set<string>>(new Set());
  const [clubSearch, setClubSearch] = useState('');
  const [clubStatusFilter, setClubStatusFilter] = useState<ClubStatus | 'all'>('all');
  const [clubLigueFilter, setClubLigueFilter] = useState('all');
  const [clubSortField, setClubSortField] = useState<SortField>('name');
  const [clubSortDir, setClubSortDir] = useState<SortDir>('asc');
  const [clubPage, setClubPage] = useState(1);

  // Athletes state
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [athletesTotal, setAthletesTotal] = useState(0);
  const [selectedAthletes, setSelectedAthletes] = useState<Set<string>>(new Set());
  const [athleteSearch, setAthleteSearch] = useState('');
  const [athleteStatusFilter, setAthleteStatusFilter] = useState<AthleteStatus | 'all'>('all');
  const [athleteBeltFilter, setAthleteBeltFilter] = useState('all');
  const [athleteClubFilter, setAthleteClubFilter] = useState('all');
  const [athleteSortField, setAthleteSortField] = useState<SortField>('name');
  const [athleteSortDir, setAthleteSortDir] = useState<SortDir>('asc');
  const [athletePage, setAthletePage] = useState(1);

  // UI state
  const [showBulkMenu, setShowBulkMenu] = useState(false);
  const [ligues, setLigues] = useState<{ id: string; name: string }[]>([]);
  const [clubNames, setClubNames] = useState<string[]>([]);

  const PAGE_SIZE = 20;

  // ─── Fetch Ligues ──────────────────────────────────────────────────────────

  useEffect(() => {
    supabase.from('ligues').select('id, name').order('name').then(({ data }) => {
      if (data) setLigues(data);
    });
  }, []);

  // ─── Fetch Clubs ──────────────────────────────────────────────────────────

  const fetchClubs = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('clubs')
        .select('id, name, code, ligue_name, status, athletes_count, members_count, coaches_count, president, president_name, phone, email, address, city, district, disciplines, founded, created_at', { count: 'exact' });

      if (clubSearch.trim()) {
        query = query.or(`name.ilike.%${clubSearch}%,code.ilike.%${clubSearch}%,president.ilike.%${clubSearch}%,city.ilike.%${clubSearch}%`);
      }
      if (clubStatusFilter !== 'all') query = query.eq('status', clubStatusFilter);
      if (clubLigueFilter !== 'all') query = query.eq('ligue_name', clubLigueFilter);

      const from = (clubPage - 1) * PAGE_SIZE;
      query = query.order(clubSortField === 'athletes_count' ? 'athletes_count' : clubSortField === 'members_count' ? 'members_count' : clubSortField === 'status' ? 'status' : clubSortField === 'created_at' ? 'created_at' : 'name', { ascending: clubSortDir === 'asc' })
        .range(from, from + PAGE_SIZE - 1);

      const { data, count, error } = await query;
      if (error) throw error;
      setClubs((data as Club[]) ?? []);
      setClubsTotal(count ?? 0);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des clubs', 'error');
    } finally {
      setLoading(false);
    }
  }, [clubSearch, clubStatusFilter, clubLigueFilter, clubSortField, clubSortDir, clubPage]);

  // ─── Fetch Athletes ────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('athletes')
        .select('id, name, license_no, club, ligue, belt, status, age, gender, category, coach, phone, email, license_status, license_expiry_date, national_ranking, created_at', { count: 'exact' });

      if (athleteSearch.trim()) {
        query = query.or(`name.ilike.%${athleteSearch}%,license_no.ilike.%${athleteSearch}%,club.ilike.%${athleteSearch}%,email.ilike.%${athleteSearch}%`);
      }
      if (athleteStatusFilter !== 'all') query = query.eq('status', athleteStatusFilter);
      if (athleteBeltFilter !== 'all') query = query.eq('belt', athleteBeltFilter);
      if (athleteClubFilter !== 'all') query = query.eq('club', athleteClubFilter);

      const from = (athletePage - 1) * PAGE_SIZE;
      query = query.order(athleteSortField === 'created_at' ? 'created_at' : athleteSortField === 'status' ? 'status' : 'name', { ascending: athleteSortDir === 'asc' })
        .range(from, from + PAGE_SIZE - 1);

      const { data, count, error } = await query;
      if (error) throw error;
      setAthletes((data as Athlete[]) ?? []);
      setAthletesTotal(count ?? 0);

      // Collect unique club names for filter
      if (data && clubNames.length === 0) {
        const names = [...new Set((data as Athlete[]).map(a => a.club).filter(Boolean))].sort();
        setClubNames(names);
      }
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des athlètes', 'error');
    } finally {
      setLoading(false);
    }
  }, [athleteSearch, athleteStatusFilter, athleteBeltFilter, athleteClubFilter, athleteSortField, athleteSortDir, athletePage]);

  useEffect(() => { if (activeTab === 'clubs') fetchClubs(); }, [fetchClubs, activeTab]);
  useEffect(() => { if (activeTab === 'athletes') fetchAthletes(); }, [fetchAthletes, activeTab]);

  // ─── Bulk Status Update ────────────────────────────────────────────────────

  const handleBulkStatusUpdate = async (newStatus: string) => {
    const ids = activeTab === 'clubs' ? [...selectedClubs] : [...selectedAthletes];
    if (ids.length === 0) return;
    setShowBulkMenu(false);

    try {
      const table = activeTab === 'clubs' ? 'clubs' : 'athletes';
      const { error } = await supabase.from(table).update({ status: newStatus }).in('id', ids);
      if (error) throw error;
      showToast(`${ids.length} ${activeTab === 'clubs' ? 'club(s)' : 'athlète(s)'} mis à jour → ${statusConfig[newStatus]?.label}`, 'success');
      if (activeTab === 'clubs') { setSelectedClubs(new Set()); fetchClubs(); }
      else { setSelectedAthletes(new Set()); fetchAthletes(); }
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la mise à jour', 'error');
    }
  };

  // ─── Single Status Update ──────────────────────────────────────────────────

  const handleSingleStatusUpdate = async (id: string, newStatus: string, type: 'clubs' | 'athletes') => {
    try {
      const { error } = await supabase.from(type).update({ status: newStatus }).eq('id', id);
      if (error) throw error;
      showToast(`Statut mis à jour → ${statusConfig[newStatus]?.label}`, 'success');
      if (type === 'clubs') fetchClubs(); else fetchAthletes();
    } catch (err: any) {
      showToast(err.message || 'Erreur', 'error');
    }
  };

  // ─── Selection Helpers ─────────────────────────────────────────────────────

  const toggleClub = (id: string) => {
    setSelectedClubs(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };
  const toggleAllClubs = () => {
    setSelectedClubs(prev => prev.size === clubs.length ? new Set() : new Set(clubs.map(c => c.id)));
  };
  const toggleAthlete = (id: string) => {
    setSelectedAthletes(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };
  const toggleAllAthletes = () => {
    setSelectedAthletes(prev => prev.size === athletes.length ? new Set() : new Set(athletes.map(a => a.id)));
  };

  // ─── Sort Toggle ───────────────────────────────────────────────────────────

  const toggleSort = (field: SortField) => {
    if (activeTab === 'clubs') {
      if (clubSortField === field) setClubSortDir(d => d === 'asc' ? 'desc' : 'asc');
      else { setClubSortField(field); setClubSortDir('asc'); }
    } else {
      if (athleteSortField === field) setAthleteSortDir(d => d === 'asc' ? 'desc' : 'asc');
      else { setAthleteSortField(field); setAthleteSortDir('asc'); }
    }
  };

  // ─── Export CSV ────────────────────────────────────────────────────────────

  const exportCSV = () => {
    if (activeTab === 'clubs') {
      const rows = clubs.map(c => [c.name, c.code, c.ligue_name, c.status, c.athletes_count, c.members_count, c.city, c.phone, c.email].join(','));
      const csv = ['Nom,Code,Ligue,Statut,Athlètes,Membres,Ville,Téléphone,Email', ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'clubs.csv'; a.click();
    } else {
      const rows = athletes.map(a => [a.name, a.license_no, a.club, a.ligue, a.belt, a.status, a.age, a.gender, a.category, a.coach, a.phone, a.email].join(','));
      const csv = ['Nom,Licence,Club,Ligue,Ceinture,Statut,Âge,Genre,Catégorie,Coach,Téléphone,Email', ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'athletes.csv'; a.click();
    }
  };

  // ─── Pagination ────────────────────────────────────────────────────────────

  const totalPages = activeTab === 'clubs'
    ? Math.ceil(clubsTotal / PAGE_SIZE)
    : Math.ceil(athletesTotal / PAGE_SIZE);
  const currentPage = activeTab === 'clubs' ? clubPage : athletePage;
  const setPage = activeTab === 'clubs' ? setClubPage : setAthletePage;

  const selectedCount = activeTab === 'clubs' ? selectedClubs.size : selectedAthletes.size;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* ── Header ── */}
        <div className="mb-6">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Gestion Clubs & Athlètes</h1>
              <p className="text-sm text-slate-500 mt-0.5">Supervision centralisée — Recherche, filtres, actions groupées & mises à jour de statut</p>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={exportCSV} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                <Download className="w-4 h-4" /> Exporter CSV
              </button>
              <button onClick={() => activeTab === 'clubs' ? fetchClubs() : fetchAthletes()} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                <RefreshCw className="w-4 h-4" /> Actualiser
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            {[
              { label: 'Total Clubs', value: clubsTotal, icon: <Building2 className="w-4 h-4 text-blue-600" />, bg: 'bg-blue-50' },
              { label: 'Total Athlètes', value: athletesTotal, icon: <Users className="w-4 h-4 text-violet-600" />, bg: 'bg-violet-50' },
              { label: 'Clubs Actifs', value: clubs.filter(c => c.status === 'actif').length, icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />, bg: 'bg-emerald-50' },
              { label: 'Athlètes Actifs', value: athletes.filter(a => a.status === 'actif').length, icon: <UserCheck className="w-4 h-4 text-amber-600" />, bg: 'bg-amber-50' },
            ].map(kpi => (
              <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3">
                <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center`}>{kpi.icon}</div>
                <div>
                  <p className="text-xs text-slate-500">{kpi.label}</p>
                  <p className="text-lg font-bold text-slate-900">{kpi.value}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 w-fit mb-4">
          {(['clubs', 'athletes'] as ActiveTab[]).map(tab => (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setSelectedClubs(new Set()); setSelectedAthletes(new Set()); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === tab ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}
            >
              {tab === 'clubs' ? <Building2 className="w-4 h-4" /> : <Users className="w-4 h-4" />}
              {tab === 'clubs' ? `Clubs (${clubsTotal})` : `Athlètes (${athletesTotal})`}
            </button>
          ))}
        </div>

        {/* ── Toolbar ── */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 mb-3 flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder={activeTab === 'clubs' ? 'Rechercher club, code, ville…' : 'Rechercher athlète, licence, club…'}
              value={activeTab === 'clubs' ? clubSearch : athleteSearch}
              onChange={e => { if (activeTab === 'clubs') { setClubSearch(e.target.value); setClubPage(1); } else { setAthleteSearch(e.target.value); setAthletePage(1); } }}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          {/* Status Filter */}
          <select
            value={activeTab === 'clubs' ? clubStatusFilter : athleteStatusFilter}
            onChange={e => { if (activeTab === 'clubs') { setClubStatusFilter(e.target.value as any); setClubPage(1); } else { setAthleteStatusFilter(e.target.value as any); setAthletePage(1); } }}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 bg-white"
          >
            <option value="all">Tous statuts</option>
            <option value="actif">Actif</option>
            <option value="inactif">Inactif</option>
            <option value="suspendu">Suspendu</option>
          </select>

          {/* Ligue Filter (clubs) / Belt Filter (athletes) */}
          {activeTab === 'clubs' ? (
            <select
              value={clubLigueFilter}
              onChange={e => { setClubLigueFilter(e.target.value); setClubPage(1); }}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 bg-white"
            >
              <option value="all">Toutes ligues</option>
              {ligues.map(l => <option key={l.id} value={l.name}>{l.name}</option>)}
            </select>
          ) : (
            <select
              value={athleteBeltFilter}
              onChange={e => { setAthleteBeltFilter(e.target.value); setAthletePage(1); }}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 bg-white"
            >
              <option value="all">Toutes ceintures</option>
              {['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'].map(b => (
                <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
              ))}
            </select>
          )}

          {/* Club filter for athletes */}
          {activeTab === 'athletes' && clubNames.length > 0 && (
            <select
              value={athleteClubFilter}
              onChange={e => { setAthleteClubFilter(e.target.value); setAthletePage(1); }}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 bg-white"
            >
              <option value="all">Tous clubs</option>
              {clubNames.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}

          {/* View toggle */}
          <div className="flex items-center gap-1 ml-auto">
            <button onClick={() => setViewMode('table')} className={`p-2 rounded-lg ${viewMode === 'table' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'}`}><List className="w-4 h-4" /></button>
            <button onClick={() => setViewMode('grid')} className={`p-2 rounded-lg ${viewMode === 'grid' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'}`}><LayoutGrid className="w-4 h-4" /></button>
          </div>
        </div>

        {/* ── Bulk Action Bar ── */}
        {selectedCount > 0 && (
          <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 mb-3 flex items-center gap-3 flex-wrap">
            <span className="text-sm font-medium">{selectedCount} sélectionné(s)</span>
            <div className="relative">
              <button
                onClick={() => setShowBulkMenu(v => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-medium"
              >
                <SlidersHorizontal className="w-4 h-4" /> Changer statut <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {showBulkMenu && (
                <BulkActionMenu
                  count={selectedCount}
                  onAction={handleBulkStatusUpdate}
                  onClose={() => setShowBulkMenu(false)}
                />
              )}
            </div>
            <button
              onClick={() => { setSelectedClubs(new Set()); setSelectedAthletes(new Set()); }}
              className="ml-auto flex items-center gap-1 text-sm text-white/70 hover:text-white"
            >
              <X className="w-4 h-4" /> Désélectionner
            </button>
          </div>
        )}

        {/* ── Content ── */}
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
          </div>
        ) : viewMode === 'table' ? (
          activeTab === 'clubs' ? (
            <ClubsTable
              clubs={clubs}
              selected={selectedClubs}
              onToggle={toggleClub}
              onToggleAll={toggleAllClubs}
              onStatusChange={(id, s) => handleSingleStatusUpdate(id, s, 'clubs')}
              sortField={clubSortField}
              sortDir={clubSortDir}
              onSort={toggleSort}
            />
          ) : (
            <AthletesTable
              athletes={athletes}
              selected={selectedAthletes}
              onToggle={toggleAthlete}
              onToggleAll={toggleAllAthletes}
              onStatusChange={(id, s) => handleSingleStatusUpdate(id, s, 'athletes')}
              sortField={athleteSortField}
              sortDir={athleteSortDir}
              onSort={toggleSort}
            />
          )
        ) : (
          activeTab === 'clubs' ? (
            <ClubsGrid clubs={clubs} selected={selectedClubs} onToggle={toggleClub} onStatusChange={(id, s) => handleSingleStatusUpdate(id, s, 'clubs')} />
          ) : (
            <AthletesGrid athletes={athletes} selected={selectedAthletes} onToggle={toggleAthlete} onStatusChange={(id, s) => handleSingleStatusUpdate(id, s, 'athletes')} />
          )
        )}

        {/* ── Pagination ── */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 px-1">
            <p className="text-sm text-slate-500">
              Page {currentPage} / {totalPages} — {activeTab === 'clubs' ? clubsTotal : athletesTotal} résultats
            </p>
            <div className="flex items-center gap-1">
              <button
                disabled={currentPage === 1}
                onClick={() => setPage(p => p - 1)}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50"
              >Précédent</button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const p = Math.max(1, Math.min(currentPage - 2, totalPages - 4)) + i;
                return (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`w-8 h-8 text-sm rounded-lg ${p === currentPage ? 'bg-slate-900 text-white' : 'border border-slate-200 hover:bg-slate-50 text-slate-700'}`}
                  >{p}</button>
                );
              })}
              <button
                disabled={currentPage === totalPages}
                onClick={() => setPage(p => p + 1)}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50"
              >Suivant</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Clubs Table ──────────────────────────────────────────────────────────────

interface ClubsTableProps {
  clubs: Club[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onStatusChange: (id: string, status: string) => void;
  sortField: SortField;
  sortDir: SortDir;
  onSort: (f: SortField) => void;
}

function ClubsTable({ clubs, selected, onToggle, onToggleAll, onStatusChange, sortField, sortDir, onSort }: ClubsTableProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const SortBtn = ({ field, label }: { field: SortField; label: string }) => (
    <button onClick={() => onSort(field)} className="flex items-center gap-1 hover:text-slate-900 group">
      {label}
      <ArrowUpDown className={`w-3.5 h-3.5 ${sortField === field ? 'text-slate-900' : 'text-slate-400 group-hover:text-slate-600'}`} />
    </button>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50">
              <th className="w-10 px-4 py-3">
                <button onClick={onToggleAll} className="text-slate-400 hover:text-slate-700">
                  {selected.size === clubs.length && clubs.length > 0 ? <CheckSquare className="w-4 h-4 text-slate-900" /> : <Square className="w-4 h-4" />}
                </button>
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide"><SortBtn field="name" label="Club" /></th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Ligue</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide"><SortBtn field="status" label="Statut" /></th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide"><SortBtn field="athletes_count" label="Athlètes" /></th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide"><SortBtn field="members_count" label="Membres" /></th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Ville</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Contact</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {clubs.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-400 text-sm">Aucun club trouvé</td></tr>
            ) : clubs.map(club => (
              <tr key={club.id} className={`hover:bg-slate-50/60 ${selected.has(club.id) ? 'bg-blue-50/40' : ''}`}>
                <td className="px-4 py-3">
                  <button onClick={() => onToggle(club.id)} className="text-slate-400 hover:text-slate-700">
                    {selected.has(club.id) ? <CheckSquare className="w-4 h-4 text-blue-600" /> : <Square className="w-4 h-4" />}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{club.name}</div>
                  <div className="text-xs text-slate-400 font-mono">{club.code}</div>
                </td>
                <td className="px-4 py-3 text-slate-600 text-xs">{club.ligue_name || '—'}</td>
                <td className="px-4 py-3"><StatusBadge status={club.status} /></td>
                <td className="px-4 py-3 text-slate-700 font-medium">{club.athletes_count ?? 0}</td>
                <td className="px-4 py-3 text-slate-600">{club.members_count ?? 0}</td>
                <td className="px-4 py-3 text-slate-600 text-xs">{club.city || '—'}</td>
                <td className="px-4 py-3">
                  <div className="text-xs text-slate-500 space-y-0.5">
                    {club.phone && <div className="flex items-center gap-1"><Phone className="w-3 h-3" />{club.phone}</div>}
                    {club.email && <div className="flex items-center gap-1 truncate max-w-[140px]"><Mail className="w-3 h-3" />{club.email}</div>}
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="relative inline-block">
                    <button
                      onClick={() => setOpenMenu(openMenu === club.id ? null : club.id)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {openMenu === club.id && (
                      <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                        <div className="py-1">
                          {(['actif', 'inactif', 'suspendu'] as ClubStatus[]).filter(s => s !== club.status).map(s => (
                            <button
                              key={s}
                              onClick={() => { onStatusChange(club.id, s); setOpenMenu(null); }}
                              className={`w-full flex items-center gap-2 px-3 py-2 text-sm ${statusConfig[s].color} hover:bg-slate-50`}
                            >
                              {statusConfig[s].icon} Marquer {statusConfig[s].label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Athletes Table ───────────────────────────────────────────────────────────

interface AthletesTableProps {
  athletes: Athlete[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onStatusChange: (id: string, status: string) => void;
  sortField: SortField;
  sortDir: SortDir;
  onSort: (f: SortField) => void;
}

function AthletesTable({ athletes, selected, onToggle, onToggleAll, onStatusChange, sortField, sortDir, onSort }: AthletesTableProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const SortBtn = ({ field, label }: { field: SortField; label: string }) => (
    <button onClick={() => onSort(field)} className="flex items-center gap-1 hover:text-slate-900 group">
      {label}
      <ArrowUpDown className={`w-3.5 h-3.5 ${sortField === field ? 'text-slate-900' : 'text-slate-400 group-hover:text-slate-600'}`} />
    </button>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50">
              <th className="w-10 px-4 py-3">
                <button onClick={onToggleAll} className="text-slate-400 hover:text-slate-700">
                  {selected.size === athletes.length && athletes.length > 0 ? <CheckSquare className="w-4 h-4 text-slate-900" /> : <Square className="w-4 h-4" />}
                </button>
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide"><SortBtn field="name" label="Athlète" /></th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Club / Ligue</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Ceinture</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide"><SortBtn field="status" label="Statut" /></th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Licence</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Coach</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {athletes.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-400 text-sm">Aucun athlète trouvé</td></tr>
            ) : athletes.map(athlete => (
              <tr key={athlete.id} className={`hover:bg-slate-50/60 ${selected.has(athlete.id) ? 'bg-blue-50/40' : ''}`}>
                <td className="px-4 py-3">
                  <button onClick={() => onToggle(athlete.id)} className="text-slate-400 hover:text-slate-700">
                    {selected.has(athlete.id) ? <CheckSquare className="w-4 h-4 text-blue-600" /> : <Square className="w-4 h-4" />}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{athlete.name}</div>
                  <div className="text-xs text-slate-400 font-mono">{athlete.license_no}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="text-slate-700 text-xs font-medium">{athlete.club || '—'}</div>
                  <div className="text-slate-400 text-xs">{athlete.ligue || '—'}</div>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium border ${beltColors[athlete.belt] ?? 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                    {athlete.belt}
                  </span>
                </td>
                <td className="px-4 py-3"><StatusBadge status={athlete.status} /></td>
                <td className="px-4 py-3 text-slate-600 text-xs">{athlete.category || '—'}</td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-medium ${athlete.license_status === 'active' ? 'text-emerald-700' : athlete.license_status === 'expired' ? 'text-red-600' : 'text-amber-600'}`}>
                    {athlete.license_status === 'active' ? 'Active' : athlete.license_status === 'expired' ? 'Expirée' : athlete.license_status === 'suspended' ? 'Suspendue' : 'En attente'}
                  </span>
                  {athlete.license_expiry_date && (
                    <div className="text-xs text-slate-400">{new Date(athlete.license_expiry_date).toLocaleDateString('fr-FR')}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-600 text-xs">{athlete.coach || '—'}</td>
                <td className="px-4 py-3 text-right">
                  <div className="relative inline-block">
                    <button
                      onClick={() => setOpenMenu(openMenu === athlete.id ? null : athlete.id)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {openMenu === athlete.id && (
                      <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                        <div className="py-1">
                          {(['actif', 'inactif', 'suspendu'] as AthleteStatus[]).filter(s => s !== athlete.status).map(s => (
                            <button
                              key={s}
                              onClick={() => { onStatusChange(athlete.id, s); setOpenMenu(null); }}
                              className={`w-full flex items-center gap-2 px-3 py-2 text-sm ${statusConfig[s].color} hover:bg-slate-50`}
                            >
                              {statusConfig[s].icon} Marquer {statusConfig[s].label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Clubs Grid ───────────────────────────────────────────────────────────────

interface ClubsGridProps {
  clubs: Club[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onStatusChange: (id: string, status: string) => void;
}

function ClubsGrid({ clubs, selected, onToggle, onStatusChange }: ClubsGridProps) {
  if (clubs.length === 0) return (
    <div className="text-center py-16 text-slate-400 text-sm">Aucun club trouvé</div>
  );
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
      {clubs.map(club => (
        <div key={club.id} className={`bg-white border rounded-xl p-4 hover:shadow-sm transition-shadow ${selected.has(club.id) ? 'border-blue-400 ring-1 ring-blue-200' : 'border-slate-200'}`}>
          <div className="flex items-start justify-between mb-3">
            <button onClick={() => onToggle(club.id)} className="text-slate-400 hover:text-slate-700 mt-0.5">
              {selected.has(club.id) ? <CheckSquare className="w-4 h-4 text-blue-600" /> : <Square className="w-4 h-4" />}
            </button>
            <StatusBadge status={club.status} />
          </div>
          <div className="mb-3">
            <h3 className="font-semibold text-slate-900 text-sm leading-tight">{club.name}</h3>
            <p className="text-xs text-slate-400 font-mono mt-0.5">{club.code}</p>
          </div>
          <div className="space-y-1.5 text-xs text-slate-500 mb-3">
            {club.ligue_name && <div className="flex items-center gap-1.5"><Shield className="w-3.5 h-3.5" />{club.ligue_name}</div>}
            {club.city && <div className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />{club.city}</div>}
            {club.phone && <div className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" />{club.phone}</div>}
          </div>
          <div className="flex items-center gap-3 text-xs border-t border-slate-100 pt-3 mb-3">
            <span className="flex items-center gap-1 text-slate-600"><Users className="w-3.5 h-3.5" />{club.athletes_count ?? 0} athlètes</span>
            <span className="flex items-center gap-1 text-slate-500">{club.members_count ?? 0} membres</span>
          </div>
          <div className="flex gap-1.5">
            {(['actif', 'inactif', 'suspendu'] as ClubStatus[]).filter(s => s !== club.status).map(s => (
              <button
                key={s}
                onClick={() => onStatusChange(club.id, s)}
                className={`flex-1 py-1 text-xs rounded-lg border font-medium ${statusConfig[s].bg} ${statusConfig[s].color}`}
              >
                {statusConfig[s].label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Athletes Grid ────────────────────────────────────────────────────────────

interface AthletesGridProps {
  athletes: Athlete[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onStatusChange: (id: string, status: string) => void;
}

function AthletesGrid({ athletes, selected, onToggle, onStatusChange }: AthletesGridProps) {
  if (athletes.length === 0) return (
    <div className="text-center py-16 text-slate-400 text-sm">Aucun athlète trouvé</div>
  );
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
      {athletes.map(athlete => (
        <div key={athlete.id} className={`bg-white border rounded-xl p-4 hover:shadow-sm transition-shadow ${selected.has(athlete.id) ? 'border-blue-400 ring-1 ring-blue-200' : 'border-slate-200'}`}>
          <div className="flex items-start justify-between mb-3">
            <button onClick={() => onToggle(athlete.id)} className="text-slate-400 hover:text-slate-700 mt-0.5">
              {selected.has(athlete.id) ? <CheckSquare className="w-4 h-4 text-blue-600" /> : <Square className="w-4 h-4" />}
            </button>
            <StatusBadge status={athlete.status} />
          </div>
          <div className="mb-3">
            <h3 className="font-semibold text-slate-900 text-sm leading-tight">{athlete.name}</h3>
            <p className="text-xs text-slate-400 font-mono mt-0.5">{athlete.license_no}</p>
          </div>
          <div className="flex items-center gap-2 mb-3">
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${beltColors[athlete.belt] ?? 'bg-slate-100 text-slate-700 border-slate-200'}`}>
              {athlete.belt}
            </span>
            <span className="text-xs text-slate-500">{athlete.gender} · {athlete.age} ans</span>
          </div>
          <div className="space-y-1 text-xs text-slate-500 mb-3">
            {athlete.club && <div className="flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" />{athlete.club}</div>}
            {athlete.category && <div className="flex items-center gap-1.5"><Award className="w-3.5 h-3.5" />{athlete.category}</div>}
            {athlete.coach && <div className="flex items-center gap-1.5"><Star className="w-3.5 h-3.5" />{athlete.coach}</div>}
          </div>
          <div className="flex gap-1.5">
            {(['actif', 'inactif', 'suspendu'] as AthleteStatus[]).filter(s => s !== athlete.status).map(s => (
              <button
                key={s}
                onClick={() => onStatusChange(athlete.id, s)}
                className={`flex-1 py-1 text-xs rounded-lg border font-medium ${statusConfig[s].bg} ${statusConfig[s].color}`}
              >
                {statusConfig[s].label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
