'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Monitor, Clock, RefreshCw, Wifi, WifiOff, Activity, AlertTriangle, PlayCircle, PauseCircle, ChevronDown, ChevronUp, LayoutGrid, List, Filter, Zap, Shield, Trophy, Calendar, Eye, Flag, Timer } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status: string;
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
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

interface CompetitionProtest {
  id: string;
  competition_id: string;
  status: string;
  created_at: string;
  category_name?: string;
  tatami_number?: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUND_DURATION = 120;

const statusConfig = {
  idle:   { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-100',  border: 'border-slate-200', dot: 'bg-slate-400' },
  active: { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  break:  { label: 'Pause',    color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200',  dot: 'bg-amber-500' },
  closed: { label: 'Fermé',    color: 'text-rose-700',   bg: 'bg-rose-50',    border: 'border-rose-200',   dot: 'bg-rose-500' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatScheduledTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({ label, value, icon: Icon, color, sub }: {
  label: string; value: number | string; icon: React.ElementType;
  color: string; sub?: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-sm">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${color}`}>
        <Icon size={18} className="text-white" />
      </div>
      <div className="min-w-0">
        <div className="text-2xl font-black text-slate-800 leading-none">{value}</div>
        <div className="text-xs text-slate-500 mt-0.5 truncate">{label}</div>
        {sub && <div className="text-xs text-slate-400 truncate">{sub}</div>}
      </div>
    </div>
  );
}

// ─── Time Progress Bar ────────────────────────────────────────────────────────

function TimeProgressBar({ remaining, total, isRunning }: { remaining: number; total: number; isRunning: boolean }) {
  const pct = Math.max(0, Math.min(100, (remaining / total) * 100));
  const isCritical = remaining <= 10;
  const isLow = remaining <= 30;
  return (
    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-1000 ${
          isCritical ? 'bg-rose-500' : isLow ? 'bg-amber-500' : 'bg-emerald-500'
        } ${isRunning && isCritical ? 'animate-pulse' : ''}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// ─── Director Tatami Card ─────────────────────────────────────────────────────

function DirectorTatamiCard({
  session,
  localTime,
  upcomingSlots,
}: {
  session: TatamiSession;
  localTime: number;
  upcomingSlots: MatchSlot[];
}) {
  const [expanded, setExpanded] = useState(false);
  const cfg = statusConfig[session.tatami_status] ?? statusConfig.idle;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;
  const isCritical = localTime <= 10 && session.is_running;
  const isLow = localTime <= 30 && session.is_running;
  const nextSlots = upcomingSlots.filter(s => s.tatami_number === session.tatami_number && s.slot_status === 'scheduled').slice(0, 3);

  return (
    <div className={`bg-white rounded-2xl border-2 overflow-hidden shadow-sm transition-all duration-200 ${
      session.tatami_status === 'active' ?'border-emerald-300 shadow-emerald-100/60'
        : session.tatami_status === 'break' ?'border-amber-200' :'border-slate-200'
    }`}>
      {/* Header */}
      <div className={`flex items-center justify-between px-4 py-2.5 ${
        session.tatami_status === 'active' ? 'bg-emerald-50' :
        session.tatami_status === 'break' ? 'bg-amber-50' : 'bg-slate-50'
      }`}>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${cfg.dot} ${session.tatami_status === 'active' && session.is_running ? 'animate-pulse' : ''}`} />
          <span className="font-bold text-slate-800 text-sm">
            {session.tatami_name || `Tatami ${session.tatami_number}`}
          </span>
          {session.tatami_status === 'active' && session.is_running && (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold">
              LIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
            {cfg.label}
          </span>
          {nextSlots.length > 0 && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="flex items-center gap-1 text-xs text-slate-400 hover:text-orange-500 transition-colors p-1"
            >
              <Calendar size={12} />
              <span>{nextSlots.length}</span>
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          )}
        </div>
      </div>

      {/* Live match area */}
      {session.tatami_status === 'active' ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch">
          {/* Red corner */}
          <div className={`px-3 py-3 text-center ${redLeads ? 'bg-red-50' : 'bg-white'}`}>
            <div className="text-red-500 text-xs font-bold uppercase tracking-wide mb-1">🔴 Rouge</div>
            <div className="text-slate-700 text-xs truncate mb-1 font-medium">{session.red_athlete || '—'}</div>
            {session.red_club && <div className="text-slate-400 text-xs truncate mb-1">{session.red_club}</div>}
            <div className={`text-5xl font-black font-mono leading-none ${redLeads ? 'text-red-600' : 'text-slate-800'}`}>
              {session.red_score}
            </div>
            {session.red_gam_jeom > 0 && (
              <div className="text-red-400 text-xs mt-1">GJ: {session.red_gam_jeom}</div>
            )}
          </div>

          {/* Timer column */}
          <div className="flex flex-col items-center justify-center px-3 py-3 bg-slate-900 min-w-[72px]">
            <div className={`text-2xl font-black font-mono ${
              isCritical ? 'text-rose-400 animate-pulse' : isLow ? 'text-amber-400' : 'text-white'
            }`}>
              {formatTime(localTime)}
            </div>
            {session.round_name && (
              <div className="text-slate-400 text-xs mt-1 text-center leading-tight">{session.round_name}</div>
            )}
            {session.category_name && (
              <div className="text-slate-500 text-xs mt-0.5 text-center truncate max-w-[68px]">{session.category_name}</div>
            )}
            <div className="mt-2 w-full px-1">
              <TimeProgressBar remaining={localTime} total={ROUND_DURATION} isRunning={session.is_running} />
            </div>
          </div>

          {/* Blue corner */}
          <div className={`px-3 py-3 text-center ${blueLeads ? 'bg-blue-50' : 'bg-white'}`}>
            <div className="text-blue-500 text-xs font-bold uppercase tracking-wide mb-1">🔵 Bleu</div>
            <div className="text-slate-700 text-xs truncate mb-1 font-medium">{session.blue_athlete || '—'}</div>
            {session.blue_club && <div className="text-slate-400 text-xs truncate mb-1">{session.blue_club}</div>}
            <div className={`text-5xl font-black font-mono leading-none ${blueLeads ? 'text-blue-600' : 'text-slate-800'}`}>
              {session.blue_score}
            </div>
            {session.blue_gam_jeom > 0 && (
              <div className="text-blue-400 text-xs mt-1">GJ: {session.blue_gam_jeom}</div>
            )}
          </div>
        </div>
      ) : (
        <div className="px-4 py-6 text-center text-slate-400">
          <Monitor size={22} className="mx-auto mb-2 opacity-30" />
          <p className="text-sm">{cfg.label}</p>
        </div>
      )}

      {/* Referee row */}
      <div className="px-4 py-2 border-t border-slate-100 flex items-center gap-1.5 text-xs text-slate-500">
        <Shield size={11} className="text-slate-400 shrink-0" />
        <span className="truncate">{session.referee_name || 'Arbitre non assigné'}</span>
      </div>

      {/* Upcoming bouts for this tatami */}
      {expanded && nextSlots.length > 0 && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-2 space-y-1.5">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Prochains bouts</div>
          {nextSlots.map(slot => (
            <div key={slot.id} className="flex items-center gap-2 text-xs">
              <span className="text-slate-400 font-mono w-10 shrink-0">{formatScheduledTime(slot.scheduled_time)}</span>
              <span className="text-slate-600 truncate flex-1">{slot.red_athlete} vs {slot.blue_athlete}</span>
              <span className="text-slate-400 truncate max-w-[80px]">{slot.category_name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Upcoming Bouts Panel ─────────────────────────────────────────────────────

function UpcomingBoutsPanel({ slots, tatamiFilter }: { slots: MatchSlot[]; tatamiFilter: number | null }) {
  const filtered = tatamiFilter
    ? slots.filter(s => s.tatami_number === tatamiFilter)
    : slots;
  const upcoming = filtered
    .filter(s => s.slot_status === 'scheduled' || s.slot_status === 'in_progress')
    .sort((a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime())
    .slice(0, 20);

  const slotStatusConfig = {
    scheduled:   { label: 'Planifié',  color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200' },
    in_progress: { label: 'En cours',  color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
    completed:   { label: 'Terminé',   color: 'text-slate-500',   bg: 'bg-slate-100',  border: 'border-slate-200' },
    cancelled:   { label: 'Annulé',    color: 'text-rose-600',    bg: 'bg-rose-50',    border: 'border-rose-200' },
  };

  if (upcoming.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-slate-400 shadow-sm">
        <Calendar size={24} className="mx-auto mb-2 opacity-30" />
        <p className="text-sm">Aucun bout programmé</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Calendar size={15} className="text-orange-500" />
          <span className="font-bold text-slate-800 text-sm">Prochains bouts programmés</span>
        </div>
        <span className="text-xs text-slate-400">{upcoming.length} bout{upcoming.length > 1 ? 's' : ''}</span>
      </div>
      <div className="divide-y divide-slate-50 max-h-[420px] overflow-y-auto">
        {upcoming.map(slot => {
          const cfg = slotStatusConfig[slot.slot_status] ?? slotStatusConfig.scheduled;
          return (
            <div key={slot.id} className={`px-4 py-2.5 flex items-center gap-3 hover:bg-slate-50 transition-colors ${slot.slot_status === 'in_progress' ? 'bg-emerald-50/40' : ''}`}>
              <div className="text-slate-400 font-mono text-xs w-12 shrink-0">
                {formatScheduledTime(slot.scheduled_time)}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Monitor size={11} className="text-slate-400" />
                <span className="text-xs font-semibold text-slate-600">T{slot.tatami_number}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium text-slate-700 truncate">
                  <span className="text-red-500">🔴</span> {slot.red_athlete}
                  <span className="text-slate-400 mx-1">vs</span>
                  <span className="text-blue-500">🔵</span> {slot.blue_athlete}
                </div>
                <div className="text-xs text-slate-400 truncate">{slot.category_name} — {slot.round_name}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                {cfg.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Protests Alert Panel ─────────────────────────────────────────────────────

function ProtestsPanel({ protests }: { protests: CompetitionProtest[] }) {
  const open = protests.filter(p => p.status === 'pending' || p.status === 'under_review');
  if (open.length === 0) return null;
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <AlertTriangle size={15} className="text-amber-600" />
        <span className="font-bold text-amber-800 text-sm">{open.length} protestation{open.length > 1 ? 's' : ''} en attente</span>
      </div>
      <div className="space-y-1.5">
        {open.slice(0, 5).map(p => (
          <div key={p.id} className="flex items-center gap-2 text-xs text-amber-700">
            <Flag size={11} className="shrink-0" />
            <span className="truncate">
              {p.category_name ? `${p.category_name}` : 'Catégorie inconnue'}
              {p.tatami_number ? ` — Tatami ${p.tatami_number}` : ''}
            </span>
            <span className="ml-auto text-amber-500 shrink-0">{p.status === 'under_review' ? 'En revue' : 'En attente'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionDirectorDashboardPage() {
  const supabase = createClient();
  const { user } = useAuth();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [protests, setProtests] = useState<CompetitionProtest[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [tatamiFilter, setTatamiFilter] = useState<number | null>(null);
  const [activePanel, setActivePanel] = useState<'tatamis' | 'schedule'>('tatamis');
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const realtimeRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Online/offline
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      setIsOnline(navigator.onLine);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      }
    };
  }, []);

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, status')
        .in('status', ['active', 'ongoing', 'published', 'in_progress'])
        .order('date_start', { ascending: false })
        .limit(20);
      if (data && data.length > 0) {
        setCompetitions(data);
        setSelectedCompId(data[0].id);
      } else {
        // fallback: all competitions
        const { data: all } = await supabase
          .from('competitions')
          .select('id, name, date_start, status')
          .order('date_start', { ascending: false })
          .limit(20);
        if (all && all.length > 0) {
          setCompetitions(all);
          setSelectedCompId(all[0].id);
        }
      }
    };
    fetchComps();
  }, []);

  // Fetch data for selected competition
  const fetchData = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    try {
      const [sessRes, slotsRes, protestsRes] = await Promise.all([
        supabase
          .from('tatami_sessions')
          .select('*')
          .eq('competition_id', selectedCompId)
          .order('tatami_number'),
        supabase
          .from('tatami_match_slots')
          .select('*')
          .eq('competition_id', selectedCompId)
          .in('slot_status', ['scheduled', 'in_progress'])
          .order('scheduled_time'),
        supabase
          .from('competition_protests')
          .select('id, competition_id, status, created_at')
          .eq('competition_id', selectedCompId)
          .in('status', ['pending', 'under_review']),
      ]);

      if (sessRes.data) {
        setSessions(sessRes.data);
        const timers: Record<string, number> = {};
        sessRes.data.forEach((s: TatamiSession) => {
          timers[s.id] = s.time_remaining_secs ?? ROUND_DURATION;
        });
        setLocalTimers(timers);
      }
      if (slotsRes.data) setMatchSlots(slotsRes.data);
      if (protestsRes.data) setProtests(protestsRes.data);
      setLastSync(new Date());
    } finally {
      setLoading(false);
    }
  }, [selectedCompId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Local timer countdown
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setLocalTimers(prev => {
        const next = { ...prev };
        sessions.forEach(s => {
          if (s.is_running && s.tatami_status === 'active') {
            next[s.id] = Math.max(0, (next[s.id] ?? 0) - 1);
          }
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sessions]);

  // Realtime subscription
  useEffect(() => {
    if (!selectedCompId) return;
    if (realtimeRef.current) supabase.removeChannel(realtimeRef.current);

    const channel = supabase
      .channel(`director-dashboard-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tatami_sessions',
        filter: `competition_id=eq.${selectedCompId}`,
      }, (payload) => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 800);
        if (payload.eventType === 'INSERT') {
          setSessions(prev => [...prev, payload.new as TatamiSession]);
          setLocalTimers(prev => ({ ...prev, [(payload.new as TatamiSession).id]: (payload.new as TatamiSession).time_remaining_secs }));
        } else if (payload.eventType === 'UPDATE') {
          setSessions(prev => prev.map(s => s.id === (payload.new as TatamiSession).id ? payload.new as TatamiSession : s));
          setLocalTimers(prev => ({ ...prev, [(payload.new as TatamiSession).id]: (payload.new as TatamiSession).time_remaining_secs }));
        } else if (payload.eventType === 'DELETE') {
          setSessions(prev => prev.filter(s => s.id !== (payload.old as TatamiSession).id));
        }
        setLastSync(new Date());
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tatami_match_slots',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        fetchData();
      })
      .subscribe();

    realtimeRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId]);

  // Filtered sessions
  const filteredSessions = sessions.filter(s => {
    if (statusFilter !== 'all' && s.tatami_status !== statusFilter) return false;
    if (tatamiFilter !== null && s.tatami_number !== tatamiFilter) return false;
    return true;
  });

  // KPIs
  const activeTatamis = sessions.filter(s => s.tatami_status === 'active').length;
  const idleTatamis = sessions.filter(s => s.tatami_status === 'idle').length;
  const breakTatamis = sessions.filter(s => s.tatami_status === 'break').length;
  const scheduledBouts = matchSlots.filter(s => s.slot_status === 'scheduled').length;
  const inProgressBouts = matchSlots.filter(s => s.slot_status === 'in_progress').length;
  const openProtests = protests.filter(p => p.status === 'pending' || p.status === 'under_review').length;

  const uniqueTatamis = Array.from(new Set(sessions.map(s => s.tatami_number))).sort((a, b) => a - b);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-screen-2xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <Trophy size={18} className="text-orange-500" />
              <h1 className="text-xl font-black text-slate-900">Tableau de Bord Directeur</h1>
              {realtimePulse && <Zap size={14} className="text-orange-400 animate-bounce" />}
            </div>
            <p className="text-sm text-slate-500">Vue multi-tatamis en temps réel — tous les tatamis simultanément</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Online indicator */}
            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
              isOnline ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}>
              {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isOnline ? 'Connecté' : 'Hors ligne'}
            </div>
            {lastSync && (
              <div className="flex items-center gap-1 text-xs text-slate-400">
                <Clock size={11} />
                {lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </div>
            )}
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* Competition selector */}
        {competitions.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition :</span>
            {competitions.map(c => (
              <button
                key={c.id}
                onClick={() => setSelectedCompId(c.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  selectedCompId === c.id
                    ? 'bg-orange-500 border-orange-500 text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-orange-300'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        {/* KPI row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiCard label="Tatamis actifs" value={activeTatamis} icon={Activity} color="bg-emerald-500" />
          <KpiCard label="En pause" value={breakTatamis} icon={PauseCircle} color="bg-amber-500" />
          <KpiCard label="Inactifs" value={idleTatamis} icon={Monitor} color="bg-slate-400" />
          <KpiCard label="Bouts planifiés" value={scheduledBouts} icon={Calendar} color="bg-blue-500" />
          <KpiCard label="Bouts en cours" value={inProgressBouts} icon={PlayCircle} color="bg-orange-500" />
          <KpiCard label="Protestations" value={openProtests} icon={AlertTriangle} color={openProtests > 0 ? 'bg-rose-500' : 'bg-slate-300'} />
        </div>

        {/* Protests alert */}
        {openProtests > 0 && <ProtestsPanel protests={protests} />}

        {/* Tabs */}
        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 w-fit shadow-sm">
          {[
            { key: 'tatamis', label: 'Tatamis Live', icon: Monitor },
            { key: 'schedule', label: 'Programme', icon: Calendar },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActivePanel(tab.key as 'tatamis' | 'schedule')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activePanel === tab.key
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <tab.icon size={13} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-2 flex-wrap">
          <Filter size={13} className="text-slate-400" />
          {/* Status filter */}
          <div className="flex items-center gap-1 flex-wrap">
            {[
              { key: 'all', label: 'Tous' },
              { key: 'active', label: 'Actifs' },
              { key: 'break', label: 'Pause' },
              { key: 'idle', label: 'Inactifs' },
              { key: 'closed', label: 'Fermés' },
            ].map(f => (
              <button
                key={f.key}
                onClick={() => setStatusFilter(f.key)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  statusFilter === f.key
                    ? 'bg-slate-800 border-slate-800 text-white' :'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Tatami filter */}
          {uniqueTatamis.length > 1 && (
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-xs text-slate-400">|</span>
              <button
                onClick={() => setTatamiFilter(null)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  tatamiFilter === null
                    ? 'bg-slate-800 border-slate-800 text-white' :'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                }`}
              >
                Tous tatamis
              </button>
              {uniqueTatamis.map(n => (
                <button
                  key={n}
                  onClick={() => setTatamiFilter(n)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                    tatamiFilter === n
                      ? 'bg-orange-500 border-orange-500 text-white' :'bg-white border-slate-200 text-slate-500 hover:border-orange-200'
                  }`}
                >
                  T{n}
                </button>
              ))}
            </div>
          )}

          {/* View mode (tatamis tab only) */}
          {activePanel === 'tatamis' && (
            <div className="ml-auto flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-600'}`}
              >
                <LayoutGrid size={13} />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-md transition-colors ${viewMode === 'list' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-600'}`}
              >
                <List size={13} />
              </button>
            </div>
          )}
        </div>

        {/* Main content */}
        {loading && sessions.length === 0 ? (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <RefreshCw size={20} className="animate-spin mr-2" />
            <span className="text-sm">Chargement des données...</span>
          </div>
        ) : activePanel === 'tatamis' ? (
          <>
            {filteredSessions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 shadow-sm">
                <Monitor size={32} className="mx-auto mb-3 opacity-20" />
                <p className="font-medium text-slate-500">Aucun tatami trouvé</p>
                <p className="text-sm mt-1">Sélectionnez une compétition ou modifiez les filtres</p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredSessions.map(session => (
                  <DirectorTatamiCard
                    key={session.id}
                    session={session}
                    localTime={localTimers[session.id] ?? session.time_remaining_secs ?? ROUND_DURATION}
                    upcomingSlots={matchSlots}
                  />
                ))}
              </div>
            ) : (
              /* List view */
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Tatami</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Catégorie</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Score</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Temps</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Arbitre</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide hidden xl:table-cell">Prochain bout</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSessions.map(session => {
                        const cfg = statusConfig[session.tatami_status] ?? statusConfig.idle;
                        const localTime = localTimers[session.id] ?? session.time_remaining_secs ?? ROUND_DURATION;
                        const redLeads = session.red_score > session.blue_score;
                        const blueLeads = session.blue_score > session.red_score;
                        const isLow = localTime <= 30 && session.is_running;
                        const nextSlot = matchSlots.find(s => s.tatami_number === session.tatami_number && s.slot_status === 'scheduled');
                        return (
                          <tr key={session.id} className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${session.tatami_status === 'active' ? 'bg-emerald-50/20' : ''}`}>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full ${cfg.dot} ${session.tatami_status === 'active' && session.is_running ? 'animate-pulse' : ''}`} />
                                <span className="font-bold text-slate-800">{session.tatami_name || `T${session.tatami_number}`}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>{cfg.label}</span>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 hidden sm:table-cell">{session.category_name || '—'}</td>
                            <td className="px-4 py-3">
                              {session.tatami_status === 'active' ? (
                                <div className="flex items-center gap-2 text-xs font-bold">
                                  <span className={redLeads ? 'text-red-600' : 'text-slate-600'}>🔴 {session.red_score}</span>
                                  <span className="text-slate-300">—</span>
                                  <span className={blueLeads ? 'text-blue-600' : 'text-slate-600'}>🔵 {session.blue_score}</span>
                                </div>
                              ) : <span className="text-slate-400 text-xs">—</span>}
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              {session.tatami_status === 'active' ? (
                                <div className="flex items-center gap-2 min-w-[90px]">
                                  <span className={`font-mono text-sm font-bold ${isLow ? 'text-rose-600' : 'text-slate-700'}`}>{formatTime(localTime)}</span>
                                  <div className="flex-1"><TimeProgressBar remaining={localTime} total={ROUND_DURATION} isRunning={session.is_running} /></div>
                                </div>
                              ) : <span className="text-slate-400 text-xs">—</span>}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-500 hidden lg:table-cell">
                              <div className="flex items-center gap-1.5">
                                <Shield size={11} className="text-slate-400" />
                                {session.referee_name || <span className="italic text-slate-400">Non assigné</span>}
                              </div>
                            </td>
                            <td className="px-4 py-3 hidden xl:table-cell">
                              {nextSlot ? (
                                <div className="text-xs text-slate-600">
                                  <span className="font-mono text-slate-400 mr-1">{formatScheduledTime(nextSlot.scheduled_time)}</span>
                                  <span className="truncate">{nextSlot.red_athlete} vs {nextSlot.blue_athlete}</span>
                                </div>
                              ) : <span className="text-slate-400 text-xs">—</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Schedule panel */
          <UpcomingBoutsPanel slots={matchSlots} tatamiFilter={tatamiFilter} />
        )}

        {/* Footer sync info */}
        <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-200">
          <div className="flex items-center gap-1.5">
            <Activity size={11} />
            <span>Mise à jour en temps réel via Supabase Realtime</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Eye size={11} />
            <span>{filteredSessions.length} tatami{filteredSessions.length > 1 ? 's' : ''} affichés</span>
          </div>
        </div>
      </div>
    </div>
  );
}
