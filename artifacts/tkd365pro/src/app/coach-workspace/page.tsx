'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import {
  Users, Calendar, Bell, Wifi, WifiOff, Settings, Play, Target, Trophy,
  RefreshCw, X, AlertCircle, Search, MapPin, ChevronRight, Swords } from
'lucide-react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import {
  AlertPreferences,
  DEFAULT_ALERT_PREFERENCES,
  ALERT_PREFS_EVENT,
  loadAlertPreferences } from
'@/lib/alertPreferences';

// ─── Types ────────────────────────────────────────────────────────────────────
type AlertKind = 'starting' | 'score' | 'final';

interface TeamAthlete {
  id: string;
  name: string;
  licenseNo: string;
  club: string;
  belt: string;
  status: string;
  category: string;
  weight: string;
}

interface TeamMatch {
  id: string;
  competitionId: string;
  roundName: string;
  matchNumber: number | null;
  tatami: number | null;
  scheduledTime: string | null;
  redAthleteId: string | null;
  redName: string;
  redScore: number;
  blueAthleteId: string | null;
  blueName: string;
  blueScore: number;
  winnerSide: string | null;
  matchStatus: string;
  updatedAt: string | null;
}

interface TeamAlert {
  key: string;
  kind: AlertKind;
  matchId: string;
  competitionId: string;
  title: string;
  message: string;
  at: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const MATCH_COLUMNS =
'id, competition_id, round_name, match_number, tatami, scheduled_time, red_athlete_id, red_name, red_score, blue_athlete_id, blue_name, blue_score, winner_side, match_status, updated_at';

const KIND_CONFIG: Record<AlertKind, {label: string;icon: React.ElementType;badge: string;iconWrap: string;}> = {
  starting: { label: 'Début imminent', icon: Play, badge: 'bg-orange-100 text-orange-700', iconWrap: 'bg-orange-50 border-orange-200 text-orange-600' },
  score: { label: 'Score enregistré', icon: Target, badge: 'bg-blue-100 text-blue-700', iconWrap: 'bg-blue-50 border-blue-200 text-blue-600' },
  final: { label: 'Résultat final', icon: Trophy, badge: 'bg-emerald-100 text-emerald-700', iconWrap: 'bg-emerald-50 border-emerald-200 text-emerald-600' }
};

const STATUS_CONFIG: Record<string, {label: string;cls: string;}> = {
  scheduled: { label: 'Programmé', cls: 'bg-slate-100 text-slate-700' },
  in_progress: { label: 'En cours', cls: 'bg-orange-100 text-orange-700' },
  completed: { label: 'Terminé', cls: 'bg-emerald-100 text-emerald-700' },
  cancelled: { label: 'Annulé', cls: 'bg-red-100 text-red-700' }
};

const STARTING_WINDOW_MS = 15 * 60 * 1000;
const MAX_ALERTS = 15;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function normalize(s: string | null | undefined): string {
  return (s ?? '').trim().toLowerCase();
}

function timeAgo(ts: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}j`;
}

function formatDateTime(ts: string | null): string {
  if (!ts) return 'Horaire à définir';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return 'Horaire à définir';
  return d.toLocaleString('fr-FR', {
    weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC'
  });
}

function mapMatch(r: any): TeamMatch {
  return {
    id: r.id,
    competitionId: r.competition_id,
    roundName: r.round_name ?? '',
    matchNumber: r.match_number ?? null,
    tatami: r.tatami ?? null,
    scheduledTime: r.scheduled_time ?? null,
    redAthleteId: r.red_athlete_id ?? null,
    redName: r.red_name ?? '',
    redScore: r.red_score ?? 0,
    blueAthleteId: r.blue_athlete_id ?? null,
    blueName: r.blue_name ?? '',
    blueScore: r.blue_score ?? 0,
    winnerSide: r.winner_side ?? null,
    matchStatus: r.match_status ?? 'scheduled',
    updatedAt: r.updated_at ?? null
  };
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function CoachWorkspacePage() {
  const { user, profile, loading: authLoading } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();

  const [athletes, setAthletes] = useState<TeamAthlete[]>([]);
  const [matches, setMatches] = useState<TeamMatch[]>([]);
  const [alerts, setAlerts] = useState<TeamAlert[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [search, setSearch] = useState('');
  const [matchFilter, setMatchFilter] = useState<'upcoming' | 'live' | 'done'>('upcoming');
  const [prefs, setPrefs] = useState<AlertPreferences>(DEFAULT_ALERT_PREFERENCES);
  const [, setTick] = useState(0);

  const athletesRef = useRef<TeamAthlete[]>([]);
  const snapshotRef = useRef<Map<string, TeamMatch>>(new Map());

  const userId = user?.id ?? null;
  const fullName = profile?.fullName ?? null;

  // Does this match involve one of the coach's athletes?
  const findTeamAthlete = useCallback((m: TeamMatch): TeamAthlete | null => {
    for (const a of athletesRef.current) {
      if (m.redAthleteId === a.id || m.blueAthleteId === a.id) return a;
      const n = normalize(a.name);
      if (n && (normalize(m.redName) === n || normalize(m.blueName) === n)) return a;
    }
    return null;
  }, []);

  const buildAlert = useCallback((m: TeamMatch, kind: AlertKind, athleteName: string, at?: string): TeamAlert => {
    const red = m.redName || 'À déterminer';
    const blue = m.blueName || 'À déterminer';
    const where = [m.roundName, m.tatami ? `Tatami ${m.tatami}` : null].filter(Boolean).join(' · ');
    const versus = `${red} vs ${blue}`;
    const when = at ?? m.updatedAt ?? new Date().toISOString();

    if (kind === 'starting') {
      return {
        key: `${m.id}:starting`, kind, matchId: m.id, competitionId: m.competitionId, at: when,
        title: `Le combat de ${athleteName} va commencer`,
        message: `${versus}${where ? ` — ${where}` : ''}`
      };
    }
    if (kind === 'score') {
      return {
        key: `${m.id}:score:${m.redScore}-${m.blueScore}`, kind, matchId: m.id, competitionId: m.competitionId, at: when,
        title: `Score enregistré : ${m.redScore} - ${m.blueScore}`,
        message: `${versus}${where ? ` — ${where}` : ''}`
      };
    }
    const winner = m.winnerSide === 'red' ? red : m.winnerSide === 'blue' ? blue : null;
    return {
      key: `${m.id}:final`, kind, matchId: m.id, competitionId: m.competitionId, at: when,
      title: winner ? `Résultat final : victoire de ${winner}` : 'Résultat final : égalité',
      message: `${versus} (${m.redScore} - ${m.blueScore})${where ? ` — ${where}` : ''}`
    };
  }, []);

  const pushAlerts = useCallback((incoming: TeamAlert[]) => {
    if (incoming.length === 0) return;
    setAlerts((prev) => {
      const keys = new Set(prev.map((a) => a.key));
      const fresh = incoming.filter((a) => !keys.has(a.key));
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev].
      sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).
      slice(0, MAX_ALERTS);
    });
  }, []);

  // Load roster + team matches
  const loadWorkspace = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    const supabase = createClient();
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) throw new Error('Session expirée. Veuillez vous reconnecter.');

      const roster = new Map<string, TeamAthlete>();
      const toAthlete = (a: any): TeamAthlete => ({
        id: a.id,
        name: a.name ?? '',
        licenseNo: a.license_no ?? '',
        club: a.club ?? '',
        belt: a.belt ?? '',
        status: a.status ?? '',
        category: a.category ?? '',
        weight: a.weight ?? ''
      });

      const { data: rosterRows, error: rosterErr } = await supabase.
      from('coach_athlete_roster').
      select('athlete_id, athletes:athlete_id (id, name, license_no, club, belt, status, category, weight)').
      eq('coach_id', userId).
      eq('is_active', true);
      if (rosterErr) throw new Error(rosterErr.message);
      (rosterRows ?? []).forEach((r: any) => {
        const a = Array.isArray(r.athletes) ? r.athletes[0] : r.athletes;
        if (a?.id) roster.set(a.id, toAthlete(a));
      });

      if (fullName?.trim()) {
        const { data: byName, error: nameErr } = await supabase.
        from('athletes').
        select('id, name, license_no, club, belt, status, category, weight').
        ilike('coach', fullName.trim());
        if (nameErr) throw new Error(nameErr.message);
        (byName ?? []).forEach((a: any) => {
          if (!roster.has(a.id)) roster.set(a.id, toAthlete(a));
        });
      }

      const list = Array.from(roster.values()).sort((a, b) => a.name.localeCompare(b.name));
      athletesRef.current = list;
      setAthletes(list);

      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data: matchRows, error: matchErr } = await supabase.
      from('kyorugi_matches').
      select(MATCH_COLUMNS).
      or(`match_status.in.(scheduled,in_progress),updated_at.gte.${since}`).
      order('scheduled_time', { ascending: true }).
      limit(500);
      if (matchErr) throw new Error(matchErr.message);

      snapshotRef.current = new Map();
      const mine: TeamMatch[] = [];
      const initial: TeamAlert[] = [];
      const now = Date.now();
      (matchRows ?? []).map(mapMatch).forEach((m) => {
        snapshotRef.current.set(m.id, m);
        const a = findTeamAthlete(m);
        if (!a) return;
        mine.push(m);
        if (m.matchStatus === 'in_progress') {
          initial.push(buildAlert(m, 'starting', a.name));
          if (m.redScore + m.blueScore > 0) initial.push(buildAlert(m, 'score', a.name));
        } else if (m.matchStatus === 'completed') {
          initial.push(buildAlert(m, 'final', a.name));
        } else if (m.matchStatus === 'scheduled' && m.scheduledTime) {
          const diff = new Date(m.scheduledTime).getTime() - now;
          if (diff <= STARTING_WINDOW_MS && diff > -STARTING_WINDOW_MS) initial.push(buildAlert(m, 'starting', a.name));
        }
      });
      setMatches(mine);
      setAlerts([]);
      pushAlerts(initial);
    } catch (e: any) {
      setError(e?.message || 'Impossible de charger votre espace de travail.');
    } finally {
      setLoading(false);
    }
  }, [userId, fullName, findTeamAthlete, buildAlert, pushAlerts]);

  useEffect(() => {
    if (authLoading || guardLoading || !isAuthorized) return;
    loadWorkspace();
  }, [authLoading, guardLoading, isAuthorized, loadWorkspace]);

  // Alert preferences (frontend-only)
  useEffect(() => {
    const sync = () => setPrefs(loadAlertPreferences(userId));
    sync();
    window.addEventListener(ALERT_PREFS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ALERT_PREFS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  // Realtime: keep team matches + alerts in sync
  useEffect(() => {
    if (!userId || !isAuthorized) return;
    const supabase = createClient();
    const channel = supabase.
    channel(`coach-workspace:${userId}`).
    on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, (payload) => {
      if (payload.eventType === 'DELETE') {
        const oldId = (payload.old as any)?.id;
        if (!oldId) return;
        snapshotRef.current.delete(oldId);
        setMatches((cur) => cur.filter((m) => m.id !== oldId));
        return;
      }
      const incoming = mapMatch(payload.new);
      const prev = snapshotRef.current.get(incoming.id);
      const merged: TeamMatch = prev ? { ...prev, ...incoming } : incoming;
      snapshotRef.current.set(merged.id, merged);

      const a = findTeamAthlete(merged);
      if (!a) return;

      setMatches((cur) => {
        const exists = cur.some((m) => m.id === merged.id);
        return exists ? cur.map((m) => m.id === merged.id ? merged : m) : [...cur, merged];
      });

      const out: TeamAlert[] = [];
      const nowIso = new Date().toISOString();
      const statusChanged = !prev || prev.matchStatus !== merged.matchStatus;
      const scoreChanged = !!prev && (prev.redScore !== merged.redScore || prev.blueScore !== merged.blueScore);
      if (statusChanged && merged.matchStatus === 'in_progress') out.push(buildAlert(merged, 'starting', a.name, nowIso));
      if (scoreChanged && merged.matchStatus !== 'completed') out.push(buildAlert(merged, 'score', a.name, nowIso));
      if (statusChanged && merged.matchStatus === 'completed') out.push(buildAlert(merged, 'final', a.name, nowIso));
      pushAlerts(out);
    }).
    subscribe((status) => setConnected(status === 'SUBSCRIBED'));

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, isAuthorized, findTeamAthlete, buildAlert, pushAlerts]);

  // "Starting soon" re-evaluation + relative time refresh
  useEffect(() => {
    if (!isAuthorized) return;
    const id = setInterval(() => {
      setTick((t) => t + 1);
      const now = Date.now();
      const out: TeamAlert[] = [];
      snapshotRef.current.forEach((m) => {
        if (m.matchStatus !== 'scheduled' || !m.scheduledTime) return;
        const diff = new Date(m.scheduledTime).getTime() - now;
        if (diff > STARTING_WINDOW_MS || diff <= 0) return;
        const a = findTeamAthlete(m);
        if (a) out.push(buildAlert(m, 'starting', a.name, new Date().toISOString()));
      });
      pushAlerts(out);
    }, 30000);
    return () => clearInterval(id);
  }, [isAuthorized, findTeamAthlete, buildAlert, pushAlerts]);

  // Derived data
  const filteredAthletes = useMemo(() => {
    const q = normalize(search);
    if (!q) return athletes;
    return athletes.filter((a) =>
    normalize(a.name).includes(q) || normalize(a.club).includes(q) || normalize(a.licenseNo).includes(q)
    );
  }, [athletes, search]);

  const matchesByAthlete = useMemo(() => {
    const map = new Map<string, number>();
    matches.forEach((m) => {
      if (m.matchStatus === 'completed' || m.matchStatus === 'cancelled') return;
      const a = findTeamAthlete(m);
      if (a) map.set(a.id, (map.get(a.id) ?? 0) + 1);
    });
    return map;
  }, [matches, findTeamAthlete]);

  const shownMatches = useMemo(() => {
    const filtered = matches.filter((m) => {
      if (matchFilter === 'live') return m.matchStatus === 'in_progress';
      if (matchFilter === 'done') return m.matchStatus === 'completed';
      return m.matchStatus === 'scheduled';
    });
    return filtered.sort((a, b) => {
      const ta = a.scheduledTime ? new Date(a.scheduledTime).getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.scheduledTime ? new Date(b.scheduledTime).getTime() : Number.MAX_SAFE_INTEGER;
      return matchFilter === 'done' ? tb - ta : ta - tb;
    });
  }, [matches, matchFilter]);

  const liveCount = matches.filter((m) => m.matchStatus === 'in_progress').length;
  const upcomingCount = matches.filter((m) => m.matchStatus === 'scheduled').length;
  const visibleAlerts = alerts.filter((a) => !dismissed.includes(a.key) && prefs[a.kind]);
  const allMuted = !prefs.starting && !prefs.score && !prefs.final;

  if (authLoading || guardLoading || !isAuthorized) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="max-w-7xl mx-auto px-4 py-10 animate-pulse space-y-4">
          <div className="h-8 w-64 bg-navy-100 rounded-lg" />
          <div className="h-40 bg-navy-100 rounded-2xl" />
        </div>
      </div>);

  }

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-800 text-navy-900">Mon espace coach</h1>
            <p className="text-sm text-navy-500 mt-0.5">
              Vos athlètes, leurs combats programmés et les alertes en direct de votre équipe.
            </p>
          </div>
          <button
            onClick={loadWorkspace}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-navy-200 text-sm font-600 text-navy-700 hover:bg-navy-50 disabled:opacity-60 min-h-[40px]">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {error &&
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700" role="alert">
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-700">Chargement impossible</p>
              <p className="mt-0.5">{error}</p>
            </div>
          </div>
        }

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
          { label: 'Athlètes', value: athletes.length, icon: Users, cls: 'bg-blue-50 text-blue-600 border-blue-200' },
          { label: 'Combats à venir', value: upcomingCount, icon: Calendar, cls: 'bg-slate-50 text-slate-600 border-slate-200' },
          { label: 'En cours', value: liveCount, icon: Swords, cls: 'bg-orange-50 text-orange-600 border-orange-200' },
          { label: 'Alertes actives', value: visibleAlerts.length, icon: Bell, cls: 'bg-emerald-50 text-emerald-600 border-emerald-200' }].
          map((k) => {
            const KIcon = k.icon;
            return (
              <div key={k.label} className="bg-white rounded-xl border border-navy-100 card-shadow p-4 flex items-center gap-3">
                <div className={`w-10 h-10 rounded-lg border flex items-center justify-center ${k.cls}`}>
                  <KIcon size={18} />
                </div>
                <div>
                  <p className="text-xl font-800 text-navy-900 leading-none">{loading ? '–' : k.value}</p>
                  <p className="text-xs text-navy-500 mt-1">{k.label}</p>
                </div>
              </div>);

          })}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Left column: athletes + matches */}
          <div className="xl:col-span-2 space-y-6">
            {/* Athletes */}
            <section className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden" aria-label="Mes athlètes">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-navy-100">
                <div className="flex items-center gap-2">
                  <Users size={16} className="text-primary-600" />
                  <h2 className="text-sm font-700 text-navy-800">Mes athlètes</h2>
                  <span className="text-xs text-navy-400">({athletes.length})</span>
                </div>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher…"
                    aria-label="Rechercher un athlète"
                    className="pl-8 pr-3 py-2 text-sm rounded-lg border border-navy-200 focus:outline-none focus:ring-2 focus:ring-primary-500 w-48 min-h-[36px]" />
                </div>
              </div>

              {loading ?
              <div className="p-4 space-y-2 animate-pulse">
                  {[0, 1, 2].map((i) => <div key={i} className="h-12 bg-navy-50 rounded-xl" />)}
                </div> :
              filteredAthletes.length === 0 ?
              <div className="px-4 py-10 text-center">
                  <Users size={26} className="mx-auto text-navy-200 mb-2" />
                  <p className="text-sm font-600 text-navy-600">
                    {athletes.length === 0 ? 'Aucun athlète rattaché à votre équipe' : 'Aucun résultat'}
                  </p>
                  {athletes.length === 0 &&
                <p className="text-xs text-navy-400 mt-1">
                      Ajoutez des athlètes depuis la <Link href="/coach-athlete-matching" className="text-primary-600 font-600 hover:underline">mise en relation coach-athlète</Link>.
                    </p>
                }
                </div> :

              <ul className="divide-y divide-navy-50 max-h-[360px] overflow-y-auto">
                  {filteredAthletes.map((a) => {
                  const upcoming = matchesByAthlete.get(a.id) ?? 0;
                  return (
                    <li key={a.id} className="flex items-center gap-3 px-4 py-3 hover:bg-navy-50/50">
                        <div className="w-9 h-9 rounded-full bg-primary-50 border border-primary-200 text-primary-700 flex items-center justify-center text-sm font-700 shrink-0">
                          {a.name.charAt(0).toUpperCase() || '?'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-700 text-navy-800 truncate">{a.name}</p>
                          <p className="text-xs text-navy-500 truncate">
                            {[a.club, a.belt && `Ceinture ${a.belt}`, a.category, a.weight].filter(Boolean).join(' · ') || 'Informations non renseignées'}
                          </p>
                        </div>
                        {a.licenseNo &&
                      <span className="hidden sm:inline text-[11px] text-navy-400 font-500">{a.licenseNo}</span>
                      }
                        <span className={`text-[11px] font-600 px-2 py-1 rounded-full shrink-0 ${upcoming > 0 ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-500'}`}>
                          {upcoming > 0 ? `${upcoming} combat${upcoming > 1 ? 's' : ''}` : 'Aucun combat'}
                        </span>
                      </li>);

                })}
                </ul>
              }
            </section>

            {/* Matches */}
            <section className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden" aria-label="Combats de l'équipe">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-navy-100">
                <div className="flex items-center gap-2">
                  <Calendar size={16} className="text-primary-600" />
                  <h2 className="text-sm font-700 text-navy-800">Combats de mon équipe</h2>
                </div>
                <div className="flex gap-1 bg-navy-50 p-1 rounded-lg" role="tablist">
                  {([
                  { id: 'upcoming', label: 'À venir' },
                  { id: 'live', label: 'En cours' },
                  { id: 'done', label: 'Terminés' }] as const).
                  map((t) =>
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={matchFilter === t.id}
                    onClick={() => setMatchFilter(t.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-600 min-h-[32px] transition-colors ${matchFilter === t.id ? 'bg-white text-primary-700 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
                      {t.label}
                    </button>
                  )}
                </div>
              </div>

              {loading ?
              <div className="p-4 space-y-2 animate-pulse">
                  {[0, 1, 2].map((i) => <div key={i} className="h-16 bg-navy-50 rounded-xl" />)}
                </div> :
              shownMatches.length === 0 ?
              <div className="px-4 py-10 text-center">
                  <Calendar size={26} className="mx-auto text-navy-200 mb-2" />
                  <p className="text-sm font-600 text-navy-600">Aucun combat dans cette catégorie</p>
                  <p className="text-xs text-navy-400 mt-1">Les combats de vos athlètes apparaîtront ici dès leur programmation.</p>
                </div> :

              <ul className="divide-y divide-navy-50 max-h-[420px] overflow-y-auto">
                  {shownMatches.map((m) => {
                  const st = STATUS_CONFIG[m.matchStatus] ?? STATUS_CONFIG.scheduled;
                  const mine = findTeamAthlete(m);
                  const redMine = mine && (m.redAthleteId === mine.id || normalize(m.redName) === normalize(mine.name));
                  return (
                    <li key={m.id} className="px-4 py-3 hover:bg-navy-50/50">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-navy-500">
                          <span className={`font-700 px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
                          <span>{formatDateTime(m.scheduledTime)}</span>
                          {m.tatami &&
                        <span className="inline-flex items-center gap-1"><MapPin size={11} />Tatami {m.tatami}</span>
                        }
                          {m.roundName && <span>· {m.roundName}</span>}
                        </div>
                        <div className="flex items-center gap-3 mt-2">
                          <div className="flex-1 min-w-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                            <p className={`text-sm truncate text-right ${redMine ? 'font-800 text-red-700' : 'font-600 text-navy-700'}`}>
                              {m.redName || 'À déterminer'}
                            </p>
                            <span className="text-sm font-800 text-navy-900 tabular-nums px-2 py-1 bg-navy-50 rounded-md">
                              {m.redScore} - {m.blueScore}
                            </span>
                            <p className={`text-sm truncate ${mine && !redMine ? 'font-800 text-blue-700' : 'font-600 text-navy-700'}`}>
                              {m.blueName || 'À déterminer'}
                            </p>
                          </div>
                          <Link
                          href={`/live-bracket-view?competitionId=${encodeURIComponent(m.competitionId)}&matchId=${encodeURIComponent(m.id)}`}
                          className="shrink-0 p-2 rounded-lg text-primary-600 hover:bg-primary-50 min-h-[36px] min-w-[36px] flex items-center justify-center"
                          aria-label="Voir le tableau en direct">
                            <ChevronRight size={16} />
                          </Link>
                        </div>
                      </li>);

                })}
                </ul>
              }
            </section>
          </div>

          {/* Right column: realtime alerts */}
          <aside className="xl:col-span-1">
            <section className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden xl:sticky xl:top-20" aria-label="Alertes en direct">
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-navy-100 bg-gradient-to-r from-orange-50 to-white">
                <div className="flex items-center gap-2 min-w-0">
                  <Bell size={16} className="text-orange-600 shrink-0" />
                  <h2 className="text-sm font-700 text-navy-800 truncate">Alertes de l&apos;équipe</h2>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className={`flex items-center gap-1 text-[11px] font-600 px-2 py-1 rounded-full ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {connected ? <Wifi size={11} /> : <WifiOff size={11} />}
                    {connected ? 'En direct' : 'Connexion…'}
                  </span>
                  <Link
                    href="/alert-preferences"
                    className="p-1.5 rounded-lg text-navy-500 hover:bg-navy-100 hover:text-navy-700"
                    aria-label="Préférences d'alertes"
                    title="Préférences d'alertes">
                    <Settings size={15} />
                  </Link>
                </div>
              </div>

              {loading ?
              <div className="p-4 space-y-2 animate-pulse">
                  <div className="h-14 bg-navy-50 rounded-xl" />
                  <div className="h-14 bg-navy-50 rounded-xl" />
                </div> :
              visibleAlerts.length === 0 ?
              <div className="px-4 py-8 text-center">
                  <Bell size={24} className="mx-auto text-navy-200 mb-2" />
                  <p className="text-sm font-600 text-navy-600">
                    {allMuted ? 'Toutes les alertes sont désactivées' : 'Aucune alerte pour le moment'}
                  </p>
                  <p className="text-xs text-navy-400 mt-1">
                    {allMuted ?
                  <>Activez-les dans vos <Link href="/alert-preferences" className="text-primary-600 font-600 hover:underline">préférences</Link>.</> :
                  'Vous serez prévenu dès qu’un combat de vos athlètes commence, qu’un score est saisi ou qu’un résultat est final.'}
                  </p>
                </div> :

              <ul className="divide-y divide-navy-50 max-h-[520px] overflow-y-auto">
                  {visibleAlerts.map((a) => {
                  const cfg = KIND_CONFIG[a.kind];
                  const KIcon = cfg.icon;
                  return (
                    <li key={a.key} className="flex items-start gap-3 px-4 py-3 hover:bg-navy-50/50">
                        <div className={`shrink-0 w-9 h-9 rounded-lg border flex items-center justify-center ${cfg.iconWrap}`}>
                          <KIcon size={15} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[10px] font-700 px-2 py-0.5 rounded-full ${cfg.badge}`}>{cfg.label}</span>
                            <span className="text-[10px] text-navy-400 font-500">{timeAgo(a.at)}</span>
                          </div>
                          <p className="text-sm font-700 text-navy-800 mt-1 leading-snug">{a.title}</p>
                          <p className="text-xs text-navy-500 mt-0.5 leading-relaxed">{a.message}</p>
                          <Link
                          href={`/live-bracket-view?competitionId=${encodeURIComponent(a.competitionId)}&matchId=${encodeURIComponent(a.matchId)}`}
                          className="inline-flex items-center gap-1 mt-2 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-700 hover:bg-primary-700 min-h-[32px]">
                            Voir le tableau <ChevronRight size={12} />
                          </Link>
                        </div>
                        <button
                        onClick={() => setDismissed((d) => [...d, a.key])}
                        className="shrink-0 p-1.5 rounded-lg text-navy-400 hover:bg-navy-100 hover:text-navy-600"
                        aria-label="Ignorer l'alerte">
                          <X size={14} />
                        </button>
                      </li>);

                })}
                </ul>
              }
            </section>
          </aside>
        </div>
      </main>
    </div>);

}
