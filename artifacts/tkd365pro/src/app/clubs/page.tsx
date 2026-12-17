'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Building2, Users, Phone, Mail, MapPin, Plus, Pencil, Archive, Eye, Search, ChevronDown, ChevronRight, Shield, Globe, Award, Hash, CheckCircle2, Clock, AlertCircle, X, LayoutGrid, List, Settings, Download, RefreshCw,  } from 'lucide-react';
import { useAuth, FederationRole } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import OrganizationLogoField, { isValidOrganizationLogoUrl } from '@/components/OrganizationLogoField';

// ─── Types ────────────────────────────────────────────────────────────────────

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type ClubStatus = 'actif' | 'inactif' | 'suspendu';
type LevelKey = 'federation' | 'ligue' | 'club';

interface ClubEntry {
  id: string;
  name: string;
  code: string;
  ligue: string;
  ligueId: string | null;
  federation: string;
  pays: string;
  status: ClubStatus;
  members: number;
  athletes: number;
  coaches: number;
  arbitres: number;
  phone: string;
  email: string;
  address: string;
  president: string;
  founded: string;
  logo_url: string | null;
  disciplines: string[];
}

interface LigueEntry {
  id: string;
  name: string;
  code: string;
  federation: string;
  pays: string;
  status: ClubStatus;
  clubs: number;
  members: number;
  phone: string;
  email: string;
  address: string;
  president: string;
  region: string;
  logo_url: string | null;
}

// ─── Role Config ──────────────────────────────────────────────────────────────

const roleConfig: Record<RoleKey, { color: string; bg: string; border: string; accent: string }> = {
  'Fédération': { color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-200', accent: 'bg-primary-600' },
  'Ligue':      { color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    accent: 'bg-blue-600' },
  'Club':       { color: 'text-green-700',   bg: 'bg-green-50',   border: 'border-green-200',   accent: 'bg-green-600' },
  'Coach':      { color: 'text-purple-700',  bg: 'bg-purple-50',  border: 'border-purple-200',  accent: 'bg-purple-600' },
  'Arbitre':    { color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200',   accent: 'bg-amber-600' },
  'Maître':     { color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200',     accent: 'bg-red-600' },
};

const rolePermissions: Record<RoleKey, { canCreate: LevelKey[]; canEdit: LevelKey[]; canArchive: LevelKey[]; canManage: LevelKey[] }> = {
  'Fédération': { canCreate: ['ligue', 'club'], canEdit: ['ligue', 'club'], canArchive: ['ligue', 'club'], canManage: ['ligue', 'club'] },
  'Ligue':      { canCreate: ['club'],          canEdit: ['club'],          canArchive: ['club'],          canManage: ['club'] },
  'Club':       { canCreate: [],                canEdit: ['club'],          canArchive: [],                canManage: ['club'] },
  'Coach':      { canCreate: [],                canEdit: [],                canArchive: [],                canManage: [] },
  'Arbitre':    { canCreate: [],                canEdit: [],                canArchive: [],                canManage: [] },
  'Maître':     { canCreate: [],                canEdit: ['club'],          canArchive: [],                canManage: ['club'] },
};

const statusConfig: Record<ClubStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-navy-500',  bg: 'bg-navy-50 border border-navy-200',    icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',      icon: AlertCircle },
};

const DISCIPLINE_COLORS: Record<string, string> = {
  Kyorugi: 'bg-primary-100 text-primary-700 border border-primary-200',
  Poomsae: 'bg-blue-100 text-blue-700 border border-blue-200',
  Casse:   'bg-amber-100 text-amber-700 border border-amber-200',
};

// ─── Export Utilities ─────────────────────────────────────────────────────────

function exportClubsCSV(clubs: ClubEntry[]) {
  const headers = ['Nom', 'Code', 'Ligue', 'Statut', 'Membres', 'Athlètes', 'Coachs', 'Arbitres', 'Président', 'Fondé', 'Disciplines'];
  const rows = clubs.map(c => [
    c.name, c.code, c.ligue, c.status,
    c.members, c.athletes, c.coaches, c.arbitres,
    c.president, c.founded, c.disciplines.join(' / '),
  ]);
  const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'clubs.csv'; a.click();
  URL.revokeObjectURL(url);
}

function exportLiguesCSV(ligues: LigueEntry[]) {
  const headers = ['Nom', 'Code', 'Région', 'Statut', 'Clubs', 'Membres', 'Président'];
  const rows = ligues.map(l => [l.name, l.code, l.region, l.status, l.clubs, l.members, l.president]);
  const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'ligues.csv'; a.click();
  URL.revokeObjectURL(url);
}

// ─── Auth Role Mapping ────────────────────────────────────────────────────────

function mapAuthRole(authRole: FederationRole | null): RoleKey {
  const map: Record<FederationRole, RoleKey> = {
    federation: 'Fédération',
    ligue:      'Ligue',
    club:       'Club',
    coach:      'Coach',
    arbitre:    'Arbitre',
    maitre:     'Maître',
    athlete:    'Arbitre',
  };
  return authRole ? map[authRole] : 'Arbitre';
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ClubsPage() {
  const { role: authRole, isSuperAdmin } = useAuth();
  const activeRole = mapAuthRole(authRole);
  const [activeTab, setActiveTab] = useState<'clubs' | 'ligues'>('clubs');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ClubStatus | 'tous'>('tous');
  const [ligueFilter, setLigueFilter] = useState<string>('tous');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [expandedLigues, setExpandedLigues] = useState<Set<string>>(new Set());
  const [selectedClub, setSelectedClub] = useState<ClubEntry | null>(null);
  const [selectedLigue, setSelectedLigue] = useState<LigueEntry | null>(null);
  const [managedClub, setManagedClub] = useState<ClubEntry | null>(null);
  const [managedLigue, setManagedLigue] = useState<LigueEntry | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createLevel, setCreateLevel] = useState<LevelKey>('club');
  const [clubs, setClubs] = useState<ClubEntry[]>([]);
  const [ligues, setLigues] = useState<LigueEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [clubPage, setClubPage] = useState(1);
  const [liguePage, setLiguePage] = useState(1);
  const CLUBS_PAGE_SIZE = 12;
  const LIGUES_PAGE_SIZE = 10;
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const perms = isSuperAdmin
    ? { canCreate: ['ligue', 'club'] as LevelKey[], canEdit: ['ligue', 'club'] as LevelKey[], canArchive: ['ligue', 'club'] as LevelKey[], canManage: ['ligue', 'club'] as LevelKey[] }
    : rolePermissions[activeRole];
  const rc = roleConfig[activeRole];

  // ── Data Loading ──────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const [clubsRes, liguesRes] = await Promise.all([
      supabase.from('clubs').select('*').order('name'),
      supabase.from('ligues').select('*').order('name'),
    ]);

    if (clubsRes.error) {
      toastError('Erreur chargement clubs : ' + clubsRes.error.message);
    } else if (clubsRes.data) {
      setClubs(clubsRes.data.map((r: any) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        ligue: r.ligue_name || '',
        ligueId: r.ligue_id || null,
        federation: r.federation || COUNTRY_PROFILE.federation.name,
        pays: r.pays || COUNTRY_PROFILE.name,
        status: (r.status || 'actif') as ClubStatus,
        members: r.members_count || 0,
        athletes: r.athletes_count || 0,
        coaches: r.coaches_count || 0,
        arbitres: r.arbitres_count || 0,
        phone: r.phone || '',
        email: r.email || '',
        address: r.address || '',
        president: r.president || '',
        founded: r.founded || '',
        logo_url: r.logo_url || null,
        disciplines: r.disciplines || [],
      })));
    }

    if (liguesRes.error) {
      toastError('Erreur chargement ligues : ' + liguesRes.error.message);
    } else if (liguesRes.data) {
      setLigues(liguesRes.data.map((r: any) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        federation: r.federation || COUNTRY_PROFILE.federation.name,
        pays: r.pays || COUNTRY_PROFILE.name,
        status: (r.status || 'actif') as ClubStatus,
        clubs: r.clubs_count || 0,
        members: r.members_count || 0,
        phone: r.phone || '',
        email: r.email || '',
        address: r.address || '',
        president: r.president || '',
        region: r.region || '',
        logo_url: r.logo_url || null,
      })));
    }

    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Reset pages on filter change
  useEffect(() => { setClubPage(1); setLiguePage(1); }, [search, statusFilter, ligueFilter]);

  // Real-time subscriptions
  useRealtimeSync('clubs', loadData);
  useRealtimeSync('ligues', loadData);

  // ── Filters ───────────────────────────────────────────────────────────────

  const filteredClubs = clubs.filter((c) => {
    const matchSearch = c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.code.toLowerCase().includes(search.toLowerCase()) ||
      c.president.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'tous' || c.status === statusFilter;
    const matchLigue = ligueFilter === 'tous' || c.ligue === ligueFilter;
    return matchSearch && matchStatus && matchLigue;
  });

  const filteredLigues = ligues.filter((l) => {
    const matchSearch = l.name.toLowerCase().includes(search.toLowerCase()) ||
      l.code.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'tous' || l.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const clubTotalPages = Math.ceil(filteredClubs.length / CLUBS_PAGE_SIZE);
  const ligueTotalPages = Math.ceil(filteredLigues.length / LIGUES_PAGE_SIZE);
  const paginatedClubs = filteredClubs.slice((clubPage - 1) * CLUBS_PAGE_SIZE, clubPage * CLUBS_PAGE_SIZE);
  const paginatedLigues = filteredLigues.slice((liguePage - 1) * LIGUES_PAGE_SIZE, liguePage * LIGUES_PAGE_SIZE);

  // ── KPIs ──────────────────────────────────────────────────────────────────

  const totalMembers = clubs.reduce((s, c) => s + c.members, 0);
  const totalAthletes = clubs.reduce((s, c) => s + c.athletes, 0);
  const totalCoaches = clubs.reduce((s, c) => s + c.coaches, 0);
  const activeClubs = clubs.filter((c) => c.status === 'actif').length;

  const toggleLigue = (id: string) => {
    setExpandedLigues((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // ── Archive handlers ──────────────────────────────────────────────────────

  const handleArchiveClub = async (club: ClubEntry) => {
    const supabase = createClient();
    const { error } = await supabase.from('clubs').update({ status: 'inactif' }).eq('id', club.id);
    if (error) toastError('Erreur : ' + error.message);
    else { toastSuccess(`${club.name} archivé.`); loadData(); }
  };

  const handleArchiveLigue = async (ligue: LigueEntry) => {
    const supabase = createClient();
    const { error } = await supabase.from('ligues').update({ status: 'inactif' }).eq('id', ligue.id);
    if (error) toastError('Erreur : ' + error.message);
    else { toastSuccess(`${ligue.name} archivée.`); loadData(); }
  };

  return (
    <div className="min-h-screen bg-navy-25" style={{ background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)' }}>
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 space-y-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm text-navy-400 mb-1">
              <Globe size={14} />
              <span>{COUNTRY_PROFILE.name}</span>
              <ChevronRight size={12} />
              <span className="text-navy-600 font-500">{COUNTRY_PROFILE.federation.name}</span>
            </div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Clubs & Ligues</h1>
            <p className="text-sm text-navy-500 mt-0.5">Gestion de la hiérarchie d'affiliation</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {perms.canCreate.includes('ligue') && (
              <button
                onClick={() => { setCreateLevel('ligue'); setShowCreateModal(true); }}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg border border-blue-300 bg-blue-50 text-blue-700 text-sm font-600 hover:bg-blue-100 transition-all"
              >
                <Plus size={15} /> <span className="hidden xs:inline">Nouvelle </span>Ligue
              </button>
            )}
            {perms.canCreate.includes('club') && (
              <button
                onClick={() => { setCreateLevel('club'); setShowCreateModal(true); }}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
              >
                <Plus size={15} /> <span className="hidden xs:inline">Nouveau </span>Club
              </button>
            )}
            <button
              onClick={loadData}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 bg-white text-navy-600 text-sm font-600 hover:bg-navy-50 transition-all"
              title="Actualiser"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={() => activeTab === 'clubs' ? exportClubsCSV(filteredClubs) : exportLiguesCSV(filteredLigues)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-sm font-600 hover:bg-emerald-100 transition-all active:scale-95"
              title="Exporter en CSV"
            >
              <Download size={14} />
              CSV
            </button>
          </div>
        </div>

        {/* ── Role Badge ── */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-600 text-navy-400 uppercase tracking-wider mr-1">Rôle :</span>
          <span className={`px-3 py-1.5 rounded-full text-xs font-600 border ${roleConfig[activeRole].bg} ${roleConfig[activeRole].color} ${roleConfig[activeRole].border}`}>
            {activeRole}
          </span>
          <span className="text-xs text-navy-400">{perms.canCreate.length ? `Créer : ${perms.canCreate.join(', ')}` : 'Lecture seule'}</span>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: 'Clubs actifs', value: activeClubs, icon: Building2, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Total ligues', value: ligues.length, icon: Globe, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Total membres', value: totalMembers.toLocaleString(), icon: Users, color: 'text-teal-600', bg: 'bg-teal-50' },
            { label: 'Athlètes', value: totalAthletes.toLocaleString(), icon: Award, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Entraîneurs', value: totalCoaches, icon: Shield, color: 'text-purple-600', bg: 'bg-purple-50' },
          ].map((kpi, i) => (
            <div key={`kpi-${i}`} className="bg-white rounded-xl border border-navy-100 p-4 flex items-center gap-3 card-shadow-sm">
              <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <p className="text-xl font-800 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs + Filters ── */}
        <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-navy-100">
            {/* Tabs */}
            <div className="flex gap-1 bg-navy-50 rounded-lg p-1 w-fit">
              {(['clubs', 'ligues'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-4 py-1.5 rounded-md text-sm font-600 transition-all duration-150 capitalize ${
                    activeTab === tab ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'
                  }`}
                >
                  {tab === 'clubs' ? `Clubs (${filteredClubs.length})` : `Ligues (${filteredLigues.length})`}
                </button>
              ))}
            </div>

            {/* Filters */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative w-full sm:w-auto">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 placeholder-navy-400 focus:outline-none focus:border-primary-400 w-full sm:w-44"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto">
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as ClubStatus | 'tous')}
                    className="appearance-none w-full pl-3 pr-7 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 focus:outline-none focus:border-primary-400 cursor-pointer"
                  >
                    <option value="tous">Tous statuts</option>
                    <option value="actif">Actif</option>
                    <option value="inactif">Inactif</option>
                    <option value="suspendu">Suspendu</option>
                  </select>
                  <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>

                {activeTab === 'clubs' && (
                  <div className="relative">
                    <select
                      value={ligueFilter}
                      onChange={(e) => setLigueFilter(e.target.value)}
                      className="appearance-none w-full pl-3 pr-7 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 focus:outline-none focus:border-primary-400 cursor-pointer"
                    >
                      <option value="tous">Toutes ligues</option>
                      {ligues.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                    </select>
                    <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                )}
              </div>

              <div className="flex gap-1 bg-navy-50 rounded-lg p-1 ml-auto sm:ml-0">
                <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><LayoutGrid size={14} /></button>
                <button onClick={() => setViewMode('list')} className={`p-1.5 rounded ${viewMode === 'list' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><List size={14} /></button>
              </div>
            </div>
          </div>

          {/* ── Content ── */}
          <div className="p-4">
            {loading ? (
              <div className="text-center py-16 text-navy-400">
                <Clock size={32} className="mx-auto mb-3 opacity-30 animate-spin" />
                <p className="text-sm">Chargement...</p>
              </div>
            ) : activeTab === 'clubs' ? (
              <>
                <div className="flex items-center gap-2 text-xs text-navy-400 mb-4 px-1">
                  <Globe size={12} />
                  <span>{COUNTRY_PROFILE.name}</span>
                  <ChevronRight size={10} />
                  <span>{COUNTRY_PROFILE.federation.name}</span>
                  <ChevronRight size={10} />
                  {ligueFilter !== 'tous' ? <span className="text-navy-600 font-600">{ligueFilter}</span> : <span>Toutes Ligues</span>}
                  <ChevronRight size={10} />
                  <span className="text-primary-600 font-600">Clubs</span>
                </div>

                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {paginatedClubs.map((club) => (
                      <ClubCard
                        key={club.id}
                        club={club}
                        perms={perms}
                        onView={() => setSelectedClub(club)}
                        onEdit={() => setSelectedClub(club)}
                        onArchive={() => handleArchiveClub(club)}
                        onManage={() => setManagedClub(club)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {paginatedClubs.map((club) => (
                      <ClubRow
                        key={club.id}
                        club={club}
                        perms={perms}
                        onView={() => setSelectedClub(club)}
                        onEdit={() => setSelectedClub(club)}
                        onArchive={() => handleArchiveClub(club)}
                        onManage={() => setManagedClub(club)}
                      />
                    ))}
                  </div>
                )}

                {filteredClubs.length === 0 && (
                  <div className="text-center py-16 text-navy-400">
                    <Building2 size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="font-500">Aucun club trouvé</p>
                    {perms.canCreate.includes('club') && clubs.length === 0 && (
                      <button
                        onClick={() => { setCreateLevel('club'); setShowCreateModal(true); }}
                        className="mt-4 flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all mx-auto"
                      >
                        <Plus size={15} /> Créer le premier club
                      </button>
                    )}
                  </div>
                )}

                {/* Clubs Pagination */}
                {clubTotalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between bg-white rounded-xl border border-navy-100 px-4 py-3">
                    <p className="text-xs text-navy-500">Page {clubPage} sur {clubTotalPages} — {filteredClubs.length} clubs</p>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setClubPage(p => Math.max(1, p - 1))} disabled={clubPage === 1}
                        className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                        <ChevronRight size={14} className="rotate-180" />
                      </button>
                      {Array.from({ length: Math.min(clubTotalPages, 5) }, (_, i) => {
                        const p = clubTotalPages <= 5 ? i + 1 : clubPage <= 3 ? i + 1 : clubPage >= clubTotalPages - 2 ? clubTotalPages - 4 + i : clubPage - 2 + i;
                        return (
                          <button key={p} onClick={() => setClubPage(p)}
                            className={`w-8 h-8 rounded-lg text-xs font-600 ${p === clubPage ? 'bg-primary-600 text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                            {p}
                          </button>
                        );
                      })}
                      <button onClick={() => setClubPage(p => Math.min(clubTotalPages, p + 1))} disabled={clubPage === clubTotalPages}
                        className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Ligues view */
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-navy-400 mb-4 px-1">
                  <Globe size={12} />
                  <span>{COUNTRY_PROFILE.name}</span>
                  <ChevronRight size={10} />
                  <span>{COUNTRY_PROFILE.federation.name}</span>
                  <ChevronRight size={10} />
                  <span className="text-blue-600 font-600">Ligues</span>
                </div>

                {paginatedLigues.map((ligue) => {
                  const ligueClubs = clubs.filter((c) => c.ligue === ligue.name);
                  const isExpanded = expandedLigues.has(ligue.id);
                  const sc = statusConfig[ligue.status];
                  const StatusIcon = sc.icon;

                  return (
                    <div key={ligue.id} className="border border-navy-100 rounded-xl overflow-hidden">
                      <div className="bg-gradient-to-r from-blue-50 to-white p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <button
                              onClick={() => toggleLigue(ligue.id)}
                              className="mt-0.5 p-1 rounded-md hover:bg-blue-100 text-blue-600 transition-colors shrink-0"
                            >
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-blue-100 bg-white flex items-center justify-center">
                              {ligue.logo_url
                                ? <img src={ligue.logo_url} alt={`Logo ${ligue.name}`} className="h-full w-full object-contain" />
                                : <Globe size={18} className="text-blue-500" />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-700 text-navy-800 text-base">{ligue.name}</h3>
                                <span className="text-xs font-500 text-navy-400 bg-navy-100 px-2 py-0.5 rounded-full">{ligue.code}</span>
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
                                  <StatusIcon size={10} /> {sc.label}
                                </span>
                              </div>
                              <p className="text-xs text-navy-500 mt-0.5">{ligue.region} · Président : {ligue.president}</p>
                              <div className="flex items-center gap-4 mt-2 text-xs text-navy-500 flex-wrap">
                                <span className="flex items-center gap-1"><Building2 size={11} /> {ligueClubs.length} clubs</span>
                                <span className="flex items-center gap-1"><Users size={11} /> {ligue.members.toLocaleString()} membres</span>
                                {ligue.phone && <span className="flex items-center gap-1"><Phone size={11} /> {ligue.phone}</span>}
                                {ligue.email && <span className="flex items-center gap-1"><Mail size={11} /> {ligue.email}</span>}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button onClick={() => setSelectedLigue(ligue)} className="p-1.5 rounded-lg hover:bg-blue-100 text-blue-600 transition-colors" title="Voir détails">
                              <Eye size={14} />
                            </button>
                            {perms.canEdit.includes('ligue') && (
                              <button onClick={() => setManagedLigue(ligue)} className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-600 transition-colors" title="Modifier">
                                <Pencil size={14} />
                              </button>
                            )}
                            {perms.canManage.includes('ligue') && (
                              <button onClick={() => setManagedLigue(ligue)} className="p-1.5 rounded-lg hover:bg-green-100 text-green-600 transition-colors" title="Gérer">
                                <Settings size={14} />
                              </button>
                            )}
                            {perms.canArchive.includes('ligue') && (
                              <button onClick={() => handleArchiveLigue(ligue)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 transition-colors" title="Archiver">
                                <Archive size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-navy-100 bg-white p-3">
                          {ligueClubs.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                              {ligueClubs.map((club) => (
                                <ClubCard
                                  key={club.id}
                                  club={club}
                                  perms={perms}
                                  compact
                                  onView={() => setSelectedClub(club)}
                                  onEdit={() => setSelectedClub(club)}
                                  onArchive={() => handleArchiveClub(club)}
                                  onManage={() => setManagedClub(club)}
                                />
                              ))}
                            </div>
                          ) : (
                            <p className="text-sm text-navy-400 text-center py-4">Aucun club dans cette ligue</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {filteredLigues.length === 0 && (
                  <div className="text-center py-16 text-navy-400">
                    <Globe size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="font-500">Aucune ligue trouvée</p>
                    {perms.canCreate.includes('ligue') && ligues.length === 0 && (
                      <button
                        onClick={() => { setCreateLevel('ligue'); setShowCreateModal(true); }}
                        className="mt-4 flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-600 hover:bg-blue-700 transition-all mx-auto"
                      >
                        <Plus size={15} /> Créer la première ligue
                      </button>
                    )}
                  </div>
                )}

                {/* Ligues Pagination */}
                {ligueTotalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between bg-white rounded-xl border border-navy-100 px-4 py-3">
                    <p className="text-xs text-navy-500">Page {liguePage} sur {ligueTotalPages} — {filteredLigues.length} ligues</p>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setLiguePage(p => Math.max(1, p - 1))} disabled={liguePage === 1}
                        className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                        <ChevronRight size={14} className="rotate-180" />
                      </button>
                      {Array.from({ length: Math.min(ligueTotalPages, 5) }, (_, i) => {
                        const p = ligueTotalPages <= 5 ? i + 1 : liguePage <= 3 ? i + 1 : liguePage >= ligueTotalPages - 2 ? ligueTotalPages - 4 + i : liguePage - 2 + i;
                        return (
                          <button key={p} onClick={() => setLiguePage(p)}
                            className={`w-8 h-8 rounded-lg text-xs font-600 ${p === liguePage ? 'bg-primary-600 text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                            {p}
                          </button>
                        );
                      })}
                      <button onClick={() => setLiguePage(p => Math.min(ligueTotalPages, p + 1))} disabled={liguePage === ligueTotalPages}
                        className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Permissions Info ── */}
        <div className={`rounded-xl border p-4 ${rc.bg} ${rc.border}`}>
          <div className="flex items-start gap-3">
            <Shield size={16} className={`mt-0.5 ${rc.color} shrink-0`} />
            <div>
              <p className={`text-sm font-600 ${rc.color}`}>Permissions — {activeRole}</p>
              <div className="flex flex-wrap gap-3 mt-1.5 text-xs text-navy-600">
                <span>Créer : {perms.canCreate.length ? perms.canCreate.join(', ') : 'Aucun'}</span>
                <span>·</span>
                <span>Modifier : {perms.canEdit.length ? perms.canEdit.join(', ') : 'Aucun'}</span>
                <span>·</span>
                <span>Gérer : {perms.canManage.length ? perms.canManage.join(', ') : 'Aucun'}</span>
                <span>·</span>
                <span>Archiver : {perms.canArchive.length ? perms.canArchive.join(', ') : 'Aucun'}</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ── Modals ── */}
      {selectedClub && (
        <ClubDetailModal
          club={selectedClub}
          perms={perms}
          onClose={() => setSelectedClub(null)}
          onManage={() => { setManagedClub(selectedClub); setSelectedClub(null); }}
        />
      )}

      {selectedLigue && (
        <LigueDetailModal
          ligue={selectedLigue}
          clubs={clubs.filter(c => c.ligue === selectedLigue.name)}
          perms={perms}
          onClose={() => setSelectedLigue(null)}
          onManage={() => { setManagedLigue(selectedLigue); setSelectedLigue(null); }}
        />
      )}

      {showCreateModal && (
        <CreateModal
          level={createLevel}
          ligues={ligues}
          onClose={() => setShowCreateModal(false)}
          onSaved={() => {
            const label = createLevel === 'club' ? 'Club' : 'Ligue';
            toastSuccess(`${label} créé(e) avec succès.`);
            loadData();
          }}
        />
      )}

      {managedClub && (
        <ManageClubModal
          club={managedClub}
          onClose={() => setManagedClub(null)}
          onSaved={() => { loadData(); }}
        />
      )}

      {managedLigue && (
        <ManageLigueModal
          ligue={managedLigue}
          onClose={() => setManagedLigue(null)}
          onSaved={() => { toastSuccess('Informations de la ligue enregistrées.'); loadData(); }}
        />
      )}
    </div>
  );
}

// ─── Club Card ────────────────────────────────────────────────────────────────

interface ClubCardProps {
  club: ClubEntry;
  perms: { canCreate: LevelKey[]; canEdit: LevelKey[]; canArchive: LevelKey[]; canManage: LevelKey[] };
  compact?: boolean;
  onView: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onManage: () => void;
}

function ClubCard({ club, perms, compact = false, onView, onEdit, onArchive, onManage }: ClubCardProps) {
  const sc = statusConfig[club.status];
  const StatusIcon = sc.icon;

  return (
    <div className="bg-white border border-navy-100 rounded-xl p-4 hover:border-primary-200 hover:shadow-md transition-all duration-200 group">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-navy-100 bg-primary-50 flex items-center justify-center">
            {club.logo_url
              ? <img src={club.logo_url} alt={`Logo ${club.name}`} className="h-full w-full object-contain" />
              : <Building2 size={16} className="text-primary-600" />}
          </div>
          <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-700 text-navy-800 text-sm leading-tight">{club.name}</h3>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
              <StatusIcon size={9} /> {sc.label}
            </span>
          </div>
          <p className="text-xs text-navy-400 mt-0.5">{club.code}{club.founded ? ` · Fondé ${club.founded}` : ''}</p>
        </div>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button onClick={onView} className="p-1.5 rounded-lg hover:bg-primary-50 text-primary-600 transition-colors" title="Voir">
            <Eye size={13} />
          </button>
          {perms.canEdit.includes('club') && (
            <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 transition-colors" title="Modifier">
              <Pencil size={13} />
            </button>
          )}
          {perms.canManage.includes('club') && (
            <button onClick={onManage} className="p-1.5 rounded-lg hover:bg-green-50 text-green-600 transition-colors" title="Gérer">
              <Settings size={13} />
            </button>
          )}
          {perms.canArchive.includes('club') && (
            <button onClick={onArchive} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 transition-colors" title="Archiver">
              <Archive size={13} />
            </button>
          )}
        </div>
      </div>

      {!compact && club.ligue && (
        <div className="flex items-center gap-1 text-xs text-navy-400 mb-3 flex-wrap">
          <Globe size={10} />
          <span>{club.pays}</span>
          <ChevronRight size={9} />
          <span>FTT</span>
          <ChevronRight size={9} />
          <span className="text-blue-600">{club.ligue}</span>
          <ChevronRight size={9} />
          <span className="text-primary-600 font-600">{club.name}</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 mb-3">
        {[
          { label: 'Membres', value: club.members, icon: Users },
          { label: 'Athlètes', value: club.athletes, icon: Award },
          { label: 'Coaches', value: club.coaches, icon: Shield },
        ].map((stat, i) => (
          <div key={`stat-${i}`} className="bg-navy-50 rounded-lg p-2 text-center">
            <p className="text-sm font-700 text-navy-800">{stat.value}</p>
            <p className="text-xs text-navy-400">{stat.label}</p>
          </div>
        ))}
      </div>

      {club.disciplines.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {club.disciplines.map((d) => (
            <span key={d} className={`text-xs px-2 py-0.5 rounded-full font-500 ${DISCIPLINE_COLORS[d] ?? 'bg-navy-100 text-navy-600'}`}>{d}</span>
          ))}
        </div>
      )}

      <div className="space-y-1 text-xs text-navy-500 border-t border-navy-50 pt-2">
        {club.phone && <div className="flex items-center gap-1.5"><Phone size={10} className="shrink-0" /><span className="truncate">{club.phone}</span></div>}
        {club.email && <div className="flex items-center gap-1.5"><Mail size={10} className="shrink-0" /><span className="truncate">{club.email}</span></div>}
        {!compact && club.address && <div className="flex items-center gap-1.5"><MapPin size={10} className="shrink-0" /><span className="truncate">{club.address}</span></div>}
      </div>
    </div>
  );
}

// ─── Club Row (list view) ─────────────────────────────────────────────────────

function ClubRow({ club, perms, onView, onEdit, onArchive, onManage }: ClubCardProps) {
  const sc = statusConfig[club.status];
  const StatusIcon = sc.icon;

  return (
    <div className="flex items-center gap-4 bg-white border border-navy-100 rounded-xl px-4 py-3 hover:border-primary-200 hover:shadow-sm transition-all group">
      <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
        {club.logo_url
          ? <img src={club.logo_url} alt={`Logo ${club.name}`} className="h-full w-full rounded-lg object-contain" />
          : <Building2 size={15} className="text-primary-600" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-600 text-navy-800 text-sm">{club.name}</span>
          <span className="text-xs text-navy-400">{club.code}</span>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
            <StatusIcon size={9} /> {sc.label}
          </span>
          {club.disciplines.map((d) => (
            <span key={d} className={`text-xs px-1.5 py-0.5 rounded-full font-500 ${DISCIPLINE_COLORS[d] ?? 'bg-navy-100 text-navy-600'}`}>{d}</span>
          ))}
        </div>
        <div className="flex items-center gap-3 mt-0.5 text-xs text-navy-400 flex-wrap">
          {club.ligue && <span className="flex items-center gap-1"><Globe size={10} />{club.ligue}</span>}
          <span className="flex items-center gap-1"><Users size={10} />{club.members} membres</span>
          {club.phone && <span className="flex items-center gap-1"><Phone size={10} />{club.phone}</span>}
        </div>
      </div>
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
        <button onClick={onView} className="p-1.5 rounded-lg hover:bg-primary-50 text-primary-600 transition-colors" title="Voir"><Eye size={13} /></button>
        {perms.canEdit.includes('club') && (
          <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 transition-colors" title="Modifier"><Pencil size={13} /></button>
        )}
        {perms.canManage.includes('club') && (
          <button onClick={onManage} className="p-1.5 rounded-lg hover:bg-green-50 text-green-600 transition-colors" title="Gérer"><Settings size={13} /></button>
        )}
        {perms.canArchive.includes('club') && (
          <button onClick={onArchive} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 transition-colors" title="Archiver"><Archive size={13} /></button>
        )}
      </div>
    </div>
  );
}

// ─── Club Detail Modal ────────────────────────────────────────────────────────

function ClubDetailModal({ club, perms, onClose, onManage }: {
  club: ClubEntry;
  perms: { canCreate: LevelKey[]; canEdit: LevelKey[]; canArchive: LevelKey[]; canManage: LevelKey[] };
  onClose: () => void;
  onManage: () => void;
}) {
  const sc = statusConfig[club.status];
  const StatusIcon = sc.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg card-shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-primary-600 to-primary-500 p-5 text-white">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-700">{club.name}</h2>
              <p className="text-primary-100 text-sm mt-0.5">{club.code}{club.ligue ? ` · ${club.ligue}` : ''}</p>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"><X size={18} /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] sm:max-h-[60vh] overflow-y-auto">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-600 ${sc.bg} ${sc.color}`}>
              <StatusIcon size={12} /> {sc.label}
            </span>
            {club.disciplines.map((d) => (
              <span key={d} className={`text-xs px-2 py-0.5 rounded-full font-500 ${DISCIPLINE_COLORS[d] ?? 'bg-navy-100 text-navy-600'}`}>{d}</span>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Membres', value: club.members, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
              { label: 'Athlètes', value: club.athletes, icon: Award, color: 'text-green-600', bg: 'bg-green-50' },
              { label: 'Coaches', value: club.coaches, icon: Shield, color: 'text-purple-600', bg: 'bg-purple-50' },
              { label: 'Arbitres', value: club.arbitres, icon: Hash, color: 'text-amber-600', bg: 'bg-amber-50' },
            ].map((s, i) => (
              <div key={`ms-${i}`} className={`${s.bg} rounded-xl p-3 text-center`}>
                <s.icon size={16} className={`${s.color} mx-auto mb-1`} />
                <p className="text-lg font-800 text-navy-800">{s.value}</p>
                <p className="text-xs text-navy-500">{s.label}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-700 text-navy-500 uppercase tracking-wider">Contact</p>
            <div className="space-y-2 text-sm text-navy-700">
              {club.phone && <div className="flex items-center gap-2"><Phone size={14} className="text-navy-400 shrink-0" />{club.phone}</div>}
              {club.email && <div className="flex items-center gap-2"><Mail size={14} className="text-navy-400 shrink-0" />{club.email}</div>}
              {club.address && <div className="flex items-start gap-2"><MapPin size={14} className="text-navy-400 shrink-0 mt-0.5" />{club.address}</div>}
            </div>
          </div>

          {club.president && (
            <div className="flex items-center gap-2 bg-navy-50 rounded-xl p-3">
              <Shield size={16} className="text-navy-500" />
              <div>
                <p className="text-xs text-navy-400">Président</p>
                <p className="text-sm font-600 text-navy-800">{club.president}</p>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-navy-100 p-4 flex items-center justify-end gap-2 flex-wrap">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Fermer</button>
          {perms.canManage.includes('club') && (
            <button onClick={onManage} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-green-50 text-green-700 border border-green-200 text-sm font-600 hover:bg-green-100 transition-colors">
              <Settings size={13} /> Gérer
            </button>
          )}
          {perms.canEdit.includes('club') && (
            <button onClick={onManage} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-sm font-600 hover:bg-amber-100 transition-colors">
              <Pencil size={13} /> Modifier
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Ligue Detail Modal ───────────────────────────────────────────────────────

function LigueDetailModal({ ligue, clubs, perms, onClose, onManage }: {
  ligue: LigueEntry;
  clubs: ClubEntry[];
  perms: { canCreate: LevelKey[]; canEdit: LevelKey[]; canArchive: LevelKey[]; canManage: LevelKey[] };
  onClose: () => void;
  onManage: () => void;
}) {
  const sc = statusConfig[ligue.status];
  const StatusIcon = sc.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg card-shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-blue-600 to-blue-500 p-5 text-white">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-700">{ligue.name}</h2>
              <p className="text-blue-100 text-sm mt-0.5">{ligue.code} · {ligue.region}</p>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"><X size={18} /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] sm:max-h-[60vh] overflow-y-auto">
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-600 ${sc.bg} ${sc.color}`}>
              <StatusIcon size={12} /> {sc.label}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Clubs', value: clubs.length, icon: Building2, color: 'text-primary-600', bg: 'bg-primary-50' },
              { label: 'Membres', value: ligue.members.toLocaleString(), icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
            ].map((s, i) => (
              <div key={`ls-${i}`} className={`${s.bg} rounded-xl p-4 text-center`}>
                <s.icon size={18} className={`${s.color} mx-auto mb-1`} />
                <p className="text-xl font-800 text-navy-800">{s.value}</p>
                <p className="text-xs text-navy-500">{s.label}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-700 text-navy-500 uppercase tracking-wider">Contact</p>
            <div className="space-y-2 text-sm text-navy-700">
              {ligue.phone && <div className="flex items-center gap-2"><Phone size={14} className="text-navy-400 shrink-0" />{ligue.phone}</div>}
              {ligue.email && <div className="flex items-center gap-2"><Mail size={14} className="text-navy-400 shrink-0" />{ligue.email}</div>}
              {ligue.address && <div className="flex items-start gap-2"><MapPin size={14} className="text-navy-400 shrink-0 mt-0.5" />{ligue.address}</div>}
            </div>
          </div>

          {ligue.president && (
            <div className="flex items-center gap-2 bg-navy-50 rounded-xl p-3">
              <Shield size={16} className="text-navy-500" />
              <div>
                <p className="text-xs text-navy-400">Président</p>
                <p className="text-sm font-600 text-navy-800">{ligue.president}</p>
              </div>
            </div>
          )}

          {clubs.length > 0 && (
            <div>
              <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-2">Clubs affiliés ({clubs.length})</p>
              <div className="space-y-1.5">
                {clubs.map((c) => {
                  const csc = statusConfig[c.status];
                  const CIcon = csc.icon;
                  return (
                    <div key={c.id} className="flex items-center justify-between bg-navy-50 rounded-lg px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center">
                          <Building2 size={14} className="text-primary-600" />
                        </div>
                        <div>
                          <p className="text-sm font-600 text-navy-800">{c.name}</p>
                          <p className="text-xs text-navy-400">{c.code} · {c.members} membres</p>
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${csc.bg} ${csc.color}`}>
                        <CIcon size={9} /> {csc.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-navy-100 p-4 flex items-center justify-end gap-2 flex-wrap">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Fermer</button>
          {perms.canManage.includes('ligue') && (
            <button onClick={onManage} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-green-50 text-green-700 border border-green-200 text-sm font-600 hover:bg-green-100 transition-colors">
              <Settings size={13} /> Gérer
            </button>
          )}
          {perms.canEdit.includes('ligue') && (
            <button onClick={onManage} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-600 text-white bg-blue-600 hover:bg-blue-700 transition-colors">
              <Pencil size={13} /> Modifier
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Create Modal ─────────────────────────────────────────────────────────────

function CreateModal({ level, ligues, onClose, onSaved }: {
  level: LevelKey;
  ligues: LigueEntry[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isClub = level === 'club';
  const { success: toastSuccess, error: toastError } = useToast();
  const [form, setForm] = useState({
    name: '',
    code: '',
    region: '',
    president: '',
    phone: '',
    email: '',
    address: '',
    ligueId: ligues[0]?.id ?? '',
    logo_url: '',
  });
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom est requis.';
    if (!form.code.trim()) errs.code = 'Le code est requis.';
    if (!form.logo_url.trim()) errs.logo_url = `Le logo est obligatoire pour créer un ${isClub ? 'club' : 'ligue'}.`;
    else if (!isValidOrganizationLogoUrl(form.logo_url.trim())) errs.logo_url = 'Saisissez une URL d’image HTTP ou HTTPS valide.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errs.email = 'Email invalide.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleCreate() {
    if (!validate()) return;
    setSaving(true);
    const supabase = createClient();

    let err;
    if (isClub) {
      const selectedLigue = ligues.find(l => l.id === form.ligueId);
      const { error: insertErr } = await supabase.from('clubs').insert({
        name: form.name.trim(),
        code: form.code.trim(),
        ligue_id: form.ligueId || null,
        ligue_name: selectedLigue?.name ?? '',
        president: form.president.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        status: 'actif',
        logo_url: form.logo_url.trim(),
      });
      err = insertErr;
    } else {
      const { error: insertErr } = await supabase.from('ligues').insert({
        name: form.name.trim(),
        code: form.code.trim(),
        region: form.region.trim(),
        president: form.president.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        status: 'actif',
        logo_url: form.logo_url.trim(),
      });
      err = insertErr;
    }

    setSaving(false);
    if (err) {
      toastError(err.message);
    } else {
      toastSuccess(isClub ? 'Club créé avec succès' : 'Ligue créée avec succès');
      onSaved();
      onClose();
    }
  }

  const inputClass = (field: string) =>
    `w-full px-3 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field]
        ? 'border-red-400 focus:border-red-400 focus:ring-red-100' :'border-navy-200 focus:border-primary-400 focus:ring-primary-100'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md card-shadow-lg overflow-hidden">
        <div className={`p-5 text-white ${isClub ? 'gradient-orange' : 'bg-gradient-to-r from-blue-600 to-blue-500'}`}>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-700">{isClub ? 'Nouveau Club' : 'Nouvelle Ligue'}</h2>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"><X size={18} /></button>
          </div>
        </div>
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom {isClub ? 'du club' : 'de la ligue'} *</label>
            <input type="text" value={form.name} onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFieldErrors(fe => ({ ...fe, name: '' })); }} placeholder={isClub ? 'Nom du club' : 'Nom de la ligue'} className={inputClass('name')} />
            {fieldErrors.name && <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>}
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Code *</label>
            <input type="text" value={form.code} onChange={e => { setForm(f => ({ ...f, code: e.target.value })); setFieldErrors(fe => ({ ...fe, code: '' })); }} placeholder="Ex: COT-009" className={inputClass('code')} />
            {fieldErrors.code && <p className="text-xs text-red-600 mt-1">{fieldErrors.code}</p>}
          </div>
          {isClub && ligues.length > 0 && (
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ligue</label>
              <div className="relative">
                <select
                  value={form.ligueId}
                  onChange={e => setForm(f => ({ ...f, ligueId: e.target.value }))}
                  className="w-full appearance-none px-3 pr-8 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:border-primary-400 text-navy-700 bg-white"
                >
                  <option value="">Aucune ligue</option>
                  {ligues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
            </div>
          )}
          {!isClub && (
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Région</label>
              <input type="text" list="ci-regions" value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="Région" className={inputClass('region')} />
            </div>
          )}
          <OrganizationLogoField
            entityType={isClub ? 'club' : 'ligue'}
              value={form.logo_url}
              onChange={value => {
                setForm(f => ({ ...f, logo_url: value }));
                setFieldErrors(fe => ({ ...fe, logo_url: '' }));
              }}
              required
              error={fieldErrors.logo_url}
              disabled={saving}
          />
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Président</label>
            <input type="text" value={form.president} onChange={e => setForm(f => ({ ...f, president: e.target.value }))} placeholder="Nom du président" className={inputClass('president')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
              <input type="text" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+225 XX XX XX XX XX" className={inputClass('phone')} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Email</label>
              <input type="email" value={form.email} onChange={e => { setForm(f => ({ ...f, email: e.target.value })); setFieldErrors(fe => ({ ...fe, email: '' })); }} placeholder="contact@..." className={inputClass('email')} />
              {fieldErrors.email && <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>}
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Adresse</label>
            <input type="text" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} placeholder="Adresse" className={inputClass('address')} />
          </div>
        </div>
        <div className="border-t border-navy-100 p-4 flex items-center justify-end gap-2">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors disabled:opacity-50">Annuler</button>
          <button onClick={handleCreate} disabled={saving} className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-600 text-white transition-all active:scale-95 disabled:opacity-60 ${isClub ? 'gradient-orange hover:opacity-90' : 'bg-blue-600 hover:bg-blue-700'}`}>
            {saving && <Clock size={13} className="animate-spin" />}
            Créer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Manage Club Modal ────────────────────────────────────────────────────────

function ManageClubModal({ club, onClose, onSaved }: { club: ClubEntry; onClose: () => void; onSaved?: () => void }) {
  const [activeSection, setActiveSection] = useState<'membres' | 'parametres'>('parametres');
  const { success: toastSuccess, error: toastError } = useToast();
  const [form, setForm] = useState({
    name: club.name,
    phone: club.phone,
    email: club.email,
    address: club.address,
    president: club.president,
    logo_url: club.logo_url || '',
  });
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom est requis.';
    if (form.logo_url.trim() && !isValidOrganizationLogoUrl(form.logo_url.trim())) errs.logo_url = 'Saisissez une URL d’image HTTP ou HTTPS valide.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errs.email = 'Email invalide.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSaveClub() {
    if (!validate()) return;
    setSaving(true);
    const supabase = createClient();
    const { error: err } = await supabase
      .from('clubs')
      .update({
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        president: form.president.trim(),
        logo_url: form.logo_url.trim() || null,
      })
      .eq('id', club.id);
    setSaving(false);
    if (err) {
      toastError(err.message);
    } else {
      toastSuccess('Modifications enregistrées avec succès.');
      onSaved?.();
    }
  }

  const inputClass = (field: string) =>
    `w-full px-3 py-2 text-sm border rounded-lg focus:outline-none transition-all text-navy-700 ${
      fieldErrors[field] ? 'border-red-400 focus:border-red-400' : 'border-navy-200 focus:border-green-400'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl card-shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-green-600 to-green-500 p-5 text-white">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Settings size={16} />
                <span className="text-sm font-600 text-green-100">Gestion du club</span>
              </div>
              <h2 className="text-lg font-700">{club.name}</h2>
              <p className="text-green-100 text-sm mt-0.5">{club.code}{club.ligue ? ` · ${club.ligue}` : ''}</p>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"><X size={18} /></button>
          </div>
        </div>

        <div className="flex border-b border-navy-100">
          {([
            { key: 'membres', label: 'Membres', icon: Users },
            { key: 'parametres', label: 'Paramètres', icon: Settings },
          ] as const).map((s) => (
            <button
              key={s.key}
              onClick={() => setActiveSection(s.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-600 border-b-2 transition-all ${
                activeSection === s.key ? 'border-green-500 text-green-700' : 'border-transparent text-navy-500 hover:text-navy-700'
              }`}
            >
              <s.icon size={14} /> <span className="hidden xs:inline">{s.label}</span>
            </button>
          ))}
        </div>

        <div className="p-5 max-h-[55vh] overflow-y-auto">
          {activeSection === 'membres' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Membres', value: club.members, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
                  { label: 'Athlètes', value: club.athletes, icon: Award, color: 'text-green-600', bg: 'bg-green-50' },
                  { label: 'Coaches', value: club.coaches, icon: Shield, color: 'text-purple-600', bg: 'bg-purple-50' },
                  { label: 'Arbitres', value: club.arbitres, icon: Hash, color: 'text-amber-600', bg: 'bg-amber-50' },
                ].map((m, i) => (
                  <div key={`mb-${i}`} className={`${m.bg} rounded-xl p-4 text-center`}>
                    <m.icon size={18} className={`${m.color} mx-auto mb-1`} />
                    <p className="text-xl font-800 text-navy-800">{m.value}</p>
                    <p className="text-xs text-navy-500">{m.label}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-navy-100 pt-4">
                <p className="text-xs text-navy-400 text-center">Gérez les membres depuis le module Athlètes</p>
              </div>
            </div>
          )}

          {activeSection === 'parametres' && (
            <div className="space-y-4">
              <p className="text-sm font-700 text-navy-700">Informations du club</p>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1">Nom du club *</label>
                  <input value={form.name} onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFieldErrors(fe => ({ ...fe, name: '' })); }} className={inputClass('name')} />
                  {fieldErrors.name && <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1">Téléphone</label>
                    <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} className={inputClass('phone')} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1">Email</label>
                    <input value={form.email} onChange={e => { setForm(f => ({ ...f, email: e.target.value })); setFieldErrors(fe => ({ ...fe, email: '' })); }} className={inputClass('email')} />
                    {fieldErrors.email && <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1">Adresse</label>
                  <input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} className={inputClass('address')} />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1">Président</label>
                  <input value={form.president} onChange={e => setForm(f => ({ ...f, president: e.target.value }))} className={inputClass('president')} />
                </div>
                <OrganizationLogoField
                  entityType="club"
                  value={form.logo_url}
                  onChange={value => {
                    setForm(f => ({ ...f, logo_url: value }));
                    setFieldErrors(fe => ({ ...fe, logo_url: '' }));
                  }}
                  error={fieldErrors.logo_url}
                  disabled={saving}
                />
              </div>
              <div className="border-t border-navy-100 pt-4 flex gap-2">
                <button onClick={onClose} disabled={saving} className="flex-1 py-2 rounded-lg text-sm font-600 text-navy-600 hover:bg-navy-50 border border-navy-200 transition-colors disabled:opacity-50">Annuler</button>
                <button onClick={handleSaveClub} disabled={saving} className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-600 text-white bg-green-600 hover:bg-green-700 transition-colors disabled:opacity-60">
                  {saving && <Clock size={13} className="animate-spin" />}
                  Enregistrer
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Manage Ligue Modal ───────────────────────────────────────────────────────

function ManageLigueModal({ ligue, onClose, onSaved }: { ligue: LigueEntry; onClose: () => void; onSaved?: () => void }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [form, setForm] = useState({
    name: ligue.name,
    region: ligue.region,
    phone: ligue.phone,
    email: ligue.email,
    address: ligue.address,
    president: ligue.president,
    logo_url: ligue.logo_url || '',
  });
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom est requis.';
    if (form.logo_url.trim() && !isValidOrganizationLogoUrl(form.logo_url.trim())) errs.logo_url = 'Saisissez une URL d’image HTTP ou HTTPS valide.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errs.email = 'Email invalide.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSaveLigue() {
    if (!validate()) return;
    setSaving(true);
    const supabase = createClient();
    const { error: err } = await supabase
      .from('ligues')
      .update({
        name: form.name.trim(),
        region: form.region.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        president: form.president.trim(),
        logo_url: form.logo_url.trim() || null,
      })
      .eq('id', ligue.id);
    setSaving(false);
    if (err) {
      toastError(err.message);
    } else {
      toastSuccess('Modifications enregistrées avec succès.');
      onSaved?.();
    }
  }

  const inputClass = (field: string) =>
    `w-full px-3 py-2 text-sm border rounded-lg focus:outline-none transition-all text-navy-700 ${
      fieldErrors[field] ? 'border-red-400 focus:border-red-400' : 'border-navy-200 focus:border-blue-400'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md card-shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-blue-700 to-blue-500 p-5 text-white">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Settings size={16} />
                <span className="text-sm font-600 text-blue-100">Modifier la ligue</span>
              </div>
              <h2 className="text-lg font-700">{ligue.name}</h2>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"><X size={18} /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-600 text-navy-500 mb-1">Nom de la ligue *</label>
            <input value={form.name} onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFieldErrors(fe => ({ ...fe, name: '' })); }} className={inputClass('name')} />
            {fieldErrors.name && <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>}
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-500 mb-1">Région</label>
            <input value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} className={inputClass('region')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-500 mb-1">Téléphone</label>
              <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} className={inputClass('phone')} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-500 mb-1">Email</label>
              <input value={form.email} onChange={e => { setForm(f => ({ ...f, email: e.target.value })); setFieldErrors(fe => ({ ...fe, email: '' })); }} className={inputClass('email')} />
              {fieldErrors.email && <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>}
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-500 mb-1">Président</label>
            <input value={form.president} onChange={e => setForm(f => ({ ...f, president: e.target.value }))} className={inputClass('president')} />
          </div>
          <OrganizationLogoField
            entityType="ligue"
            value={form.logo_url}
            onChange={value => {
              setForm(f => ({ ...f, logo_url: value }));
              setFieldErrors(fe => ({ ...fe, logo_url: '' }));
            }}
            error={fieldErrors.logo_url}
            disabled={saving}
          />
        </div>

        <div className="border-t border-navy-100 p-4 flex gap-2">
          <button onClick={onClose} disabled={saving} className="flex-1 py-2 rounded-lg text-sm font-600 text-navy-600 hover:bg-navy-50 border border-navy-200 transition-colors disabled:opacity-50">Annuler</button>
          <button onClick={handleSaveLigue} disabled={saving} className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-600 text-white bg-blue-600 hover:bg-blue-700 transition-colors disabled:opacity-60">
            {saving && <Clock size={13} className="animate-spin" />}
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}
