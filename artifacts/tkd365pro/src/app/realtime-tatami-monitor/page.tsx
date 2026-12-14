'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useCompetitionRealtime } from '@/hooks/useCompetitionRealtime';
import { Monitor, Wifi, RefreshCw, Activity, Clock, Swords, Star, Zap, LayoutGrid, List, ChevronDown, Users, AlertTriangle, CheckCircle2, PlayCircle, PauseCircle, Radio } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse' | 'all';
type ViewMode = 'grid' | 'list';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  status: string | null;
  city: string | null;
}

interface TatamiSession {
  id: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string | null;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
  current_match_id: string | null;
  red_athlete: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  round_number: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string | null;
  round_name: string | null;
  referee_name: string | null;
  updated_at: string;
}

interface MatchSlot {
  id: string;
  competition_id: string;
  tatami_number: number;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  scheduled_time: string | null;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

interface TatamiAssignment {
  id: string;
  competition_id: string;
  discipline: string;
  tatami_number: number;
  athlete_name: string;
  athlete_club: string;
  category_name: string;
  time_slot_start: string | null;
  time_slot_end: string | null;
  assignment_status: string;
  conflict_detected: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUND_DURATION = 120;

const TATAMI_STATUS_CFG = {
  idle:   { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-100',  border: 'border-slate-200', dot: 'bg-slate-400' },
  active: { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-300', dot: 'bg-emerald-500' },
  break:  { label: 'Pause',    color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-300',  dot: 'bg-amber-500' },
  closed: { label: 'Fermé',    color: 'text-rose-700',   bg: 'bg-rose-50',    border: 'border-rose-300',   dot: 'bg-rose-500' },
};

const SLOT_STATUS_CFG = {
  scheduled:   { label: 'Planifié',  color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200' },
  in_progress: { label: 'En cours',  color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  completed:   { label: 'Terminé',   color: 'text-slate-600',   bg: 'bg-slate-100',  border: 'border-slate-200' },
  cancelled:   { label: 'Annulé',    color: 'text-rose-600',    bg: 'bg-rose-50',    border: 'border-rose-200' },
};

const DISC_CFG: Record<string, { label: string; icon: React.ReactNode; badge: string; border: string }> = {
  kyorugi: { label: 'Kyorugi', icon: <Swords size={13} />, badge: 'bg-red-100 text-red-700',       border: 'border-red-200' },
  poomsae: { label: 'Poomsae', icon: <Star size={13} />,   badge: 'bg-violet-100 text-violet-700', border: 'border-violet-200' },
  casse:   { label: 'Cassé',   icon: <Zap size={13} />,    badge: 'bg-amber-100 text-amber-700',   border: 'border-amber-200' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function fmtRelative(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `il y a ${diff}s`;
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)}min`;
  return `il y a ${Math.floor(diff / 3600)}h`;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function TimerBar({ remaining, isRunning }: { remaining: number; isRunning: boolean }) {
  const pct = Math.max(0, Math.min(100, (remaining / ROUND_DURATION) * 100));
  const isCritical = remaining <= 10;
  const isLow = remaining <= 30;
  return (
    <div className="h-1 w-full bg-slate-200 rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-1000 ${
          isCritical ? 'bg-rose-500' : isLow ? 'bg-amber-500' : 'bg-emerald-500'
        } ${isRunning && isCritical ? 'animate-pulse' : ''}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold">
      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
      LIVE
    </span>
  );
}

// ─── Tatami Card (Grid) ───────────────────────────────────────────────────────

function TatamiCard({ session, localTime }: { session: TatamiSession; localTime: number }) {
  const cfg = TATAMI_STATUS_CFG[session.tatami_status] ?? TATAMI_STATUS_CFG.idle;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;
  const isCritical = localTime <= 10 && session.is_running;
  const isLow = localTime <= 30 && session.is_running;

  return (
    <div className={`bg-white rounded-xl border-2 overflow-hidden shadow-sm transition-all duration-300 ${
      session.tatami_status === 'active' ? 'border-emerald-300 shadow-emerald-100' :
      session.tatami_status === 'break' ? 'border-amber-200' : 'border-slate-200'
    }`}>
      {/* Header */}
      <div className={`flex items-center justify-between px-3 py-2 ${
        session.tatami_status === 'active' ? 'bg-emerald-50' :
        session.tatami_status === 'break' ? 'bg-amber-50' : 'bg-slate-50'
      }`}>
        <div className="flex items-center gap-2">
          <Monitor size={14} className={session.tatami_status === 'active' ? 'text-emerald-600' : 'text-slate-400'} />
          <span className="font-bold text-slate-800 text-sm">
            {session.tatami_name || `Tatami ${session.tatami_number}`}
          </span>
          {session.tatami_status === 'active' && session.is_running && <LiveBadge />}
        </div>
        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
          {cfg.label}
        </span>
      </div>

      {/* Active match */}
      {session.tatami_status === 'active' ? (
        <>
          {session.category_name && (
            <div className="px-3 py-1 bg-slate-50 border-b border-slate-100 text-center">
              <span className="text-xs text-slate-500 font-medium">{session.category_name}</span>
              {session.round_name && <span className="text-xs text-slate-400 ml-2">· {session.round_name}</span>}
            </div>
          )}
          <div className="grid grid-cols-[1fr_auto_1fr]">
            {/* Red */}
            <div className={`px-2 py-3 text-center ${redLeads ? 'bg-red-50' : 'bg-white'}`}>
              <div className="text-red-600 text-xs font-bold uppercase mb-1">🔴 Rouge</div>
              <div className="text-slate-700 text-xs truncate mb-1 max-w-[80px] mx-auto">{session.red_athlete || '—'}</div>
              {session.red_club && <div className="text-slate-400 text-xs truncate mb-1 hidden sm:block">{session.red_club}</div>}
              <div className={`text-4xl font-black font-mono ${redLeads ? 'text-red-600' : 'text-slate-800'}`}>
                {session.red_score}
              </div>
              {session.red_gam_jeom > 0 && <div className="text-red-400 text-xs mt-0.5">GJ: {session.red_gam_jeom}</div>}
            </div>

            {/* Timer */}
            <div className="flex flex-col items-center justify-center px-2 py-3 bg-slate-900 min-w-[60px]">
              <div className={`text-xl font-black font-mono ${isCritical ? 'text-rose-400 animate-pulse' : isLow ? 'text-amber-400' : 'text-white'}`}>
                {formatTime(localTime)}
              </div>
              <div className="mt-1.5 w-full px-1">
                <TimerBar remaining={localTime} isRunning={session.is_running} />
              </div>
              {session.referee_name && (
                <div className="text-slate-500 text-xs mt-1.5 text-center truncate max-w-[56px]">{session.referee_name}</div>
              )}
            </div>

            {/* Blue */}
            <div className={`px-2 py-3 text-center ${blueLeads ? 'bg-blue-50' : 'bg-white'}`}>
              <div className="text-blue-600 text-xs font-bold uppercase mb-1">🔵 Bleu</div>
              <div className="text-slate-700 text-xs truncate mb-1 max-w-[80px] mx-auto">{session.blue_athlete || '—'}</div>
              {session.blue_club && <div className="text-slate-400 text-xs truncate mb-1 hidden sm:block">{session.blue_club}</div>}
              <div className={`text-4xl font-black font-mono ${blueLeads ? 'text-blue-600' : 'text-slate-800'}`}>
                {session.blue_score}
              </div>
              {session.blue_gam_jeom > 0 && <div className="text-blue-400 text-xs mt-0.5">GJ: {session.blue_gam_jeom}</div>}
            </div>
          </div>
        </>
      ) : (
        <div className="px-4 py-6 text-center text-slate-400">
          <Monitor size={22} className="mx-auto mb-2 opacity-30" />
          <p className="text-sm">{cfg.label}</p>
        </div>
      )}

      {/* Footer */}
      <div className="px-3 py-1.5 border-t border-slate-100 flex items-center justify-between">
        <span className="text-xs text-slate-400">{fmtRelative(session.updated_at)}</span>
        {session.tatami_status === 'active' && (
          <span className="text-xs text-slate-500">
            {session.is_running ? (
              <span className="flex items-center gap-1 text-emerald-600"><PlayCircle size={11} /> En cours</span>
            ) : (
              <span className="flex items-center gap-1 text-amber-600"><PauseCircle size={11} /> Pause</span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Match Slot Row ───────────────────────────────────────────────────────────

function MatchSlotRow({ slot }: { slot: MatchSlot }) {
  const cfg = SLOT_STATUS_CFG[slot.slot_status] ?? SLOT_STATUS_CFG.scheduled;
  return (
    <div className={`flex items-center gap-3 px-4 py-2.5 border-b border-slate-100 hover:bg-slate-50 transition-colors`}>
      <div className="w-16 text-xs text-slate-500 font-mono shrink-0">{fmtTime(slot.scheduled_time)}</div>
      <div className="w-20 shrink-0">
        <span className="text-xs font-semibold text-slate-600">T{slot.tatami_number}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-red-600 font-medium truncate max-w-[120px]">{slot.red_athlete || '—'}</span>
          <span className="text-slate-400 text-xs shrink-0">vs</span>
          <span className="text-blue-600 font-medium truncate max-w-[120px]">{slot.blue_athlete || '—'}</span>
        </div>
        <div className="text-xs text-slate-400 mt-0.5">{slot.category_name} · {slot.round_name}</div>
      </div>
      <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
        {cfg.label}
      </span>
    </div>
  );
}

// ─── Assignment Row ───────────────────────────────────────────────────────────

function AssignmentRow({ assignment }: { assignment: TatamiAssignment }) {
  const disc = DISC_CFG[assignment.discipline] ?? DISC_CFG.kyorugi;
  return (
    <div className={`flex items-center gap-3 px-4 py-2.5 border-b border-slate-100 hover:bg-slate-50 transition-colors ${
      assignment.conflict_detected ? 'bg-rose-50' : ''
    }`}>
      <div className="w-20 shrink-0">
        <span className="text-xs font-semibold text-slate-600">T{assignment.tatami_number}</span>
      </div>
      <div className="w-24 shrink-0">
        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${disc.badge}`}>
          {disc.icon} {disc.label}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-slate-800 truncate">{assignment.athlete_name}</div>
        <div className="text-xs text-slate-400 mt-0.5">{assignment.athlete_club} · {assignment.category_name}</div>
      </div>
      <div className="text-xs text-slate-500 shrink-0 hidden sm:block">
        {fmtTime(assignment.time_slot_start)} – {fmtTime(assignment.time_slot_end)}
      </div>
      {assignment.conflict_detected && (
        <AlertTriangle size={14} className="text-rose-500 shrink-0" />
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function RealtimeTatamiMonitor() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [assignments, setAssignments] = useState<TatamiAssignment[]>([]);

  // UI
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [tatamiFilter, setTatamiFilter] = useState<number | 'all'>('all');
  const [activeTab, setActiveTab] = useState<'tatamis' | 'slots' | 'assignments'>('tatamis');
  const [slotStatusFilter, setSlotStatusFilter] = useState<'all' | 'scheduled' | 'in_progress' | 'completed'>('all');

  // Local timers for active sessions
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ─── Fetch competitions ──────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start, status, city')
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) {
      setCompetitions(data);
      if (!selectedComp) setSelectedComp(data[0].id);
    }
  }, [supabase, selectedComp]);

  // ─── Fetch sessions ──────────────────────────────────────────────────────────

  const fetchSessions = useCallback(async () => {
    if (!selectedComp) return;
    const { data } = await supabase
      .from('tatami_sessions')
      .select('*')
      .eq('competition_id', selectedComp)
      .order('tatami_number', { ascending: true });
    if (data) {
      setSessions(data);
      const timers: Record<string, number> = {};
      data.forEach((s) => { timers[s.id] = s.time_remaining_secs; });
      setLocalTimers(timers);
      setLastUpdate(new Date());
    }
  }, [supabase, selectedComp]);

  // ─── Fetch match slots ───────────────────────────────────────────────────────

  const fetchMatchSlots = useCallback(async () => {
    if (!selectedComp) return;
    const { data } = await supabase
      .from('tatami_match_slots')
      .select('*')
      .eq('competition_id', selectedComp)
      .order('scheduled_time', { ascending: true })
      .limit(100);
    if (data) setMatchSlots(data);
  }, [supabase, selectedComp]);

  // ─── Fetch assignments ───────────────────────────────────────────────────────

  const fetchAssignments = useCallback(async () => {
    if (!selectedComp) return;
    const { data } = await supabase
      .from('athlete_tatami_assignments')
      .select('*')
      .eq('competition_id', selectedComp)
      .order('tatami_number', { ascending: true })
      .order('time_slot_start', { ascending: true })
      .limit(200);
    if (data) setAssignments(data);
  }, [supabase, selectedComp]);

  // ─── Initial load ────────────────────────────────────────────────────────────

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchSessions(), fetchMatchSlots(), fetchAssignments()]);
    setLoading(false);
    setConnected(true);
  }, [fetchSessions, fetchMatchSlots, fetchAssignments]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);
  useEffect(() => { if (selectedComp) loadAll(); }, [selectedComp, loadAll]);

  // ─── Local countdown timers ──────────────────────────────────────────────────

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setLocalTimers((prev) => {
        const next = { ...prev };
        sessions.forEach((s) => {
          if (s.tatami_status === 'active' && s.is_running && (next[s.id] ?? 0) > 0) {
            next[s.id] = Math.max(0, (next[s.id] ?? s.time_remaining_secs) - 1);
          }
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sessions]);

  // ─── Realtime subscriptions ──────────────────────────────────────────────────

  useCompetitionRealtime(selectedComp || null, {
    onTatamiChange: () => { fetchSessions(); setLastUpdate(new Date()); },
    onMatchStatusChange: () => { fetchMatchSlots(); setLastUpdate(new Date()); },
    onAssignmentChange: () => { fetchAssignments(); setLastUpdate(new Date()); },
  });

  // ─── Derived data ────────────────────────────────────────────────────────────

  const activeSessions = sessions.filter((s) => s.tatami_status === 'active');
  const idleSessions = sessions.filter((s) => s.tatami_status === 'idle');
  const breakSessions = sessions.filter((s) => s.tatami_status === 'break');

  const filteredSessions = sessions.filter((s) => {
    if (tatamiFilter !== 'all' && s.tatami_number !== tatamiFilter) return false;
    return true;
  });

  const filteredSlots = matchSlots.filter((s) => {
    if (tatamiFilter !== 'all' && s.tatami_number !== tatamiFilter) return false;
    if (slotStatusFilter !== 'all' && s.slot_status !== slotStatusFilter) return false;
    return true;
  });

  const filteredAssignments = assignments.filter((a) => {
    if (disciplineFilter !== 'all' && a.discipline !== disciplineFilter) return false;
    if (tatamiFilter !== 'all' && a.tatami_number !== tatamiFilter) return false;
    return true;
  });

  const tatamiNumbers = [...new Set(sessions.map((s) => s.tatami_number))].sort((a, b) => a - b);

  const selectedCompName = competitions.find((c) => c.id === selectedComp)?.name ?? '';

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-3 sm:px-6 py-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Radio size={20} className="text-rose-500" />
              <h1 className="text-xl font-bold text-slate-900">Suivi Tatamis — Temps Réel</h1>
              {connected && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                  <Wifi size={11} /> Connecté
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500">
              Assignations tatamis &amp; progression des matchs — Kyorugi, Poomsae, Cassé
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lastUpdate && (
              <span className="text-xs text-slate-400 hidden sm:block">
                Mis à jour {fmtRelative(lastUpdate.toISOString())}
              </span>
            )}
            <button
              onClick={loadAll}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-sm hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="mb-5">
          <div className="relative inline-block w-full sm:w-auto">
            <select
              value={selectedComp}
              onChange={(e) => setSelectedComp(e.target.value)}
              className="w-full sm:w-80 appearance-none pl-3 pr-8 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-300"
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
        </div>

        {/* ── KPI Summary ── */}
        {selectedComp && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            {[
              { label: 'Tatamis actifs', value: activeSessions.length, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', icon: <Activity size={16} className="text-emerald-600" /> },
              { label: 'En pause', value: breakSessions.length, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <PauseCircle size={16} className="text-amber-600" /> },
              { label: 'Matchs planifiés', value: matchSlots.filter((s) => s.slot_status === 'scheduled').length, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', icon: <Clock size={16} className="text-blue-600" /> },
              { label: 'Matchs terminés', value: matchSlots.filter((s) => s.slot_status === 'completed').length, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', icon: <CheckCircle2 size={16} className="text-slate-500" /> },
            ].map((kpi) => (
              <div key={kpi.label} className={`rounded-xl border ${kpi.border} ${kpi.bg} px-4 py-3 flex items-center gap-3`}>
                {kpi.icon}
                <div>
                  <div className={`text-2xl font-black ${kpi.color}`}>{kpi.value}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{kpi.label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Tabs ── */}
        <div className="flex items-center gap-1 mb-4 bg-white rounded-xl border border-slate-200 p-1 w-fit">
          {([
            { key: 'tatamis', label: 'Tatamis Live', icon: <Monitor size={14} /> },
            { key: 'slots', label: 'Matchs Planifiés', icon: <Clock size={14} /> },
            { key: 'assignments', label: 'Assignations', icon: <Users size={14} /> },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-slate-900 text-white' :'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {/* Tatami filter */}
          <div className="relative">
            <select
              value={tatamiFilter}
              onChange={(e) => setTatamiFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="appearance-none pl-3 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none"
            >
              <option value="all">Tous les tatamis</option>
              {tatamiNumbers.map((n) => (
                <option key={n} value={n}>Tatami {n}</option>
              ))}
            </select>
            <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>

          {/* Discipline filter (assignments tab) */}
          {activeTab === 'assignments' && (
            <div className="flex items-center gap-1">
              {(['all', 'kyorugi', 'poomsae', 'casse'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDisciplineFilter(d)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                    disciplineFilter === d
                      ? 'bg-slate-900 text-white border-slate-900' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {d === 'all' ? 'Toutes' : d === 'casse' ? 'Cassé' : d.charAt(0).toUpperCase() + d.slice(1)}
                </button>
              ))}
            </div>
          )}

          {/* Slot status filter (slots tab) */}
          {activeTab === 'slots' && (
            <div className="flex items-center gap-1">
              {([
                { key: 'all', label: 'Tous' },
                { key: 'scheduled', label: 'Planifiés' },
                { key: 'in_progress', label: 'En cours' },
                { key: 'completed', label: 'Terminés' },
              ] as const).map((f) => (
                <button
                  key={f.key}
                  onClick={() => setSlotStatusFilter(f.key)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                    slotStatusFilter === f.key
                      ? 'bg-slate-900 text-white border-slate-900' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          {/* View mode (tatamis tab) */}
          {activeTab === 'tatamis' && (
            <div className="flex items-center gap-1 ml-auto">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg border transition-colors ${viewMode === 'grid' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}
              >
                <LayoutGrid size={14} />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg border transition-colors ${viewMode === 'list' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}
              >
                <List size={14} />
              </button>
            </div>
          )}
        </div>

        {/* ── Content ── */}
        {!selectedComp ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <Monitor size={40} className="mb-3 opacity-30" />
            <p className="text-sm">Sélectionnez une compétition pour afficher les tatamis</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <RefreshCw size={20} className="animate-spin mr-2" />
            <span className="text-sm">Chargement...</span>
          </div>
        ) : (
          <>
            {/* ── Tatamis Tab ── */}
            {activeTab === 'tatamis' && (
              <>
                {filteredSessions.length === 0 ? (
                  <div className="text-center py-16 text-slate-400">
                    <Monitor size={32} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Aucun tatami trouvé pour cette compétition</p>
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {filteredSessions.map((session) => (
                      <TatamiCard
                        key={session.id}
                        session={session}
                        localTime={localTimers[session.id] ?? session.time_remaining_secs}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    {/* List header */}
                    <div className="grid grid-cols-[80px_1fr_120px_100px_80px] gap-3 px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      <span>Tatami</span>
                      <span>Match en cours</span>
                      <span>Score</span>
                      <span>Temps</span>
                      <span>Statut</span>
                    </div>
                    {filteredSessions.map((session) => {
                      const cfg = TATAMI_STATUS_CFG[session.tatami_status] ?? TATAMI_STATUS_CFG.idle;
                      const localTime = localTimers[session.id] ?? session.time_remaining_secs;
                      return (
                        <div key={session.id} className="grid grid-cols-[80px_1fr_120px_100px_80px] gap-3 px-4 py-3 border-b border-slate-100 hover:bg-slate-50 items-center">
                          <div className="font-semibold text-slate-700 text-sm">
                            {session.tatami_name || `T${session.tatami_number}`}
                          </div>
                          <div className="min-w-0">
                            {session.tatami_status === 'active' ? (
                              <>
                                <div className="text-sm text-slate-700 truncate">
                                  <span className="text-red-600">{session.red_athlete || '—'}</span>
                                  <span className="text-slate-400 mx-1">vs</span>
                                  <span className="text-blue-600">{session.blue_athlete || '—'}</span>
                                </div>
                                <div className="text-xs text-slate-400 mt-0.5">{session.category_name} · {session.round_name}</div>
                              </>
                            ) : (
                              <span className="text-sm text-slate-400">{cfg.label}</span>
                            )}
                          </div>
                          <div className="font-mono font-bold text-slate-800 text-sm">
                            {session.tatami_status === 'active' ? `${session.red_score} – ${session.blue_score}` : '—'}
                          </div>
                          <div className={`font-mono text-sm font-bold ${
                            localTime <= 10 && session.is_running ? 'text-rose-500' :
                            localTime <= 30 && session.is_running ? 'text-amber-500' : 'text-slate-700'
                          }`}>
                            {session.tatami_status === 'active' ? formatTime(localTime) : '—'}
                          </div>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                            {cfg.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* ── Match Slots Tab ── */}
            {activeTab === 'slots' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                {/* Header */}
                <div className="grid grid-cols-[64px_80px_1fr_100px] gap-3 px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  <span>Heure</span>
                  <span>Tatami</span>
                  <span>Match</span>
                  <span>Statut</span>
                </div>
                {filteredSlots.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Clock size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Aucun match planifié</p>
                  </div>
                ) : (
                  filteredSlots.map((slot) => <MatchSlotRow key={slot.id} slot={slot} />)
                )}
              </div>
            )}

            {/* ── Assignments Tab ── */}
            {activeTab === 'assignments' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                {/* Header */}
                <div className="grid grid-cols-[80px_96px_1fr_120px_24px] gap-3 px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  <span>Tatami</span>
                  <span>Discipline</span>
                  <span>Athlète</span>
                  <span>Créneau</span>
                  <span></span>
                </div>
                {filteredAssignments.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Users size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Aucune assignation trouvée</p>
                  </div>
                ) : (
                  filteredAssignments.map((a) => <AssignmentRow key={a.id} assignment={a} />)
                )}
                {filteredAssignments.filter((a) => a.conflict_detected).length > 0 && (
                  <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 flex items-center gap-2 text-xs text-rose-700">
                    <AlertTriangle size={13} />
                    {filteredAssignments.filter((a) => a.conflict_detected).length} conflit(s) détecté(s)
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
