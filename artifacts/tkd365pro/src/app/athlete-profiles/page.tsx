'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Search, X, Filter, User, Building2, Trophy, ChevronDown, ChevronUp, Medal, Swords, Layers, Zap, Star, CheckCircle2, Clock, AlertCircle, XCircle, SlidersHorizontal, RotateCcw, Scale, Users, Hash } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type ApprovalStatus = 'approved' | 'pending' | 'rejected' | 'all';

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: AthleteStatus;
  age: number;
  gender: string;
  weight: string;
  category: string;
  coach: string;
  join_date: string;
  profile_photo_url?: string | null;
  national_ranking?: number | null;
  bio?: string | null;
}

interface CompetitionEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  category: string;
  result: string;
  rank_position: number | null;
}

interface Filters {
  search: string;
  club: string;
  belt: BeltId | '';
  approvalStatus: ApprovalStatus;
  hasCompHistory: boolean;
  gender: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const BELT_CONFIG: Record<BeltId, { label: string; bg: string; text: string; dot: string }> = {
  blanche:  { label: 'Blanche',  bg: 'bg-slate-100',  text: 'text-slate-700', dot: 'bg-white border border-slate-300' },
  jaune:    { label: 'Jaune',    bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'bg-yellow-400' },
  orange:   { label: 'Orange',   bg: 'bg-orange-100', text: 'text-orange-800', dot: 'bg-orange-500' },
  verte:    { label: 'Verte',    bg: 'bg-green-100',  text: 'text-green-800',  dot: 'bg-green-500' },
  bleue:    { label: 'Bleue',    bg: 'bg-blue-100',   text: 'text-blue-800',   dot: 'bg-blue-500' },
  rouge:    { label: 'Rouge',    bg: 'bg-red-100',    text: 'text-red-800',    dot: 'bg-red-500' },
  '1dan':   { label: '1er Dan',  bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '2dan':   { label: '2e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '3dan':   { label: '3e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '4dan':   { label: '4e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '5dan':   { label: '5e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '6dan':   { label: '6e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
};

const BELT_OPTIONS: BeltId[] = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];

const STATUS_CONFIG: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-50 border border-slate-200',  icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',   icon: AlertCircle },
};

// Simulate approval status based on athlete status for display purposes
function deriveApproval(athlete: Athlete): Exclude<ApprovalStatus, 'all'> {
  if (athlete.status === 'actif') return 'approved';
  if (athlete.status === 'suspendu') return 'rejected';
  return 'pending';
}

const APPROVAL_CONFIG: Record<Exclude<ApprovalStatus, 'all'>, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  approved: { label: 'Approuvé',  color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  pending:  { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200', icon: Clock },
  rejected: { label: 'Rejeté',    color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',   icon: XCircle },
};

const COMP_TYPE_CONFIG: Record<string, { icon: React.ReactNode; color: string }> = {
  Kyorugi: { icon: <Swords className="w-3 h-3" />, color: 'text-red-600 bg-red-50' },
  Poomsae: { icon: <Layers className="w-3 h-3" />, color: 'text-blue-600 bg-blue-50' },
  Casse:   { icon: <Zap className="w-3 h-3" />,   color: 'text-amber-600 bg-amber-50' },
};

// ─── Athlete Card ─────────────────────────────────────────────────────────────

function AthleteCard({ athlete, showApproval, showContact }: { athlete: Athlete; showApproval: boolean; showContact: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [entries, setEntries] = useState<CompetitionEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const supabase = createClient();

  const belt = BELT_CONFIG[athlete.belt] ?? BELT_CONFIG['blanche'];
  const approval = deriveApproval(athlete);
  const approvalCfg = APPROVAL_CONFIG[approval];
  const ApprovalIcon = approvalCfg.icon;
  const statusCfg = STATUS_CONFIG[athlete.status];
  const StatusIcon = statusCfg.icon;

  const loadHistory = useCallback(async () => {
    if (expanded) { setExpanded(false); return; }
    setExpanded(true);
    if (entries.length > 0) return;
    setLoadingEntries(true);
    try {
      const { data } = await supabase
        .from('athlete_competition_entries')
        .select('id, competition_name, competition_type, competition_date, category, result, rank_position')
        .eq('athlete_id', athlete.id)
        .order('competition_date', { ascending: false })
        .limit(8);
      setEntries((data as CompetitionEntry[]) || []);
    } finally {
      setLoadingEntries(false);
    }
  }, [athlete.id, entries.length, expanded, supabase]);

  const medals = entries.filter(e => e.rank_position && e.rank_position <= 3).length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
      <div className="p-5">
        <div className="flex items-start gap-3">
          {/* Avatar */}
          <div className="flex-shrink-0">
            {athlete.profile_photo_url ? (
              <img
                src={athlete.profile_photo_url}
                alt={`Photo de ${athlete.name}`}
                className="w-12 h-12 rounded-xl object-cover border-2 border-slate-100"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-500 to-secondary-600 flex items-center justify-center border-2 border-slate-100">
                <span className="text-white font-700 text-base">
                  {athlete.name.charAt(0).toUpperCase()}
                </span>
              </div>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-700 text-slate-900 text-sm leading-tight truncate">{athlete.name}</h3>
                {showContact && (
                  <div className="flex items-center gap-1 mt-0.5">
                    <Hash className="w-3 h-3 text-slate-400 flex-shrink-0" />
                    <span className="text-xs text-slate-400 font-500">{athlete.license_no}</span>
                  </div>
                )}
              </div>
              {athlete.national_ranking && (
                <div className="flex-shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200">
                  <Star className="w-3 h-3 text-amber-500" />
                  <span className="text-xs font-700 text-amber-700">#{athlete.national_ranking}</span>
                </div>
              )}
            </div>

            {/* Club */}
            <div className="flex items-center gap-1 mt-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              <span className="text-xs text-slate-500 truncate">{athlete.club || '—'}</span>
            </div>

            {/* Tags */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${belt.bg} ${belt.text}`}>
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${belt.dot}`} />
                {belt.label}
              </span>
              {showApproval && (
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${approvalCfg.bg} ${approvalCfg.color}`}>
                  <ApprovalIcon className="w-3 h-3" />
                  {approvalCfg.label}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-500 bg-slate-100 text-slate-600">
                {athlete.gender === 'F' ? '♀' : '♂'} {athlete.age} ans
              </span>
              {athlete.weight && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-500 bg-slate-100 text-slate-600">
                  <Scale className="w-3 h-3" />
                  {athlete.weight}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Stats row */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="text-center p-2 rounded-lg bg-slate-50">
            <div className="text-sm font-700 text-slate-800">{entries.length > 0 ? entries.length : '—'}</div>
            <div className="text-xs text-slate-500">Compétitions</div>
          </div>
          <div className="text-center p-2 rounded-lg bg-amber-50">
            <div className="text-sm font-700 text-amber-700">{medals > 0 ? medals : '—'}</div>
            <div className="text-xs text-slate-500">Médailles</div>
          </div>
          <div className="text-center p-2 rounded-lg bg-blue-50">
            <div className="text-sm font-700 text-blue-700">{athlete.category || '—'}</div>
            <div className="text-xs text-slate-500">Catégorie</div>
          </div>
        </div>

        {/* Expand button */}
        <button
          onClick={loadHistory}
          className="mt-3 w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-600 transition-colors"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {expanded ? 'Masquer l\'historique' : 'Historique compétitions'}
        </button>
      </div>

      {/* Competition History Panel */}
      {expanded && (
        <div className="border-t border-slate-100 bg-slate-50 px-5 py-4">
          <h4 className="text-xs font-700 text-slate-700 uppercase tracking-wide mb-3 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            Historique des compétitions
          </h4>
          {loadingEntries ? (
            <div className="flex items-center justify-center py-6">
              <div className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : entries.length === 0 ? (
            <div className="text-center py-4">
              <Trophy className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs text-slate-400">Aucune compétition enregistrée</p>
            </div>
          ) : (
            <div className="space-y-2">
              {entries.map((entry) => {
                const compType = COMP_TYPE_CONFIG[entry.competition_type] ?? { icon: <Trophy className="w-3 h-3" />, color: 'text-slate-600 bg-slate-50' };
                return (
                  <div key={entry.id} className="flex items-center gap-3 p-2.5 bg-white rounded-xl border border-slate-100">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${compType.color}`}>
                      {compType.icon}
                      {entry.competition_type}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-600 text-slate-800 truncate">{entry.competition_name}</p>
                      <p className="text-xs text-slate-400">{entry.competition_date ? new Date(entry.competition_date).toLocaleDateString('fr-FR') : '—'}</p>
                    </div>
                    {entry.rank_position && entry.rank_position <= 3 && (
                      <Medal className={`w-4 h-4 flex-shrink-0 ${entry.rank_position === 1 ? 'text-yellow-500' : entry.rank_position === 2 ? 'text-slate-400' : 'text-amber-600'}`} />
                    )}
                    {entry.result && (
                      <span className="text-xs font-600 text-slate-600 flex-shrink-0">{entry.result}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Filter Panel ─────────────────────────────────────────────────────────────

interface FilterPanelProps {
  filters: Filters;
  clubs: string[];
  onChange: (f: Filters) => void;
  onReset: () => void;
  activeCount: number;
  showApprovalFilter: boolean;
}

function FilterPanel({ filters, clubs, onChange, onReset, activeCount, showApprovalFilter }: FilterPanelProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-700 text-slate-800 flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-primary-500" />
          Filtres
          {activeCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-700">{activeCount}</span>
          )}
        </h3>
        {activeCount > 0 && (
          <button onClick={onReset} className="flex items-center gap-1 text-xs text-slate-500 hover:text-primary-600 transition-colors">
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser
          </button>
        )}
      </div>

      {/* Club */}
      <div>
        <label className="block text-xs font-600 text-slate-600 mb-1.5 uppercase tracking-wide">Club</label>
        <select
          value={filters.club}
          onChange={e => onChange({ ...filters, club: e.target.value })}
          className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
        >
          <option value="">Tous les clubs</option>
          {clubs.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* Belt */}
      <div>
        <label className="block text-xs font-600 text-slate-600 mb-1.5 uppercase tracking-wide">Niveau de ceinture</label>
        <select
          value={filters.belt}
          onChange={e => onChange({ ...filters, belt: e.target.value as BeltId | '' })}
          className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
        >
          <option value="">Toutes les ceintures</option>
          {BELT_OPTIONS.map(b => (
            <option key={b} value={b}>{BELT_CONFIG[b].label}</option>
          ))}
        </select>
      </div>

      {/* Approval Status — only for authorized roles */}
      {showApprovalFilter && (
        <div>
          <label className="block text-xs font-600 text-slate-600 mb-1.5 uppercase tracking-wide">Statut d'approbation</label>
          <div className="space-y-1.5">
            {(['all', 'approved', 'pending', 'rejected'] as ApprovalStatus[]).map(s => {
              const cfg = s === 'all' ? null : APPROVAL_CONFIG[s];
              const Icon = cfg ? cfg.icon : Users;
              return (
                <button
                  key={s}
                  onClick={() => onChange({ ...filters, approvalStatus: s })}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-600 transition-colors border ${
                    filters.approvalStatus === s
                      ? 'bg-primary-50 border-primary-300 text-primary-700' :'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {s === 'all' ? 'Tous les statuts' : cfg?.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Competition History */}
      <div>
        <label className="block text-xs font-600 text-slate-600 mb-1.5 uppercase tracking-wide">Historique compétitions</label>
        <button
          onClick={() => onChange({ ...filters, hasCompHistory: !filters.hasCompHistory })}
          className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-600 transition-colors border ${
            filters.hasCompHistory
              ? 'bg-amber-50 border-amber-300 text-amber-700' :'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Trophy className="w-3.5 h-3.5" />
          Avec historique seulement
        </button>
      </div>

      {/* Gender */}
      <div>
        <label className="block text-xs font-600 text-slate-600 mb-1.5 uppercase tracking-wide">Genre</label>
        <div className="flex gap-2">
          {[{ v: '', l: 'Tous' }, { v: 'H', l: 'Hommes' }, { v: 'F', l: 'Femmes' }].map(g => (
            <button
              key={g.v}
              onClick={() => onChange({ ...filters, gender: g.v })}
              className={`flex-1 py-2 rounded-xl text-xs font-600 transition-colors border ${
                filters.gender === g.v
                  ? 'bg-primary-50 border-primary-300 text-primary-700' :'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {g.l}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Default Filters ──────────────────────────────────────────────────────────

const DEFAULT_FILTERS: Filters = {
  search: '',
  club: '',
  belt: '',
  approvalStatus: 'all',
  hasCompHistory: false,
  gender: '',
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteProfilesPage() {
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [athleteIds, setAthleteIds] = useState<Set<string>>(new Set());
  const [clubs, setClubs] = useState<string[]>([]);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();
  const searchRef = useRef<HTMLInputElement>(null);

  // Role-based permissions
  const { profile } = useAuth();
  const perms = getPermissions(profile?.role, profile?.isSuperAdmin ?? false);
  const showApproval = perms.showAthleteApprovalStatus;
  const showContact = perms.showAthleteContactInfo;
  const showApprovalFilter = perms.canApproveAthletes;

  // Fetch athletes
  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('athletes')
        .select('id, name, license_no, club, ligue, belt, status, age, gender, weight, category, coach, join_date, profile_photo_url, national_ranking, bio')
        .order('name', { ascending: true });

      if (filters.club) query = query.eq('club', filters.club);
      if (filters.belt) query = query.eq('belt', filters.belt);
      if (filters.gender) query = query.eq('gender', filters.gender);

      // Approval status maps to athlete status
      if (filters.approvalStatus === 'approved') query = query.eq('status', 'actif');
      else if (filters.approvalStatus === 'pending') query = query.eq('status', 'inactif');
      else if (filters.approvalStatus === 'rejected') query = query.eq('status', 'suspendu');

      if (filters.search) {
        query = query.or(`name.ilike.%${filters.search}%,license_no.ilike.%${filters.search}%,club.ilike.%${filters.search}%`);
      }

      const { data, error } = await query.limit(100);
      if (error) throw error;

      const list = (data as Athlete[]) || [];
      setAthletes(list);

      // Extract unique clubs for filter
      const uniqueClubs = Array.from(new Set(list.map(a => a.club).filter(Boolean))).sort();
      if (uniqueClubs.length > 0) setClubs(uniqueClubs);

      // If hasCompHistory filter, fetch IDs with entries
      if (filters.hasCompHistory && list.length > 0) {
        const ids = list.map(a => a.id);
        const { data: entryData } = await supabase
          .from('athlete_competition_entries')
          .select('athlete_id')
          .in('athlete_id', ids);
        const withHistory = new Set<string>(((entryData as { athlete_id: string }[] | null) || []).map((e) => e.athlete_id));
        setAthleteIds(withHistory);
      } else {
        setAthleteIds(new Set());
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de chargement';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, supabase, showToast]);

  useEffect(() => {
    fetchAthletes();
  }, [fetchAthletes]);

  // Fetch all clubs on mount for filter dropdown
  useEffect(() => {
    const loadClubs = async () => {
      const { data } = await supabase
        .from('athletes')
        .select('club')
        .not('club', 'is', null)
        .order('club');
      if (data) {
        const unique = Array.from(new Set(data.map((r: { club: string }) => r.club).filter(Boolean))).sort() as string[];
        setClubs(unique);
      }
    };
    loadClubs();
  }, [supabase]);

  const displayedAthletes = filters.hasCompHistory
    ? athletes.filter(a => athleteIds.has(a.id))
    : athletes;

  const activeFilterCount = [
    filters.club !== '',
    filters.belt !== '',
    filters.approvalStatus !== 'all',
    filters.hasCompHistory,
    filters.gender !== '',
  ].filter(Boolean).length;

  const handleReset = () => setFilters(DEFAULT_FILTERS);

  // KPI counts
  const approvedCount = athletes.filter(a => a.status === 'actif').length;
  const pendingCount = athletes.filter(a => a.status === 'inactif').length;
  const rejectedCount = athletes.filter(a => a.status === 'suspendu').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-800 text-slate-900">Profils des Athlètes</h1>
          <p className="text-sm text-slate-500 mt-1">Recherchez et filtrez les profils par club, ceinture, historique et statut d'approbation</p>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">
              <Users className="w-4.5 h-4.5 text-slate-600" />
            </div>
            <div>
              <div className="text-xl font-800 text-slate-900">{athletes.length}</div>
              <div className="text-xs text-slate-500">Total athlètes</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
              <CheckCircle2 className="w-4.5 h-4.5 text-green-600" />
            </div>
            <div>
              <div className="text-xl font-800 text-green-700">{approvedCount}</div>
              <div className="text-xs text-slate-500">Approuvés</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
              <Clock className="w-4.5 h-4.5 text-amber-600" />
            </div>
            <div>
              <div className="text-xl font-800 text-amber-700">{pendingCount}</div>
              <div className="text-xs text-slate-500">En attente</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-100 flex items-center justify-center flex-shrink-0">
              <XCircle className="w-4.5 h-4.5 text-red-600" />
            </div>
            <div>
              <div className="text-xl font-800 text-red-700">{rejectedCount}</div>
              <div className="text-xs text-slate-500">Rejetés</div>
            </div>
          </div>
        </div>

        {/* Search + Filter Toggle */}
        <div className="flex gap-3 mb-6">
          <div className="flex-1 relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              ref={searchRef}
              type="text"
              placeholder="Rechercher par nom, licence, club…"
              value={filters.search}
              onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
            {filters.search && (
              <button
                onClick={() => setFilters(f => ({ ...f, search: '' }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={() => setFiltersOpen(o => !o)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-colors ${
              filtersOpen || activeFilterCount > 0
                ? 'bg-primary-50 border-primary-300 text-primary-700' :'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-4 h-4" />
            Filtres
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-primary-500 text-white text-xs font-700">{activeFilterCount}</span>
            )}
          </button>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Filter Panel — sidebar on desktop, collapsible on mobile */}
          <div className={`${filtersOpen ? 'block' : 'hidden'} lg:block w-full lg:w-64 flex-shrink-0`}>
            <FilterPanel
              filters={filters}
              clubs={clubs}
              onChange={setFilters}
              onReset={handleReset}
              activeCount={activeFilterCount}
              showApprovalFilter={showApprovalFilter}
            />
          </div>

          {/* Results */}
          <div className="flex-1 min-w-0">
            {/* Results count */}
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm text-slate-500">
                <span className="font-700 text-slate-800">{displayedAthletes.length}</span> athlète{displayedAthletes.length !== 1 ? 's' : ''} trouvé{displayedAthletes.length !== 1 ? 's' : ''}
              </p>
              {activeFilterCount > 0 && (
                <button onClick={handleReset} className="text-xs text-primary-600 hover:text-primary-700 font-600 flex items-center gap-1">
                  <RotateCcw className="w-3.5 h-3.5" />
                  Effacer les filtres
                </button>
              )}
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse">
                    <div className="flex gap-3">
                      <div className="w-12 h-12 rounded-xl bg-slate-200 flex-shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 bg-slate-200 rounded w-3/4" />
                        <div className="h-3 bg-slate-100 rounded w-1/2" />
                        <div className="flex gap-1.5">
                          <div className="h-5 bg-slate-100 rounded-full w-16" />
                          <div className="h-5 bg-slate-100 rounded-full w-20" />
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {[0,1,2].map(j => <div key={j} className="h-12 bg-slate-100 rounded-lg" />)}
                    </div>
                  </div>
                ))}
              </div>
            ) : displayedAthletes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
                  <User className="w-8 h-8 text-slate-400" />
                </div>
                <h3 className="text-base font-700 text-slate-700 mb-1">Aucun athlète trouvé</h3>
                <p className="text-sm text-slate-400 max-w-xs">Essayez de modifier vos critères de recherche ou de réinitialiser les filtres.</p>
                {activeFilterCount > 0 && (
                  <button onClick={handleReset} className="mt-4 px-4 py-2 rounded-xl bg-primary-50 text-primary-700 text-sm font-600 hover:bg-primary-100 transition-colors">
                    Réinitialiser les filtres
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {displayedAthletes.map(athlete => (
                  <AthleteCard
                    key={athlete.id}
                    athlete={athlete}
                    showApproval={showApproval}
                    showContact={showContact}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
