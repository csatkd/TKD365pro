'use client';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { ChevronLeft, ChevronRight, Calendar, MapPin, Trophy, Users, Swords, Star, Zap, Clock, RefreshCw, Loader2, X, Timer, Target, Activity, CheckCircle2, AlertCircle, LayoutGrid, List, Filter, ArrowRight, Wifi, GitBranch, ClipboardList, BarChart2, Flame, Eye } from 'lucide-react';

export const dynamic = 'force-dynamic';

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
  current_round?: number;
  total_rounds?: number;
  current_phase?: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const COMP_TYPE_CONFIG: Record<CompType, {
  label: string;
  color: string;
  bg: string;
  border: string;
  dot: string;
  headerGradient: string;
  icon: React.ReactNode;
  countdownHref: string;
  scoringHref: string;
  roundDuration: string;
  totalRounds: number;
}> = {
  Kyorugi: {
    label: 'Kyorugi',
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    dot: 'bg-red-500',
    headerGradient: 'from-red-600 to-red-800',
    icon: <Swords className="w-4 h-4" />,
    countdownHref: '/live-match-countdown',
    scoringHref: '/score-input',
    roundDuration: '2 min',
    totalRounds: 3,
  },
  Poomsae: {
    label: 'Poomsae',
    color: 'text-violet-700',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    dot: 'bg-violet-500',
    headerGradient: 'from-violet-600 to-violet-800',
    icon: <Star className="w-4 h-4" />,
    countdownHref: '/live-match-countdown',
    scoringHref: '/score-input',
    roundDuration: '1 min 30',
    totalRounds: 2,
  },
  Casse: {
    label: 'Casse',
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
    headerGradient: 'from-amber-500 to-amber-700',
    icon: <Zap className="w-4 h-4" />,
    countdownHref: '/live-match-countdown',
    scoringHref: '/score-input',
    roundDuration: '1 min',
    totalRounds: 2,
  },
};

const STATUS_CONFIG: Record<CompStatus, {
  label: string;
  color: string;
  bg: string;
  border: string;
  icon: React.ReactNode;
  pulse: boolean;
}> = {
  'à venir':  { label: 'À venir',  color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    icon: <Clock className="w-3 h-3" />,        pulse: false },
  'en cours': { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', icon: <Activity className="w-3 h-3" />,     pulse: true  },
  'terminée': { label: 'Terminée', color: 'text-slate-600',   bg: 'bg-slate-100',  border: 'border-slate-200',   icon: <CheckCircle2 className="w-3 h-3" />, pulse: false },
  'annulée':  { label: 'Annulée',  color: 'text-red-600',     bg: 'bg-red-50',     border: 'border-red-200',     icon: <AlertCircle className="w-3 h-3" />,  pulse: false },
};

const MONTHS_FR = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const DAYS_FR = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function getDaysInMonth(year: number, month: number) { return new Date(year, month + 1, 0).getDate(); }
function getFirstDayOfMonth(year: number, month: number) {
  const day = new Date(year, month, 1).getDay();
  return day === 0 ? 6 : day - 1;
}
function formatDateFR(dateStr: string): string {
  let d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function formatDateShort(dateStr: string): string {
  let d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

// ─── Round Progress Bar ───────────────────────────────────────────────────────

function RoundProgress({ current, total, color }: { current: number; total: number; color: string }) {
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={`h-1.5 flex-1 rounded-full transition-all ${
            i < current ? color : 'bg-slate-200'
          }`}
        />
      ))}
    </div>
  );
}

// ─── Competition Pill (calendar cell) ─────────────────────────────────────────

function CompPill({ comp, onClick }: { comp: Competition; onClick: (e: React.MouseEvent) => void }) {
  const cfg = COMP_TYPE_CONFIG[comp.comp_type];
  const sCfg = STATUS_CONFIG[comp.status];
  return (
    <button
      onClick={onClick}
      className={`w-full text-left text-xs px-1.5 py-0.5 rounded truncate border ${cfg.bg} ${cfg.color} ${cfg.border} hover:opacity-80 transition-opacity flex items-center gap-1`}
    >
      {sCfg.pulse && <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />}
      {!sCfg.pulse && <span className={`inline-block w-1.5 h-1.5 rounded-full ${cfg.dot} shrink-0`} />}
      <span className="truncate">{comp.name}</span>
    </button>
  );
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────

function CompModal({ comp, onClose }: { comp: Competition; onClose: () => void }) {
  const typeCfg = COMP_TYPE_CONFIG[comp.comp_type];
  const statusCfg = STATUS_CONFIG[comp.status] ?? STATUS_CONFIG['à venir'];
  const isLive = comp.status === 'en cours';
  const isDone = comp.status === 'terminée';
  const currentRound = comp.current_round ?? 1;
  const totalRounds = comp.total_rounds ?? typeCfg.totalRounds;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header gradient */}
        <div className={`bg-gradient-to-r ${typeCfg.headerGradient} px-6 py-5 text-white`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/20 border border-white/30">
                  {typeCfg.icon} {typeCfg.label}
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border} border`}>
                  {statusCfg.pulse && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
                  {!statusCfg.pulse && statusCfg.icon}
                  {statusCfg.label}
                </span>
              </div>
              <h3 className="text-xl font-bold leading-tight">{comp.name}</h3>
              <div className="flex items-center gap-1.5 mt-1.5 text-white/80 text-sm">
                <MapPin className="w-3.5 h-3.5" />
                {comp.city || comp.location}
              </div>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white mt-0.5 shrink-0">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          {/* Dates & Round info */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex items-start gap-2 text-gray-600">
              <Calendar className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-gray-800">{formatDateFR(comp.date_start)}</div>
                {comp.date_end && comp.date_end !== comp.date_start && (
                  <div className="text-xs text-gray-500">au {formatDateFR(comp.date_end)}</div>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2 text-gray-600">
              <Timer className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-gray-800">{totalRounds} rounds</div>
                <div className="text-xs text-gray-500">{typeCfg.roundDuration} / round</div>
              </div>
            </div>
            <div className="flex items-start gap-2 text-gray-600">
              <Trophy className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-gray-800">{comp.level}</div>
                <div className="text-xs text-gray-500">{comp.organizer_level}</div>
              </div>
            </div>
            <div className="flex items-start gap-2 text-gray-600">
              <Users className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-gray-800">
                  {comp.participants_count}
                  {comp.athlete_limit ? <span className="text-gray-400 font-normal"> / {comp.athlete_limit}</span> : ''}
                </div>
                <div className="text-xs text-gray-500">participants</div>
              </div>
            </div>
          </div>

          {/* Round progress (live or upcoming) */}
          {!isDone && (
            <div className={`rounded-xl p-3 border ${isLive ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-semibold ${isLive ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {isLive ? `Round ${currentRound} en cours` : `${totalRounds} rounds prévus`}
                </span>
                {isLive && (
                  <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium">
                    <Wifi className="w-3 h-3" /> Live
                  </span>
                )}
              </div>
              <RoundProgress
                current={isLive ? currentRound : 0}
                total={totalRounds}
                color={isLive ? 'bg-emerald-500' : 'bg-slate-400'}
              />
              {isLive && (
                <div className="text-xs text-emerald-600 mt-1.5">
                  {totalRounds - currentRound} round(s) restant(s)
                </div>
              )}
            </div>
          )}

          {/* Phase info */}
          {comp.current_phase && (
            <div className="flex items-center gap-2 text-sm text-gray-600 bg-slate-50 rounded-lg px-3 py-2">
              <GitBranch className="w-4 h-4 text-gray-400" />
              <span className="font-medium text-gray-700">Phase :</span>
              <span>{comp.current_phase}</span>
            </div>
          )}

          {/* Action buttons */}
          <div className="space-y-2 pt-1">
            {isLive && (
              <>
                <Link
                  href={typeCfg.countdownHref}
                  className={`flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl bg-gradient-to-r ${typeCfg.headerGradient} text-white font-semibold text-sm hover:opacity-90 transition-opacity`}
                >
                  <Timer className="w-4 h-4" />
                  Compte à Rebours Live
                  <ArrowRight className="w-4 h-4 ml-auto" />
                </Link>
                <Link
                  href={typeCfg.scoringHref}
                  className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border-2 border-slate-200 text-slate-700 font-semibold text-sm hover:bg-slate-50 transition-colors"
                >
                  <Target className="w-4 h-4" />
                  Saisie des Scores
                  <ArrowRight className="w-4 h-4 ml-auto" />
                </Link>
              </>
            )}
            {!isLive && !isDone && (
              <>
                <Link
                  href={typeCfg.countdownHref}
                  className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 font-semibold text-sm hover:bg-slate-100 transition-colors"
                >
                  <Timer className="w-4 h-4" />
                  Préparer le Compte à Rebours
                  <ArrowRight className="w-4 h-4 ml-auto" />
                </Link>
                <Link
                  href={typeCfg.scoringHref}
                  className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 font-semibold text-sm hover:bg-slate-100 transition-colors"
                >
                  <Target className="w-4 h-4" />
                  Accéder à la Saisie Scores
                  <ArrowRight className="w-4 h-4 ml-auto" />
                </Link>
              </>
            )}
            {isDone && (
              <Link
                href="/competition-final-dashboard"
                className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 font-semibold text-sm hover:bg-slate-100 transition-colors"
              >
                <BarChart2 className="w-4 h-4" />
                Voir les Résultats Finaux
                <ArrowRight className="w-4 h-4 ml-auto" />
              </Link>
            )}
          </div>

          {/* Secondary links */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
            <Link
              href="/staff-registration-review"
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-gray-600 hover:bg-slate-50 transition-colors"
            >
              <ClipboardList className="w-3.5 h-3.5" /> Inscriptions
            </Link>
            <Link
              href="/live-bracket-view"
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-gray-600 hover:bg-slate-50 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" /> Brackets Live
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── List Card ────────────────────────────────────────────────────────────────

function CompListCard({ comp, onClick }: { comp: Competition; onClick: () => void }) {
  const typeCfg = COMP_TYPE_CONFIG[comp.comp_type];
  const statusCfg = STATUS_CONFIG[comp.status] ?? STATUS_CONFIG['à venir'];
  const isLive = comp.status === 'en cours';
  const totalRounds = comp.total_rounds ?? typeCfg.totalRounds;
  const currentRound = comp.current_round ?? 1;

  return (
    <div
      className={`bg-white rounded-xl border ${isLive ? 'border-emerald-300 shadow-emerald-100 shadow-md' : 'border-slate-200'} overflow-hidden hover:shadow-md transition-shadow cursor-pointer`}
      onClick={onClick}
    >
      {/* Left accent bar */}
      <div className="flex">
        <div className={`w-1 shrink-0 bg-gradient-to-b ${typeCfg.headerGradient}`} />
        <div className="flex-1 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              {/* Badges row */}
              <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${typeCfg.bg} ${typeCfg.color} ${typeCfg.border}`}>
                  {typeCfg.icon} {typeCfg.label}
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>
                  {statusCfg.pulse && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
                  {!statusCfg.pulse && statusCfg.icon}
                  {statusCfg.label}
                </span>
                {isLive && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-600 text-white">
                    <Wifi className="w-3 h-3" /> LIVE
                  </span>
                )}
              </div>
              <h3 className="font-bold text-gray-900 text-sm leading-tight truncate">{comp.name}</h3>
              <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-500">
                <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{formatDateShort(comp.date_start)}{comp.date_end && comp.date_end !== comp.date_start ? ` – ${formatDateShort(comp.date_end)}` : ''}</span>
                <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{comp.city || comp.location}</span>
              </div>
            </div>
            {/* Round indicator */}
            <div className="shrink-0 text-right">
              <div className={`text-xs font-semibold ${typeCfg.color}`}>
                {isLive ? `R${currentRound}/${totalRounds}` : `${totalRounds} rds`}
              </div>
              <div className="text-xs text-gray-400 mt-0.5">{typeCfg.roundDuration}</div>
            </div>
          </div>

          {/* Round progress */}
          <div className="mt-3">
            <RoundProgress
              current={isLive ? currentRound : 0}
              total={totalRounds}
              color={isLive ? 'bg-emerald-500' : `bg-gradient-to-r ${typeCfg.headerGradient}`}
            />
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 mt-3">
            {isLive ? (
              <>
                <Link
                  href={typeCfg.countdownHref}
                  onClick={(e) => e.stopPropagation()}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r ${typeCfg.headerGradient} text-white text-xs font-semibold hover:opacity-90 transition-opacity`}
                >
                  <Timer className="w-3.5 h-3.5" /> Countdown Live
                </Link>
                <Link
                  href={typeCfg.scoringHref}
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                >
                  <Target className="w-3.5 h-3.5" /> Scores
                </Link>
              </>
            ) : comp.status === 'terminée' ? (
              <Link
                href="/competition-final-dashboard"
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 transition-colors"
              >
                <BarChart2 className="w-3.5 h-3.5" /> Résultats
              </Link>
            ) : (
              <>
                <Link
                  href={typeCfg.countdownHref}
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 transition-colors"
                >
                  <Timer className="w-3.5 h-3.5" /> Countdown
                </Link>
                <Link
                  href={typeCfg.scoringHref}
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 transition-colors"
                >
                  <Target className="w-3.5 h-3.5" /> Scores
                </Link>
              </>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onClick(); }}
              className="ml-auto flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition-colors"
            >
              Détails <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, color, icon }: { label: string; value: number | string; sub?: string; color: string; icon: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color} bg-opacity-10 shrink-0`}>
        {icon}
      </div>
      <div>
        <div className={`text-2xl font-bold ${color}`}>{value}</div>
        <div className="text-xs font-medium text-gray-700">{label}</div>
        {sub && <div className="text-xs text-gray-400">{sub}</div>}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionInteractiveCalendarPage() {
  const supabase = createClient();
  const today = new Date();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from('competitions')
        .select('*')
        .order('date_start', { ascending: true });

      if (data && data.length > 0) {
        setCompetitions(data.map((c: Competition) => ({ ...c, participants_count: c.participants_count ?? 0 })));
      } else {
        setCompetitions(getMockData());
      }
    } catch {
      setCompetitions(getMockData());
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  function getMockData(): Competition[] {
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const m2 = String(today.getMonth() + 2 > 12 ? 1 : today.getMonth() + 2).padStart(2, '0');
    let d = String(today.getDate()).padStart(2, '0');
    return [
      { id: '1', name: 'Championnat Régional Kyorugi', comp_type: 'Kyorugi', status: 'en cours', date_start: `${y}-${m}-${d}`, date_end: `${y}-${m}-${d}`, location: 'Salle Omnisports', city: 'Dakar', capacity: 200, athlete_limit: 150, registration_deadline: `${y}-${m}-05`, organizer: 'Fédération Nationale', organizer_level: 'Fédération', level: 'Régional', published: true, participants_count: 87, entry_fee: 5000, current_round: 2, total_rounds: 3, current_phase: 'Demi-finales' },
      { id: '2', name: 'Open Poomsae National', comp_type: 'Poomsae', status: 'à venir', date_start: `${y}-${m}-18`, date_end: `${y}-${m}-19`, location: 'Palais des Sports', city: 'Abidjan', capacity: 300, athlete_limit: 200, registration_deadline: `${y}-${m}-10`, organizer: 'Ligue Nationale', organizer_level: 'Ligue', level: 'National', published: true, participants_count: 143, entry_fee: 7500, current_round: 0, total_rounds: 2 },
      { id: '3', name: 'Tournoi Casse Interclubs', comp_type: 'Casse', status: 'à venir', date_start: `${y}-${m}-22`, date_end: `${y}-${m}-22`, location: 'Gymnase Municipal', city: 'Lomé', capacity: 100, athlete_limit: 80, registration_deadline: `${y}-${m}-15`, organizer: 'Club TKD Lomé', organizer_level: 'Club', level: 'Régional', published: true, participants_count: 72, entry_fee: 3000, current_round: 0, total_rounds: 2 },
      { id: '4', name: 'Championnat National Kyorugi', comp_type: 'Kyorugi', status: 'à venir', date_start: `${y}-${m2}-08`, date_end: `${y}-${m2}-10`, location: 'Stade National', city: 'Bamako', capacity: 500, athlete_limit: 400, registration_deadline: `${y}-${m2}-01`, organizer: 'Fédération Nationale', organizer_level: 'Fédération', level: 'National', published: true, participants_count: 210, entry_fee: 10000, current_round: 0, total_rounds: 3 },
      { id: '5', name: 'Coupe Poomsae Jeunes', comp_type: 'Poomsae', status: 'terminée', date_start: `${y}-${m}-05`, date_end: `${y}-${m}-05`, location: 'Salle des Fêtes', city: 'Cotonou', capacity: 150, athlete_limit: 120, registration_deadline: `${y}-${m}-01`, organizer: 'Ligue Régionale', organizer_level: 'Ligue', level: 'Régional', published: true, participants_count: 98, entry_fee: 4000, current_round: 2, total_rounds: 2 },
      { id: '6', name: 'Open Casse Senior', comp_type: 'Casse', status: 'à venir', date_start: `${y}-${m2}-15`, date_end: `${y}-${m2}-15`, location: 'Complexe Sportif', city: 'Ouagadougou', capacity: 120, athlete_limit: 100, registration_deadline: `${y}-${m2}-08`, organizer: 'Fédération Nationale', organizer_level: 'Fédération', level: 'National', published: true, participants_count: 45, entry_fee: 6000, current_round: 0, total_rounds: 2 },
    ];
  }

  // ── Filtered ───────────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    if (filterType === 'all') return competitions;
    return competitions.filter((c) => c.comp_type === filterType);
  }, [competitions, filterType]);

  // ── By date map ────────────────────────────────────────────────────────────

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

  // ── Month list ─────────────────────────────────────────────────────────────

  const monthComps = useMemo(() => {
    return filtered.filter((c) => {
      const start = new Date(c.date_start + 'T00:00:00');
      const end = new Date((c.date_end || c.date_start) + 'T00:00:00');
      const monthStart = new Date(currentYear, currentMonth, 1);
      const monthEnd = new Date(currentYear, currentMonth + 1, 0);
      return start <= monthEnd && end >= monthStart;
    }).sort((a, b) => a.date_start.localeCompare(b.date_start));
  }, [filtered, currentYear, currentMonth]);

  // ── KPIs ───────────────────────────────────────────────────────────────────

  const kpis = useMemo(() => ({
    total: filtered.length,
    live: filtered.filter((c) => c.status === 'en cours').length,
    upcoming: filtered.filter((c) => c.status === 'à venir').length,
    done: filtered.filter((c) => c.status === 'terminée').length,
  }), [filtered]);

  // ── Navigation ─────────────────────────────────────────────────────────────

  function prevMonth() {
    if (currentMonth === 0) { setCurrentMonth(11); setCurrentYear((y) => y - 1); }
    else setCurrentMonth((m) => m - 1);
  }
  function nextMonth() {
    if (currentMonth === 11) { setCurrentMonth(0); setCurrentYear((y) => y + 1); }
    else setCurrentMonth((m) => m + 1);
  }
  function goToday() { setCurrentYear(today.getFullYear()); setCurrentMonth(today.getMonth()); }

  // ── Calendar grid ──────────────────────────────────────────────────────────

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

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Calendar className="w-6 h-6 text-[#1a3a5c]" />
              Calendrier Interactif des Compétitions
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Kyorugi · Poomsae · Casse — Dates, rounds, statuts & accès direct live
            </p>
          </div>
          <button
            onClick={fetchCompetitions}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-gray-600 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw className="w-4 h-4" /> Actualiser
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard label="Total" value={kpis.total} sub="toutes disciplines" color="text-[#1a3a5c]" icon={<Trophy className="w-5 h-5 text-[#1a3a5c]" />} />
          <KpiCard label="En cours" value={kpis.live} sub="matchs live" color="text-emerald-600" icon={<Flame className="w-5 h-5 text-emerald-600" />} />
          <KpiCard label="À venir" value={kpis.upcoming} sub="inscriptions ouvertes" color="text-blue-600" icon={<Clock className="w-5 h-5 text-blue-600" />} />
          <KpiCard label="Terminées" value={kpis.done} sub="résultats disponibles" color="text-slate-500" icon={<CheckCircle2 className="w-5 h-5 text-slate-500" />} />
        </div>

        {/* Controls */}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3 flex-wrap">
          {/* Discipline filter */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <Filter className="w-4 h-4 text-gray-400" />
            {(['all', 'Kyorugi', 'Poomsae', 'Casse'] as FilterType[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilterType(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  filterType === f
                    ? f === 'all' ? 'bg-[#1a3a5c] text-white border-[#1a3a5c]'
                      : f === 'Kyorugi' ? 'bg-red-600 text-white border-red-600'
                      : f === 'Poomsae' ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-amber-500 text-white border-amber-500' :'bg-white text-gray-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f === 'all' ? 'Toutes' : f === 'Casse' ? 'Casse' : f}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-2">
            {/* Month nav */}
            <div className="flex items-center gap-1">
              <button onClick={prevMonth} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors text-gray-600">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-gray-800 min-w-[130px] text-center">
                {MONTHS_FR[currentMonth]} {currentYear}
              </span>
              <button onClick={nextMonth} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors text-gray-600">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button onClick={goToday} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-gray-600 hover:bg-slate-50 transition-colors">
              Aujourd'hui
            </button>
            {/* View toggle */}
            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
              <button
                onClick={() => setViewMode('month')}
                className={`p-1.5 transition-colors ${viewMode === 'month' ? 'bg-[#1a3a5c] text-white' : 'bg-white text-gray-500 hover:bg-slate-50'}`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 transition-colors ${viewMode === 'list' ? 'bg-[#1a3a5c] text-white' : 'bg-white text-gray-500 hover:bg-slate-50'}`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-[#1a3a5c]" />
          </div>
        )}

        {/* Calendar view */}
        {!loading && viewMode === 'month' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {/* Day headers */}
            <div className="grid grid-cols-7 border-b border-slate-200">
              {DAYS_FR.map((d) => (
                <div key={d} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {d}
                </div>
              ))}
            </div>
            {/* Days grid */}
            <div className="grid grid-cols-7">
              {calendarDays.map((cell, idx) => {
                const isToday = cell.ymd === todayYMD;
                const dayComps = cell.ymd ? (compsByDate[cell.ymd] ?? []) : [];
                const hasLive = dayComps.some((c) => c.status === 'en cours');
                return (
                  <div
                    key={idx}
                    className={`min-h-[90px] p-1.5 border-b border-r border-slate-100 ${
                      !cell.date ? 'bg-slate-50/50' : isToday ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50/50'
                    } transition-colors`}
                  >
                    {cell.date && (
                      <>
                        <div className={`text-xs font-semibold mb-1 w-6 h-6 flex items-center justify-center rounded-full ${
                          isToday ? 'bg-[#1a3a5c] text-white' : 'text-gray-600'
                        }`}>
                          {cell.date.getDate()}
                        </div>
                        {hasLive && (
                          <div className="flex items-center gap-1 mb-0.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            <span className="text-[10px] text-emerald-600 font-semibold">LIVE</span>
                          </div>
                        )}
                        <div className="space-y-0.5">
                          {dayComps.slice(0, 3).map((c) => (
                            <CompPill key={c.id} comp={c} onClick={(e) => { e.stopPropagation(); setSelectedComp(c); }} />
                          ))}
                          {dayComps.length > 3 && (
                            <div className="text-[10px] text-gray-400 pl-1">+{dayComps.length - 3} autres</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* List view */}
        {!loading && viewMode === 'list' && (
          <div className="space-y-3">
            {monthComps.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 py-16 text-center">
                <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <div className="text-gray-500 font-medium">Aucune compétition ce mois-ci</div>
                <div className="text-sm text-gray-400 mt-1">Naviguez vers un autre mois ou modifiez les filtres</div>
              </div>
            ) : (
              <>
                {/* Live first */}
                {monthComps.filter((c) => c.status === 'en cours').length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">En cours maintenant</span>
                    </div>
                    <div className="space-y-2">
                      {monthComps.filter((c) => c.status === 'en cours').map((c) => (
                        <CompListCard key={c.id} comp={c} onClick={() => setSelectedComp(c)} />
                      ))}
                    </div>
                  </div>
                )}
                {/* Upcoming */}
                {monthComps.filter((c) => c.status === 'à venir').length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <Clock className="w-3.5 h-3.5 text-blue-500" />
                      <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">À venir</span>
                    </div>
                    <div className="space-y-2">
                      {monthComps.filter((c) => c.status === 'à venir').map((c) => (
                        <CompListCard key={c.id} comp={c} onClick={() => setSelectedComp(c)} />
                      ))}
                    </div>
                  </div>
                )}
                {/* Done */}
                {monthComps.filter((c) => c.status === 'terminée').length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-slate-400" />
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Terminées</span>
                    </div>
                    <div className="space-y-2">
                      {monthComps.filter((c) => c.status === 'terminée').map((c) => (
                        <CompListCard key={c.id} comp={c} onClick={() => setSelectedComp(c)} />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Legend */}
        {!loading && (
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
            <div className="flex items-center gap-4 flex-wrap text-xs text-gray-500">
              <span className="font-semibold text-gray-700">Légende :</span>
              {(['Kyorugi', 'Poomsae', 'Casse'] as CompType[]).map((t) => {
                const cfg = COMP_TYPE_CONFIG[t];
                return (
                  <span key={t} className="flex items-center gap-1.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot}`} />
                    <span className={cfg.color + ' font-medium'}>{cfg.label}</span>
                    <span className="text-gray-400">· {cfg.totalRounds} rds · {cfg.roundDuration}</span>
                  </span>
                );
              })}
              <span className="flex items-center gap-1.5 ml-auto">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-emerald-600 font-medium">En cours (Live)</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      {selectedComp && (
        <CompModal comp={selectedComp} onClose={() => setSelectedComp(null)} />
      )}
    </div>
  );
}
