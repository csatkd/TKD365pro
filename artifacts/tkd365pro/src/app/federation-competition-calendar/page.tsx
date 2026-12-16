'use client';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import {
  ChevronLeft, ChevronRight, Calendar, MapPin, Trophy, Users, Swords, Star, Zap,
  Clock, RefreshCw, Loader2, X, ArrowRight, LayoutGrid, List, Filter,
  ClipboardList, BarChart2, Settings, CheckCircle2, AlertCircle, Circle
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée' | 'annulée';
type FilterType = 'all' | CompType;
type ViewMode = 'month' | 'list';

interface Competition {
  id: string;
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  capacity: number;
  athlete_limit: number | null;
  registration_deadline: string;
  organizer: string;
  organizer_level: string;
  level: string;
  published: boolean;
  participants_count: number;
  entry_fee: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const COMP_TYPE_CONFIG: Record<CompType, {
  label: string; color: string; bg: string; border: string; dot: string;
  icon: React.ReactNode; staffLinks: { label: string; href: string; icon: React.ReactNode }[];
}> = {
  Kyorugi: {
    label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-500',
    icon: <Swords className="w-3.5 h-3.5" />,
    staffLinks: [
      { label: 'Planification Tatamis', href: '/tatami-scheduling', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
      { label: 'Inscriptions Kyorugi', href: '/kyorugi-registration-hub', icon: <ClipboardList className="w-3.5 h-3.5" /> },
      { label: 'Appariements', href: '/kyorugi-match-pairings', icon: <BarChart2 className="w-3.5 h-3.5" /> },
      { label: 'Planificateur Staff', href: '/federation-staff-scheduler', icon: <Settings className="w-3.5 h-3.5" /> },
    ],
  },
  Poomsae: {
    label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', dot: 'bg-violet-500',
    icon: <Star className="w-3.5 h-3.5" />,
    staffLinks: [
      { label: 'Inscriptions Poomsae', href: '/poomsae-registration-management', icon: <ClipboardList className="w-3.5 h-3.5" /> },
      { label: 'Appariements Poomsae', href: '/poomsae-casse-match-pairings', icon: <BarChart2 className="w-3.5 h-3.5" /> },
      { label: 'Planification Tatamis', href: '/tatami-scheduling', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
      { label: 'Planificateur Staff', href: '/federation-staff-scheduler', icon: <Settings className="w-3.5 h-3.5" /> },
    ],
  },
  Casse: {
    label: 'Casse', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500',
    icon: <Zap className="w-3.5 h-3.5" />,
    staffLinks: [
      { label: 'Inscriptions Casse', href: '/casse-registration-management', icon: <ClipboardList className="w-3.5 h-3.5" /> },
      { label: 'Appariements Casse', href: '/poomsae-casse-match-pairings', icon: <BarChart2 className="w-3.5 h-3.5" /> },
      { label: 'Planification Tatamis', href: '/tatami-scheduling', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
      { label: 'Planificateur Staff', href: '/federation-staff-scheduler', icon: <Settings className="w-3.5 h-3.5" /> },
    ],
  },
};

const STATUS_CONFIG: Record<CompStatus, { label: string; color: string; icon: React.ReactNode }> = {
  'à venir':  { label: 'À venir',  color: 'text-blue-700 bg-blue-50 border-blue-200',     icon: <Circle className="w-3 h-3" /> },
  'en cours': { label: 'En cours', color: 'text-emerald-700 bg-emerald-50 border-emerald-200', icon: <CheckCircle2 className="w-3 h-3" /> },
  'terminée': { label: 'Terminée', color: 'text-slate-600 bg-slate-100 border-slate-200',  icon: <CheckCircle2 className="w-3 h-3" /> },
  'annulée':  { label: 'Annulée',  color: 'text-red-600 bg-red-50 border-red-200',         icon: <AlertCircle className="w-3 h-3" /> },
};

const MONTHS_FR = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const DAYS_FR = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number) {
  const day = new Date(year, month, 1).getDay();
  return day === 0 ? 6 : day - 1; // Monday-based
}

function formatDateFR(dateStr: string): string {
  let d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getParticipantFill(count: number, limit: number | null): { pct: number; color: string } {
  if (!limit || limit === 0) return { pct: 0, color: 'bg-slate-300' };
  const pct = Math.min(100, Math.round((count / limit) * 100));
  const color = pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500';
  return { pct, color };
}

// ─── Competition Pill ─────────────────────────────────────────────────────────

function CompPill({ comp, onClick }: { comp: Competition; onClick: (e: React.MouseEvent) => void }) {
  const cfg = COMP_TYPE_CONFIG[comp.comp_type];
  return (
    <button
      onClick={onClick}
      className={`w-full text-left text-xs px-1.5 py-0.5 rounded truncate border ${cfg.bg} ${cfg.color} ${cfg.border} hover:opacity-80 transition-opacity flex items-center gap-1`}
    >
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${cfg.dot} shrink-0`} />
      <span className="truncate">{comp.name}</span>
    </button>
  );
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────

function CompModal({ comp, onClose }: { comp: Competition; onClose: () => void }) {
  const typeCfg = COMP_TYPE_CONFIG[comp.comp_type];
  const statusCfg = STATUS_CONFIG[comp.status] ?? STATUS_CONFIG['à venir'];
  const fill = getParticipantFill(comp.participants_count, comp.athlete_limit);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-6 py-4 border-b ${typeCfg.bg} ${typeCfg.border}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${typeCfg.bg} ${typeCfg.color} ${typeCfg.border}`}>
                  {typeCfg.icon} {typeCfg.label}
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${statusCfg.color}`}>
                  {statusCfg.icon} {statusCfg.label}
                </span>
              </div>
              <h3 className="text-lg font-bold text-gray-900 leading-tight">{comp.name}</h3>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 mt-0.5 shrink-0">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-4">
          {/* Info grid */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex items-start gap-2 text-gray-600">
              <Calendar className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-gray-800">{formatDateFR(comp.date_start)}</div>
                {comp.date_end && comp.date_end !== comp.date_start && (
                  <div className="text-xs text-gray-500">au {formatDateFR(comp.date_end)}</div>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2 text-gray-600">
              <MapPin className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-gray-800">{comp.city || comp.location}</div>
                {comp.city && comp.location && comp.city !== comp.location && (
                  <div className="text-xs text-gray-500">{comp.location}</div>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2 text-gray-600">
              <Trophy className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-gray-800">{comp.level}</div>
                <div className="text-xs text-gray-500">{comp.organizer_level}</div>
              </div>
            </div>
            <div className="flex items-start gap-2 text-gray-600">
              <Clock className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-gray-800">Clôture inscriptions</div>
                <div className="text-xs text-gray-500">{comp.registration_deadline ? formatDateFR(comp.registration_deadline) : '—'}</div>
              </div>
            </div>
          </div>

          {/* Participants */}
          <div className="bg-slate-50 rounded-xl p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                <Users className="w-4 h-4 text-gray-400" />
                Participants
              </div>
              <span className="text-sm font-bold text-gray-900">
                {comp.participants_count}
                {comp.athlete_limit ? <span className="text-gray-400 font-normal"> / {comp.athlete_limit}</span> : ''}
              </span>
            </div>
            {comp.athlete_limit ? (
              <div className="w-full bg-slate-200 rounded-full h-2">
                <div
                  className={`h-2 rounded-full transition-all ${fill.color}`}
                  style={{ width: `${fill.pct}%` }}
                />
              </div>
            ) : (
              <div className="text-xs text-gray-400">Pas de limite définie</div>
            )}
            {comp.athlete_limit && (
              <div className="text-xs text-gray-500 mt-1">{fill.pct}% de remplissage</div>
            )}
          </div>

          {/* Staff Dashboard Links */}
          <div>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
              Tableaux de bord Staff
            </div>
            <div className="grid grid-cols-2 gap-2">
              {typeCfg.staffLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors text-xs font-medium text-gray-700"
                >
                  <span className="text-gray-400">{link.icon}</span>
                  {link.label}
                </Link>
              ))}
            </div>
          </div>

          {/* Global staff links */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
            <Link
              href={`/staff-registration-review`}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#1a3a5c] text-white text-xs font-semibold hover:bg-[#15304d] transition-colors"
            >
              <ClipboardList className="w-3.5 h-3.5" /> Revue Inscriptions
            </Link>
            <Link
              href={`/staff-results-recorder`}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#1a3a5c] text-[#1a3a5c] text-xs font-semibold hover:bg-[#1a3a5c]/5 transition-colors"
            >
              <BarChart2 className="w-3.5 h-3.5" /> Résultats & Scores
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, color }: { label: string; value: number | string; sub?: string; color: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-col gap-0.5">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs font-medium text-gray-700">{label}</div>
      {sub && <div className="text-xs text-gray-400">{sub}</div>}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationCompetitionCalendarPage() {
  const supabase = createClient();
  const today = new Date();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from('competitions')
        .select('*')
        .order('date_start', { ascending: true });

      if (err) throw err;

      const enriched = (data ?? []).map((c: Competition) => ({
        ...c,
        participants_count: c.participants_count ?? 0,
      }));
      setCompetitions(enriched);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
      // Fallback mock data
      setCompetitions([
        { id: '1', name: 'Championnat Régional Kyorugi', comp_type: 'Kyorugi', status: 'à venir', date_start: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-12`, date_end: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-13`, location: 'Salle Omnisports', city: 'Dakar', capacity: 200, athlete_limit: 150, registration_deadline: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-05`, organizer: 'Fédération Nationale', organizer_level: 'Fédération', level: 'Régional', published: true, participants_count: 87, entry_fee: 5000 },
        { id: '2', name: 'Open Poomsae National', comp_type: 'Poomsae', status: 'à venir', date_start: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-18`, date_end: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-19`, location: 'Palais des Sports', city: 'Abidjan', capacity: 300, athlete_limit: 200, registration_deadline: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-10`, organizer: 'Ligue Nationale', organizer_level: 'Ligue', level: 'National', published: true, participants_count: 143, entry_fee: 7500 },
        { id: '3', name: 'Tournoi Casse Interclubs', comp_type: 'Casse', status: 'en cours', date_start: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`, date_end: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`, location: 'Gymnase Municipal', city: 'Lomé', capacity: 100, athlete_limit: 80, registration_deadline: `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-01`, organizer: 'Club TKD Lomé', organizer_level: 'Club', level: 'Régional', published: true, participants_count: 72, entry_fee: 3000 },
        { id: '4', name: 'Championnat National Kyorugi', comp_type: 'Kyorugi', status: 'à venir', date_start: `${today.getFullYear()}-${String(today.getMonth()+2 > 11 ? today.getMonth()-10 : today.getMonth()+2).padStart(2,'0')}-08`, date_end: `${today.getFullYear()}-${String(today.getMonth()+2 > 11 ? today.getMonth()-10 : today.getMonth()+2).padStart(2,'0')}-10`, location: 'Stade National', city: 'Bamako', capacity: 500, athlete_limit: 400, registration_deadline: `${today.getFullYear()}-${String(today.getMonth()+2 > 11 ? today.getMonth()-10 : today.getMonth()+2).padStart(2,'0')}-01`, organizer: 'Fédération Nationale', organizer_level: 'Fédération', level: 'National', published: true, participants_count: 210, entry_fee: 10000 },
        { id: '5', name: 'Coupe Poomsae Jeunes', comp_type: 'Poomsae', status: 'terminée', date_start: `${today.getFullYear()}-${String(today.getMonth()).padStart(2,'0')}-15`, date_end: `${today.getFullYear()}-${String(today.getMonth()).padStart(2,'0')}-15`, location: 'Salle des Fêtes', city: 'Cotonou', capacity: 150, athlete_limit: 120, registration_deadline: `${today.getFullYear()}-${String(today.getMonth()).padStart(2,'0')}-08`, organizer: 'Ligue Régionale', organizer_level: 'Ligue', level: 'Régional', published: true, participants_count: 98, entry_fee: 4000 },
      ]);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  // ── Filtered competitions ──────────────────────────────────────────────────

  const filtered = useMemo(() => {
    if (filterType === 'all') return competitions;
    return competitions.filter((c) => c.comp_type === filterType);
  }, [competitions, filterType]);

  // ── Competitions by date ───────────────────────────────────────────────────

  const compsByDate = useMemo(() => {
    const map: Record<string, Competition[]> = {};
    filtered.forEach((c) => {
      const start = new Date(c.date_start + 'T00:00:00');
      const end = new Date((c.date_end || c.date_start) + 'T00:00:00');
      const cur = new Date(start);
      while (cur <= end) {
        const key = toYMD(cur);
        if (!map[key]) map[key] = [];
        if (!map[key].find((x) => x.id === c.id)) map[key].push(c);
        cur.setDate(cur.getDate() + 1);
      }
    });
    return map;
  }, [filtered]);

  // ── Month competitions (for list view) ────────────────────────────────────

  const monthComps = useMemo(() => {
    return filtered.filter((c) => {
      const start = new Date(c.date_start + 'T00:00:00');
      const end = new Date((c.date_end || c.date_start) + 'T00:00:00');
      const monthStart = new Date(currentYear, currentMonth, 1);
      const monthEnd = new Date(currentYear, currentMonth + 1, 0);
      return start <= monthEnd && end >= monthStart;
    });
  }, [filtered, currentYear, currentMonth]);

  // ── KPIs ──────────────────────────────────────────────────────────────────

  const kpis = useMemo(() => {
    const total = filtered.length;
    const upcoming = filtered.filter((c) => c.status === 'à venir').length;
    const ongoing = filtered.filter((c) => c.status === 'en cours').length;
    const totalParticipants = filtered.reduce((s, c) => s + (c.participants_count ?? 0), 0);
    return { total, upcoming, ongoing, totalParticipants };
  }, [filtered]);

  // ── Navigation ────────────────────────────────────────────────────────────

  function prevMonth() {
    if (currentMonth === 0) { setCurrentMonth(11); setCurrentYear((y) => y - 1); }
    else setCurrentMonth((m) => m - 1);
  }
  function nextMonth() {
    if (currentMonth === 11) { setCurrentMonth(0); setCurrentYear((y) => y + 1); }
    else setCurrentMonth((m) => m + 1);
  }
  function goToday() { setCurrentYear(today.getFullYear()); setCurrentMonth(today.getMonth()); }

  // ── Calendar grid ─────────────────────────────────────────────────────────

  const calendarDays = useMemo(() => {
    const daysInMonth = getDaysInMonth(currentYear, currentMonth);
    const firstDay = getFirstDayOfMonth(currentYear, currentMonth);
    const days: Array<{ date: Date | null; ymd: string | null }> = [];
    for (let i = 0; i < firstDay; i++) days.push({ date: null, ymd: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(currentYear, currentMonth, d);
      days.push({ date, ymd: toYMD(date) });
    }
    return days;
  }, [currentYear, currentMonth]);

  const todayYMD = toYMD(today);

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Calendar className="w-6 h-6 text-[#1a3a5c]" />
              Calendrier Fédéral des Compétitions
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Vue mensuelle — Kyorugi, Poomsae & Casse · Badges statut · Compteurs participants · Liens Staff
            </p>
          </div>
          <button
            onClick={fetchCompetitions}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-gray-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard label="Total compétitions" value={kpis.total} color="text-[#1a3a5c]" />
          <KpiCard label="À venir" value={kpis.upcoming} color="text-blue-600" />
          <KpiCard label="En cours" value={kpis.ongoing} color="text-emerald-600" />
          <KpiCard label="Participants inscrits" value={kpis.totalParticipants.toLocaleString('fr-FR')} color="text-violet-600" />
        </div>

        {/* ── Toolbar ── */}
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3">
          {/* Month nav */}
          <div className="flex items-center gap-2">
            <button onClick={prevMonth} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors">
              <ChevronLeft className="w-4 h-4 text-gray-600" />
            </button>
            <span className="text-sm font-semibold text-gray-900 min-w-[140px] text-center">
              {MONTHS_FR[currentMonth]} {currentYear}
            </span>
            <button onClick={nextMonth} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors">
              <ChevronRight className="w-4 h-4 text-gray-600" />
            </button>
            <button onClick={goToday} className="px-3 py-1 text-xs font-medium rounded-lg border border-slate-200 hover:bg-slate-50 text-gray-600 transition-colors">
              Aujourd'hui
            </button>
          </div>

          <div className="flex-1" />

          {/* Discipline filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-gray-400" />
            {(['all', 'Kyorugi', 'Poomsae', 'Casse'] as FilterType[]).map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  filterType === t
                    ? 'bg-[#1a3a5c] text-white border-[#1a3a5c]'
                    : 'bg-white text-gray-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t === 'all' ? 'Toutes' : t === 'Casse' ? 'Casse' : t}
              </button>
            ))}
          </div>

          {/* View toggle */}
          <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
            <button
              onClick={() => setViewMode('month')}
              className={`p-1.5 rounded-md transition-colors ${viewMode === 'month' ? 'bg-white shadow-sm text-[#1a3a5c]' : 'text-gray-500 hover:text-gray-700'}`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-md transition-colors ${viewMode === 'list' ? 'bg-white shadow-sm text-[#1a3a5c]' : 'text-gray-500 hover:text-gray-700'}`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Error banner ── */}
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Données de démonstration affichées — {error}
          </div>
        )}

        {/* ── Loading ── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-[#1a3a5c]" />
          </div>
        ) : viewMode === 'month' ? (
          /* ── MONTH VIEW ── */
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            {/* Day headers */}
            <div className="grid grid-cols-7 border-b border-slate-100">
              {DAYS_FR.map((d) => (
                <div key={d} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {d}
                </div>
              ))}
            </div>

            {/* Calendar grid */}
            <div className="grid grid-cols-7">
              {calendarDays.map((cell, idx) => {
                const isToday = cell.ymd === todayYMD;
                const dayComps = cell.ymd ? (compsByDate[cell.ymd] ?? []) : [];
                const isCurrentMonth = cell.date !== null;

                return (
                  <div
                    key={idx}
                    className={`min-h-[100px] border-b border-r border-slate-100 p-1.5 ${
                      !isCurrentMonth ? 'bg-slate-50/50' : 'bg-white'
                    } ${idx % 7 === 6 ? 'border-r-0' : ''}`}
                  >
                    {cell.date && (
                      <>
                        <div className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-semibold mb-1 ${
                          isToday ? 'bg-[#1a3a5c] text-white' : 'text-gray-700'
                        }`}>
                          {cell.date.getDate()}
                        </div>
                        <div className="space-y-0.5">
                          {dayComps.slice(0, 3).map((comp) => (
                            <CompPill
                              key={comp.id}
                              comp={comp}
                              onClick={(e) => { e.stopPropagation(); setSelectedComp(comp); }}
                            />
                          ))}
                          {dayComps.length > 3 && (
                            <div className="text-xs text-gray-400 pl-1">+{dayComps.length - 3} autres</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* ── LIST VIEW ── */
          <div className="space-y-3">
            {monthComps.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 py-16 text-center">
                <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucune compétition ce mois-ci</p>
                <p className="text-sm text-gray-400 mt-1">Essayez un autre mois ou discipline</p>
              </div>
            ) : (
              monthComps.map((comp) => {
                const typeCfg = COMP_TYPE_CONFIG[comp.comp_type];
                const statusCfg = STATUS_CONFIG[comp.status] ?? STATUS_CONFIG['à venir'];
                const fill = getParticipantFill(comp.participants_count, comp.athlete_limit);

                return (
                  <div
                    key={comp.id}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-md transition-shadow"
                  >
                    <div className="flex flex-col sm:flex-row">
                      {/* Left accent */}
                      <div className={`w-full sm:w-1.5 h-1.5 sm:h-auto ${typeCfg.dot} shrink-0`} />

                      {/* Content */}
                      <div className="flex-1 p-4">
                        <div className="flex flex-wrap items-start gap-2 mb-2">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${typeCfg.bg} ${typeCfg.color} ${typeCfg.border}`}>
                            {typeCfg.icon} {typeCfg.label}
                          </span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${statusCfg.color}`}>
                            {statusCfg.icon} {statusCfg.label}
                          </span>
                          <span className="text-xs text-gray-400 bg-slate-100 px-2 py-0.5 rounded-full">{comp.level}</span>
                        </div>

                        <h3 className="text-base font-bold text-gray-900 mb-2">{comp.name}</h3>

                        <div className="flex flex-wrap gap-4 text-sm text-gray-600 mb-3">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-gray-400" />
                            {formatDateFR(comp.date_start)}
                            {comp.date_end && comp.date_end !== comp.date_start && (
                              <> — {formatDateFR(comp.date_end)}</>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-gray-400" />
                            {comp.city}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-gray-400" />
                            <span className="font-medium">{comp.participants_count}</span>
                            {comp.athlete_limit && <span className="text-gray-400">/ {comp.athlete_limit}</span>}
                            {comp.athlete_limit && (
                              <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                                fill.pct >= 90 ? 'bg-red-100 text-red-700' :
                                fill.pct >= 70 ? 'bg-amber-100 text-amber-700': 'bg-emerald-100 text-emerald-700'
                              }`}>
                                {fill.pct}%
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Staff links */}
                        <div className="flex flex-wrap gap-2">
                          {typeCfg.staffLinks.slice(0, 3).map((link) => (
                            <Link
                              key={link.href}
                              href={link.href}
                              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-gray-600 transition-colors"
                            >
                              {link.icon} {link.label}
                            </Link>
                          ))}
                          <button
                            onClick={() => setSelectedComp(comp)}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1a3a5c] text-white text-xs font-medium hover:bg-[#15304d] transition-colors ml-auto"
                          >
                            Détails <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── Legend ── */}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center gap-4">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Légende</span>
          {(Object.entries(COMP_TYPE_CONFIG) as [CompType, typeof COMP_TYPE_CONFIG[CompType]][]).map(([type, cfg]) => (
            <div key={type} className="flex items-center gap-1.5 text-xs text-gray-600">
              <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot}`} />
              {cfg.label}
            </div>
          ))}
          <div className="w-px h-4 bg-slate-200" />
          {(Object.entries(STATUS_CONFIG) as [CompStatus, typeof STATUS_CONFIG[CompStatus]][]).map(([status, cfg]) => (
            <div key={status} className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium ${cfg.color}`}>
              {cfg.icon} {cfg.label}
            </div>
          ))}
        </div>
      </div>

      {/* ── Detail Modal ── */}
      {selectedComp && (
        <CompModal comp={selectedComp} onClose={() => setSelectedComp(null)} />
      )}
    </div>
  );
}
