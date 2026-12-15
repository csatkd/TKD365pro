'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Play, Pause, Square, RefreshCw, Wifi, WifiOff, MapPin, ArrowRightLeft, Shield, Clock, CheckCircle2, AlertCircle, Loader2, ChevronDown, Swords, Activity, X, Save, LayoutGrid, List, Zap, Trophy } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'postponed' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  status: string;
}

interface ScheduledMatch {
  id: string;
  competition_id: string;
  pool_label: string;
  discipline: string;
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

interface RingGroup {
  ring: string;
  matches: ScheduledMatch[];
  activeCount: number;
  pendingCount: number;
  completedCount: number;
}

interface RoundGroup {
  round: string;
  matches: ScheduledMatch[];
  allCompleted: boolean;
  hasActive: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function PulseDot({ color = 'emerald' }: { color?: string }) {
  const colors: Record<string, string> = {
    emerald: 'bg-emerald-400',
    amber: 'bg-amber-400',
    red: 'bg-red-400',
    slate: 'bg-slate-500',
    blue: 'bg-blue-400',
    violet: 'bg-violet-400',
  };
  return (
    <span className="relative flex h-2.5 w-2.5 shrink-0">
      <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${colors[color] || colors.emerald} opacity-75`} />
      <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${colors[color] || colors.emerald}`} />
    </span>
  );
}

const STATUS_CFG: Record<MatchStatus, { label: string; cls: string; dot: string; icon: React.ReactNode }> = {
  scheduled: { label: 'Planifié', cls: 'bg-slate-700/60 text-slate-300 border-slate-600/40', dot: 'slate', icon: <Clock size={10} /> },
  in_progress: { label: 'En cours', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', dot: 'emerald', icon: <Activity size={10} /> },
  completed: { label: 'Terminé', cls: 'bg-blue-500/20 text-blue-300 border-blue-500/30', dot: 'blue', icon: <CheckCircle2 size={10} /> },
  postponed: { label: 'Reporté', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30', dot: 'amber', icon: <AlertCircle size={10} /> },
  cancelled: { label: 'Annulé', cls: 'bg-red-500/20 text-red-400 border-red-500/30', dot: 'red', icon: <X size={10} /> },
};

function StatusBadge({ status }: { status: MatchStatus }) {
  const c = STATUS_CFG[status] || STATUS_CFG.scheduled;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${c.cls}`}>
      <PulseDot color={c.dot} />
      {c.label}
    </span>
  );
}

const DISC_CFG: Record<string, { icon: string; cls: string }> = {
  kyorugi: { icon: '🥊', cls: 'text-red-400' },
  poomsae: { icon: '🌀', cls: 'text-blue-400' },
  casse: { icon: '🧱', cls: 'text-amber-400' },
};

// ─── Move Ring Modal ──────────────────────────────────────────────────────────

function MoveRingModal({
  match,
  rings,
  onConfirm,
  onClose,
  saving,
}: {
  match: ScheduledMatch;
  rings: string[];
  onConfirm: (newRing: string) => void;
  onClose: () => void;
  saving: boolean;
}) {
  const [selected, setSelected] = useState(match.ring_number);
  const available = rings.filter((r) => r !== match.ring_number);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700/60 rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/40">
          <div className="flex items-center gap-2">
            <ArrowRightLeft size={16} className="text-violet-400" />
            <span className="font-bold text-slate-100 text-sm">Déplacer vers un autre ring</span>
          </div>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-700/60 text-slate-400">
            <X size={15} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="bg-slate-800/60 rounded-xl p-3 text-sm">
            <p className="text-slate-400 text-xs mb-1">Match</p>
            <p className="text-slate-200 font-semibold">{match.athlete_a_name} <span className="text-slate-500">vs</span> {match.athlete_b_name}</p>
            <p className="text-slate-500 text-xs mt-0.5">{match.pool_label} · {match.round_label}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 mb-2 font-semibold uppercase tracking-wide">Ring actuel: <span className="text-amber-400">{match.ring_number}</span></p>
            <div className="grid grid-cols-2 gap-2">
              {available.length === 0 && (
                <p className="col-span-2 text-xs text-slate-500 text-center py-3">Aucun autre ring disponible</p>
              )}
              {available.map((r) => (
                <button
                  key={r}
                  onClick={() => setSelected(r)}
                  className={`px-3 py-2.5 rounded-xl text-sm font-semibold border transition-all ${
                    selected === r
                      ? 'bg-violet-500/20 border-violet-500/50 text-violet-300'
                      : 'bg-slate-800/60 border-slate-700/40 text-slate-300 hover:border-slate-600/60'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/40 text-slate-300 text-sm font-semibold hover:bg-slate-700/60 transition-colors">
              Annuler
            </button>
            <button
              onClick={() => onConfirm(selected)}
              disabled={saving || selected === match.ring_number || available.length === 0}
              className="flex-1 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <ArrowRightLeft size={14} />}
              Déplacer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Override Modal ───────────────────────────────────────────────────────────

function OverrideModal({
  match,
  onConfirm,
  onClose,
  saving,
}: {
  match: ScheduledMatch;
  onConfirm: (status: MatchStatus, notes: string) => void;
  onClose: () => void;
  saving: boolean;
}) {
  const [status, setStatus] = useState<MatchStatus>(match.status);
  const [notes, setNotes] = useState(match.notes || '');
  const statuses: MatchStatus[] = ['scheduled', 'in_progress', 'completed', 'postponed', 'cancelled'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700/60 rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/40">
          <div className="flex items-center gap-2">
            <Shield size={16} className="text-amber-400" />
            <span className="font-bold text-slate-100 text-sm">Override assignation</span>
          </div>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-700/60 text-slate-400">
            <X size={15} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="bg-slate-800/60 rounded-xl p-3 text-sm">
            <p className="text-slate-200 font-semibold">{match.athlete_a_name} <span className="text-slate-500">vs</span> {match.athlete_b_name}</p>
            <p className="text-slate-500 text-xs mt-0.5">{match.ring_number} · {match.round_label}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 mb-2 font-semibold uppercase tracking-wide">Nouveau statut</p>
            <div className="grid grid-cols-1 gap-1.5">
              {statuses.map((s) => {
                const c = STATUS_CFG[s];
                return (
                  <button
                    key={s}
                    onClick={() => setStatus(s)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold border transition-all ${
                      status === s ? `${c.cls} ring-1 ring-current` : 'bg-slate-800/60 border-slate-700/40 text-slate-400 hover:border-slate-600/60'
                    }`}
                  >
                    {c.icon}
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="text-xs text-slate-400 mb-1.5 font-semibold uppercase tracking-wide">Notes (optionnel)</p>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Raison de l'override..."
              className="w-full bg-slate-800/60 border border-slate-700/40 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500/50 resize-none"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/40 text-slate-300 text-sm font-semibold hover:bg-slate-700/60 transition-colors">
              Annuler
            </button>
            <button
              onClick={() => onConfirm(status, notes)}
              disabled={saving}
              className="flex-1 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Appliquer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Match Control Card ───────────────────────────────────────────────────────

function MatchControlCard({
  match,
  onStart,
  onPause,
  onEnd,
  onMoveRing,
  onOverride,
  actionLoading,
}: {
  match: ScheduledMatch;
  onStart: (id: string) => void;
  onPause: (id: string) => void;
  onEnd: (id: string) => void;
  onMoveRing: (match: ScheduledMatch) => void;
  onOverride: (match: ScheduledMatch) => void;
  actionLoading: string | null;
}) {
  const isLoading = actionLoading === match.id;
  const disc = DISC_CFG[match.discipline] || { icon: '🏆', cls: 'text-slate-400' };
  const isActive = match.status === 'in_progress';
  const isScheduled = match.status === 'scheduled';
  const isCompleted = match.status === 'completed';
  const isPaused = match.status === 'postponed';

  return (
    <div className={`rounded-2xl border transition-all duration-200 ${
      isActive
        ? 'bg-gradient-to-br from-emerald-950/50 to-slate-900/90 border-emerald-500/40 shadow-lg shadow-emerald-900/20'
        : isCompleted
        ? 'bg-slate-900/50 border-slate-700/30 opacity-75' :'bg-slate-800/50 border-slate-700/30 hover:border-slate-600/50'
    } p-4`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base shrink-0">{disc.icon}</span>
          <div className="min-w-0">
            <p className={`text-xs font-bold truncate ${disc.cls}`}>{match.pool_label}</p>
            <p className="text-xs text-slate-500 truncate">{match.round_label} · Match #{match.match_number}</p>
          </div>
        </div>
        <StatusBadge status={match.status} />
      </div>

      {/* Athletes */}
      <div className="flex items-center gap-2 mb-3">
        <div className="flex-1 min-w-0 bg-slate-900/60 rounded-xl px-3 py-2">
          <p className="text-sm font-bold text-slate-100 truncate">{match.athlete_a_name}</p>
          <p className="text-xs text-slate-500 truncate">{match.athlete_a_club}</p>
        </div>
        <div className="shrink-0 w-7 h-7 flex items-center justify-center rounded-full bg-slate-700/60">
          <Swords size={12} className="text-slate-400" />
        </div>
        <div className="flex-1 min-w-0 bg-slate-900/60 rounded-xl px-3 py-2 text-right">
          <p className="text-sm font-bold text-slate-100 truncate">{match.athlete_b_name}</p>
          <p className="text-xs text-slate-500 truncate">{match.athlete_b_club}</p>
        </div>
      </div>

      {/* Ring & Time */}
      <div className="flex items-center gap-3 mb-3 text-xs text-slate-400">
        <span className="flex items-center gap-1">
          <MapPin size={10} className="text-slate-500" />
          {match.ring_number}
        </span>
        <span className="flex items-center gap-1">
          <Clock size={10} className="text-slate-500" />
          {match.match_time?.slice(0, 5)}
        </span>
        {match.notes && (
          <span className="truncate text-amber-400/70 italic">{match.notes}</span>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-2">
        {/* Start */}
        {(isScheduled || isPaused) && (
          <button
            onClick={() => onStart(match.id)}
            disabled={isLoading}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition-colors"
          >
            {isLoading ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
            Démarrer
          </button>
        )}
        {/* Pause */}
        {isActive && (
          <button
            onClick={() => onPause(match.id)}
            disabled={isLoading}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold transition-colors"
          >
            {isLoading ? <Loader2 size={12} className="animate-spin" /> : <Pause size={12} />}
            Pause
          </button>
        )}
        {/* End */}
        {(isActive || isPaused) && (
          <button
            onClick={() => onEnd(match.id)}
            disabled={isLoading}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-bold transition-colors"
          >
            {isLoading ? <Loader2 size={12} className="animate-spin" /> : <Square size={12} />}
            Terminer
          </button>
        )}
        {/* Move Ring */}
        {!isCompleted && (
          <button
            onClick={() => onMoveRing(match)}
            disabled={isLoading}
            title="Déplacer vers un autre ring"
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-violet-600/20 hover:bg-violet-600/40 border border-violet-500/30 text-violet-400 transition-colors disabled:opacity-50"
          >
            <ArrowRightLeft size={13} />
          </button>
        )}
        {/* Override */}
        <button
          onClick={() => onOverride(match)}
          disabled={isLoading}
          title="Override assignation"
          className="w-8 h-8 flex items-center justify-center rounded-xl bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/30 text-amber-400 transition-colors disabled:opacity-50"
        >
          <Shield size={13} />
        </button>
      </div>
    </div>
  );
}

// ─── Ring Panel ───────────────────────────────────────────────────────────────

function RingPanel({
  group,
  onStart,
  onPause,
  onEnd,
  onStartRound,
  onPauseRound,
  onEndRound,
  onMoveRing,
  onOverride,
  actionLoading,
  roundLoading,
}: {
  group: RingGroup;
  onStart: (id: string) => void;
  onPause: (id: string) => void;
  onEnd: (id: string) => void;
  onStartRound: (ring: string) => void;
  onPauseRound: (ring: string) => void;
  onEndRound: (ring: string) => void;
  onMoveRing: (match: ScheduledMatch) => void;
  onOverride: (match: ScheduledMatch) => void;
  actionLoading: string | null;
  roundLoading: string | null;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const isRingLoading = roundLoading === group.ring;
  const hasActive = group.activeCount > 0;
  const allDone = group.completedCount === group.matches.length;

  return (
    <div className={`rounded-2xl border transition-all ${
      hasActive ? 'border-emerald-500/30 bg-slate-900/70' : allDone ? 'border-slate-700/20 bg-slate-900/40' : 'border-slate-700/30 bg-slate-900/60'
    }`}>
      {/* Ring Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/30">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center gap-2.5 min-w-0"
        >
          <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${hasActive ? 'bg-emerald-400 animate-pulse' : allDone ? 'bg-blue-400' : 'bg-slate-600'}`} />
          <span className="font-bold text-slate-100 text-sm">{group.ring}</span>
          <div className="flex items-center gap-1.5 text-xs">
            {group.activeCount > 0 && <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-semibold">{group.activeCount} actif</span>}
            {group.pendingCount > 0 && <span className="px-1.5 py-0.5 rounded-md bg-slate-700/60 text-slate-400 font-semibold">{group.pendingCount} planifié</span>}
            {group.completedCount > 0 && <span className="px-1.5 py-0.5 rounded-md bg-blue-500/20 text-blue-400 font-semibold">{group.completedCount} terminé</span>}
          </div>
          <ChevronDown size={14} className={`text-slate-500 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
        </button>

        {/* Ring-level round controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => onStartRound(group.ring)}
            disabled={isRingLoading || allDone}
            title="Démarrer tous les matchs planifiés de ce ring"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/30 text-emerald-400 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isRingLoading ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
            <span className="hidden sm:inline">Round</span>
          </button>
          <button
            onClick={() => onPauseRound(group.ring)}
            disabled={isRingLoading || !hasActive}
            title="Mettre en pause tous les matchs actifs de ce ring"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/30 text-amber-400 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isRingLoading ? <Loader2 size={11} className="animate-spin" /> : <Pause size={11} />}
            <span className="hidden sm:inline">Pause</span>
          </button>
          <button
            onClick={() => onEndRound(group.ring)}
            disabled={isRingLoading || (!hasActive && group.pendingCount === 0)}
            title="Terminer tous les matchs actifs de ce ring"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-700/20 hover:bg-red-700/40 border border-red-600/30 text-red-400 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isRingLoading ? <Loader2 size={11} className="animate-spin" /> : <Square size={11} />}
            <span className="hidden sm:inline">Fin</span>
          </button>
        </div>
      </div>

      {/* Match Cards */}
      {!collapsed && (
        <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {group.matches.length === 0 && (
            <p className="col-span-full text-center text-xs text-slate-600 py-4">Aucun match assigné à ce ring</p>
          )}
          {group.matches.map((m) => (
            <MatchControlCard
              key={m.id}
              match={m}
              onStart={onStart}
              onPause={onPause}
              onEnd={onEnd}
              onMoveRing={onMoveRing}
              onOverride={onOverride}
              actionLoading={actionLoading}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TournamentControlPanelPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [matches, setMatches] = useState<ScheduledMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [roundLoading, setRoundLoading] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'rings' | 'rounds'>('rings');
  const [statusFilter, setStatusFilter] = useState<'all' | MatchStatus>('all');
  const [moveModal, setMoveModal] = useState<ScheduledMatch | null>(null);
  const [overrideModal, setOverrideModal] = useState<ScheduledMatch | null>(null);
  const [modalSaving, setModalSaving] = useState(false);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Fetch competitions ──────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status')
      .in('status', ['en cours', 'à venir'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (!error && data) {
      setCompetitions(data);
      if (data.length > 0 && !selectedCompId) setSelectedCompId(data[0].id);
    }
  }, [supabase, selectedCompId]);

  // ── Fetch matches ───────────────────────────────────────────────────────────
  const fetchMatches = useCallback(async (compId: string) => {
    if (!compId) return;
    const { data, error } = await supabase
      .from('tournament_match_calendar')
      .select('*')
      .eq('competition_id', compId)
      .order('ring_number', { ascending: true })
      .order('match_time', { ascending: true });
    if (!error && data) setMatches(data as ScheduledMatch[]);
  }, [supabase]);

  const refresh = useCallback(async (compId: string, silent = false) => {
    if (!silent) setRefreshing(true);
    await fetchMatches(compId);
    setLastUpdated(new Date());
    if (!silent) setRefreshing(false);
  }, [fetchMatches]);

  // ── Initial load ────────────────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await fetchCompetitions();
      setLoading(false);
    };
    init();
  }, []);

  useEffect(() => {
    if (selectedCompId) refresh(selectedCompId);
  }, [selectedCompId]);

  // ── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const channel = supabase
      .channel(`control_panel_${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tournament_match_calendar',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        refresh(selectedCompId, true);
      })
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase]);

  // ── Update match status ─────────────────────────────────────────────────────
  const updateMatchStatus = useCallback(async (id: string, status: MatchStatus, notes?: string) => {
    const update: Record<string, unknown> = { status };
    if (notes !== undefined) update.notes = notes;
    const { error } = await supabase
      .from('tournament_match_calendar')
      .update(update)
      .eq('id', id);
    if (error) throw error;
    setMatches((prev) => prev.map((m) => m.id === id ? { ...m, status, ...(notes !== undefined ? { notes } : {}) } : m));
  }, [supabase]);

  const handleStart = useCallback(async (id: string) => {
    setActionLoading(id);
    try {
      await updateMatchStatus(id, 'in_progress');
      showToast('Match démarré', 'success');
    } catch {
      showToast('Erreur lors du démarrage', 'error');
    } finally {
      setActionLoading(null);
    }
  }, [updateMatchStatus, showToast]);

  const handlePause = useCallback(async (id: string) => {
    setActionLoading(id);
    try {
      await updateMatchStatus(id, 'postponed');
      showToast('Match mis en pause', 'success');
    } catch {
      showToast('Erreur lors de la pause', 'error');
    } finally {
      setActionLoading(null);
    }
  }, [updateMatchStatus, showToast]);

  const handleEnd = useCallback(async (id: string) => {
    setActionLoading(id);
    try {
      await updateMatchStatus(id, 'completed');
      showToast('Match terminé', 'success');
    } catch {
      showToast('Erreur lors de la clôture', 'error');
    } finally {
      setActionLoading(null);
    }
  }, [updateMatchStatus, showToast]);

  // ── Ring-level round controls ───────────────────────────────────────────────
  const handleStartRound = useCallback(async (ring: string) => {
    setRoundLoading(ring);
    try {
      const targets = matches.filter((m) => m.ring_number === ring && (m.status === 'scheduled' || m.status === 'postponed'));
      await Promise.all(targets.map((m) => updateMatchStatus(m.id, 'in_progress')));
      showToast(`Round démarré sur ${ring} (${targets.length} match${targets.length > 1 ? 's' : ''})`, 'success');
    } catch {
      showToast('Erreur lors du démarrage du round', 'error');
    } finally {
      setRoundLoading(null);
    }
  }, [matches, updateMatchStatus, showToast]);

  const handlePauseRound = useCallback(async (ring: string) => {
    setRoundLoading(ring);
    try {
      const targets = matches.filter((m) => m.ring_number === ring && m.status === 'in_progress');
      await Promise.all(targets.map((m) => updateMatchStatus(m.id, 'postponed')));
      showToast(`Round mis en pause sur ${ring}`, 'success');
    } catch {
      showToast('Erreur lors de la pause du round', 'error');
    } finally {
      setRoundLoading(null);
    }
  }, [matches, updateMatchStatus, showToast]);

  const handleEndRound = useCallback(async (ring: string) => {
    setRoundLoading(ring);
    try {
      const targets = matches.filter((m) => m.ring_number === ring && (m.status === 'in_progress' || m.status === 'postponed'));
      await Promise.all(targets.map((m) => updateMatchStatus(m.id, 'completed')));
      showToast(`Round terminé sur ${ring}`, 'success');
    } catch {
      showToast('Erreur lors de la clôture du round', 'error');
    } finally {
      setRoundLoading(null);
    }
  }, [matches, updateMatchStatus, showToast]);

  // ── Move ring ───────────────────────────────────────────────────────────────
  const handleMoveRingConfirm = useCallback(async (newRing: string) => {
    if (!moveModal) return;
    setModalSaving(true);
    try {
      const { error } = await supabase
        .from('tournament_match_calendar')
        .update({ ring_number: newRing })
        .eq('id', moveModal.id);
      if (error) throw error;
      setMatches((prev) => prev.map((m) => m.id === moveModal.id ? { ...m, ring_number: newRing } : m));
      showToast(`Match déplacé vers ${newRing}`, 'success');
      setMoveModal(null);
    } catch {
      showToast('Erreur lors du déplacement', 'error');
    } finally {
      setModalSaving(false);
    }
  }, [moveModal, supabase, showToast]);

  // ── Override ────────────────────────────────────────────────────────────────
  const handleOverrideConfirm = useCallback(async (status: MatchStatus, notes: string) => {
    if (!overrideModal) return;
    setModalSaving(true);
    try {
      await updateMatchStatus(overrideModal.id, status, notes);
      showToast('Override appliqué', 'success');
      setOverrideModal(null);
    } catch {
      showToast('Erreur lors de l\'override', 'error');
    } finally {
      setModalSaving(false);
    }
  }, [overrideModal, updateMatchStatus, showToast]);

  // ── Derived data ────────────────────────────────────────────────────────────
  const filteredMatches = statusFilter === 'all' ? matches : matches.filter((m) => m.status === statusFilter);

  const ringGroups: RingGroup[] = React.useMemo(() => {
    const rings = [...new Set(filteredMatches.map((m) => m.ring_number))].sort();
    return rings.map((ring) => {
      const ringMatches = filteredMatches.filter((m) => m.ring_number === ring);
      return {
        ring,
        matches: ringMatches,
        activeCount: ringMatches.filter((m) => m.status === 'in_progress').length,
        pendingCount: ringMatches.filter((m) => m.status === 'scheduled' || m.status === 'postponed').length,
        completedCount: ringMatches.filter((m) => m.status === 'completed').length,
      };
    });
  }, [filteredMatches]);

  const roundGroups: RoundGroup[] = React.useMemo(() => {
    const rounds = [...new Set(filteredMatches.map((m) => m.round_label))];
    return rounds.map((round) => {
      const roundMatches = filteredMatches.filter((m) => m.round_label === round);
      return {
        round,
        matches: roundMatches,
        allCompleted: roundMatches.every((m) => m.status === 'completed'),
        hasActive: roundMatches.some((m) => m.status === 'in_progress'),
      };
    });
  }, [filteredMatches]);

  const allRings = [...new Set(matches.map((m) => m.ring_number))].sort();

  const stats = React.useMemo(() => ({
    total: matches.length,
    active: matches.filter((m) => m.status === 'in_progress').length,
    pending: matches.filter((m) => m.status === 'scheduled').length,
    completed: matches.filter((m) => m.status === 'completed').length,
    postponed: matches.filter((m) => m.status === 'postponed').length,
    rings: allRings.length,
    activeRings: ringGroups.filter((r) => r.activeCount > 0).length,
  }), [matches, ringGroups, allRings]);

  // ── Round-level bulk controls ───────────────────────────────────────────────
  const handleStartAllRound = useCallback(async (round: string) => {
    setRoundLoading(`round_${round}`);
    try {
      const targets = matches.filter((m) => m.round_label === round && (m.status === 'scheduled' || m.status === 'postponed'));
      await Promise.all(targets.map((m) => updateMatchStatus(m.id, 'in_progress')));
      showToast(`Round "${round}" démarré (${targets.length} matchs)`, 'success');
    } catch {
      showToast('Erreur lors du démarrage', 'error');
    } finally {
      setRoundLoading(null);
    }
  }, [matches, updateMatchStatus, showToast]);

  const handleEndAllRound = useCallback(async (round: string) => {
    setRoundLoading(`round_${round}`);
    try {
      const targets = matches.filter((m) => m.round_label === round && m.status === 'in_progress');
      await Promise.all(targets.map((m) => updateMatchStatus(m.id, 'completed')));
      showToast(`Round "${round}" terminé`, 'success');
    } catch {
      showToast('Erreur lors de la clôture', 'error');
    } finally {
      setRoundLoading(null);
    }
  }, [matches, updateMatchStatus, showToast]);

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Modals */}
      {moveModal && (
        <MoveRingModal
          match={moveModal}
          rings={allRings}
          onConfirm={handleMoveRingConfirm}
          onClose={() => setMoveModal(null)}
          saving={modalSaving}
        />
      )}
      {overrideModal && (
        <OverrideModal
          match={overrideModal}
          onConfirm={handleOverrideConfirm}
          onClose={() => setOverrideModal(null)}
          saving={modalSaving}
        />
      )}

      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* ── Page Header ─────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Zap size={18} className="text-amber-400" />
              <h1 className="text-xl font-black text-slate-100 tracking-tight">Panneau de Contrôle Tournoi</h1>
            </div>
            <p className="text-sm text-slate-400">Démarrer, mettre en pause, terminer les rounds · Déplacer les matchs entre rings · Overrides en temps réel</p>
          </div>
          <div className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
              connected ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-red-500/10 border-red-500/20 text-red-400'
            }`}>
              {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {connected ? 'Temps réel' : 'Déconnecté'}
            </div>
            <button
              onClick={() => selectedCompId && refresh(selectedCompId)}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/60 border border-slate-700/40 text-slate-300 text-xs font-semibold hover:bg-slate-700/60 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Competition Selector ─────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <select
              value={selectedCompId}
              onChange={(e) => setSelectedCompId(e.target.value)}
              className="w-full appearance-none bg-slate-800/60 border border-slate-700/40 rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-amber-500/50 pr-8"
            >
              <option value="">Sélectionner une compétition…</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          </div>
          {lastUpdated && (
            <p className="text-xs text-slate-600 self-center">
              Mis à jour: {lastUpdated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 size={32} className="animate-spin text-amber-400" />
          </div>
        ) : !selectedCompId ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Trophy size={40} className="text-slate-700 mb-3" />
            <p className="text-slate-400 font-semibold">Sélectionnez une compétition pour commencer</p>
          </div>
        ) : (
          <>
            {/* ── Stats Bar ──────────────────────────────────────────────── */}
            <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
              {[
                { label: 'Total', value: stats.total, cls: 'text-slate-300', bg: 'bg-slate-800/60' },
                { label: 'En cours', value: stats.active, cls: 'text-emerald-400', bg: 'bg-emerald-500/10' },
                { label: 'Planifiés', value: stats.pending, cls: 'text-slate-400', bg: 'bg-slate-800/60' },
                { label: 'Terminés', value: stats.completed, cls: 'text-blue-400', bg: 'bg-blue-500/10' },
                { label: 'Reportés', value: stats.postponed, cls: 'text-amber-400', bg: 'bg-amber-500/10' },
                { label: 'Rings', value: stats.rings, cls: 'text-violet-400', bg: 'bg-violet-500/10' },
                { label: 'Rings actifs', value: stats.activeRings, cls: 'text-emerald-400', bg: 'bg-emerald-500/10' },
              ].map((s) => (
                <div key={s.label} className={`${s.bg} border border-slate-700/30 rounded-xl p-2.5 text-center`}>
                  <p className={`text-xl font-black ${s.cls}`}>{s.value}</p>
                  <p className="text-xs text-slate-500 leading-tight mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>

            {/* ── Controls Bar ───────────────────────────────────────────── */}
            <div className="flex flex-wrap items-center gap-2">
              {/* View toggle */}
              <div className="flex items-center bg-slate-800/60 border border-slate-700/40 rounded-xl p-1 gap-1">
                <button
                  onClick={() => setViewMode('rings')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    viewMode === 'rings' ? 'bg-slate-700 text-slate-100' : 'text-slate-400 hover:text-slate-300'
                  }`}
                >
                  <LayoutGrid size={12} />
                  Par Ring
                </button>
                <button
                  onClick={() => setViewMode('rounds')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    viewMode === 'rounds' ? 'bg-slate-700 text-slate-100' : 'text-slate-400 hover:text-slate-300'
                  }`}
                >
                  <List size={12} />
                  Par Round
                </button>
              </div>

              {/* Status filter */}
              <div className="relative">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | MatchStatus)}
                  className="appearance-none bg-slate-800/60 border border-slate-700/40 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/50 pr-7"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="scheduled">Planifiés</option>
                  <option value="in_progress">En cours</option>
                  <option value="completed">Terminés</option>
                  <option value="postponed">Reportés</option>
                  <option value="cancelled">Annulés</option>
                </select>
                <ChevronDown size={11} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              </div>

              <div className="flex-1" />

              {/* Global round controls */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-500 font-semibold hidden sm:block">Tous rings:</span>
                <button
                  onClick={async () => {
                    setRoundLoading('all_start');
                    try {
                      const targets = matches.filter((m) => m.status === 'scheduled' || m.status === 'postponed');
                      await Promise.all(targets.map((m) => updateMatchStatus(m.id, 'in_progress')));
                      showToast(`${targets.length} match${targets.length > 1 ? 's' : ''} démarré${targets.length > 1 ? 's' : ''}`, 'success');
                    } catch { showToast('Erreur', 'error'); }
                    finally { setRoundLoading(null); }
                  }}
                  disabled={roundLoading === 'all_start'}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/30 text-emerald-400 text-xs font-bold transition-colors disabled:opacity-40"
                >
                  {roundLoading === 'all_start' ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
                  Tout démarrer
                </button>
                <button
                  onClick={async () => {
                    setRoundLoading('all_end');
                    try {
                      const targets = matches.filter((m) => m.status === 'in_progress');
                      await Promise.all(targets.map((m) => updateMatchStatus(m.id, 'completed')));
                      showToast(`${targets.length} match${targets.length > 1 ? 's' : ''} terminé${targets.length > 1 ? 's' : ''}`, 'success');
                    } catch { showToast('Erreur', 'error'); }
                    finally { setRoundLoading(null); }
                  }}
                  disabled={roundLoading === 'all_end'}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-700/20 hover:bg-red-700/40 border border-red-600/30 text-red-400 text-xs font-bold transition-colors disabled:opacity-40"
                >
                  {roundLoading === 'all_end' ? <Loader2 size={11} className="animate-spin" /> : <Square size={11} />}
                  Tout terminer
                </button>
              </div>
            </div>

            {/* ── No matches ─────────────────────────────────────────────── */}
            {filteredMatches.length === 0 && (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <Swords size={36} className="text-slate-700 mb-3" />
                <p className="text-slate-400 font-semibold">Aucun match trouvé</p>
                <p className="text-slate-600 text-sm mt-1">Générez des matchs depuis le Calendrier Tournoi</p>
              </div>
            )}

            {/* ── By Ring View ────────────────────────────────────────────── */}
            {viewMode === 'rings' && filteredMatches.length > 0 && (
              <div className="space-y-4">
                {ringGroups.map((group) => (
                  <RingPanel
                    key={group.ring}
                    group={group}
                    onStart={handleStart}
                    onPause={handlePause}
                    onEnd={handleEnd}
                    onStartRound={handleStartRound}
                    onPauseRound={handlePauseRound}
                    onEndRound={handleEndRound}
                    onMoveRing={setMoveModal}
                    onOverride={setOverrideModal}
                    actionLoading={actionLoading}
                    roundLoading={roundLoading}
                  />
                ))}
              </div>
            )}

            {/* ── By Round View ───────────────────────────────────────────── */}
            {viewMode === 'rounds' && filteredMatches.length > 0 && (
              <div className="space-y-4">
                {roundGroups.map((group) => {
                  const isRoundLoading = roundLoading === `round_${group.round}`;
                  return (
                    <div key={group.round} className={`rounded-2xl border ${
                      group.hasActive ? 'border-emerald-500/30 bg-slate-900/70' : group.allCompleted ? 'border-slate-700/20 bg-slate-900/40' : 'border-slate-700/30 bg-slate-900/60'
                    }`}>
                      {/* Round Header */}
                      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/30">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${group.hasActive ? 'bg-emerald-400 animate-pulse' : group.allCompleted ? 'bg-blue-400' : 'bg-slate-600'}`} />
                          <span className="font-bold text-slate-100 text-sm">{group.round}</span>
                          <span className="text-xs text-slate-500">{group.matches.length} match{group.matches.length > 1 ? 's' : ''}</span>
                          {group.allCompleted && (
                            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold border border-blue-500/30">Terminé</span>
                          )}
                          {group.hasActive && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-semibold border border-emerald-500/30 flex items-center gap-1">
                              <PulseDot color="emerald" />
                              En cours
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleStartAllRound(group.round)}
                            disabled={isRoundLoading || group.allCompleted}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/30 text-emerald-400 text-xs font-bold transition-colors disabled:opacity-40"
                          >
                            {isRoundLoading ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
                            Démarrer round
                          </button>
                          <button
                            onClick={() => handleEndAllRound(group.round)}
                            disabled={isRoundLoading || !group.hasActive}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-700/20 hover:bg-red-700/40 border border-red-600/30 text-red-400 text-xs font-bold transition-colors disabled:opacity-40"
                          >
                            {isRoundLoading ? <Loader2 size={11} className="animate-spin" /> : <Square size={11} />}
                            Terminer round
                          </button>
                        </div>
                      </div>
                      {/* Match Cards */}
                      <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {group.matches.map((m) => (
                          <MatchControlCard
                            key={m.id}
                            match={m}
                            onStart={handleStart}
                            onPause={handlePause}
                            onEnd={handleEnd}
                            onMoveRing={setMoveModal}
                            onOverride={setOverrideModal}
                            actionLoading={actionLoading}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
