'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import { Swords, Play, Target, Trophy, X, Wifi, WifiOff, ChevronRight, Settings } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Icon from '@/components/ui/AppIcon';
import {
  AlertPreferences,
  DEFAULT_ALERT_PREFERENCES,
  ALERT_PREFS_EVENT,
  loadAlertPreferences } from
'@/lib/alertPreferences';


// ── Types ─────────────────────────────────────────────────────────────────────
type AlertKind = 'starting' | 'score' | 'final';

interface MatchRow {
  id: string;
  competition_id: string;
  round_name: string | null;
  match_number: number | null;
  tatami: number | null;
  scheduled_time: string | null;
  red_athlete_id: string | null;
  red_name: string | null;
  red_score: number | null;
  blue_athlete_id: string | null;
  blue_name: string | null;
  blue_score: number | null;
  winner_side: string | null;
  match_status: string;
  updated_at: string | null;
}

interface MatchAlert {
  key: string;
  kind: AlertKind;
  matchId: string;
  competitionId: string;
  title: string;
  message: string;
  at: string;
}

interface LiveMatchAlertsProps {
  userId: string | null;
  userEmail: string | null;
  fullName: string | null;
  role: string | null;
}

interface WatchedAthlete {
  id: string;
  name: string;
}

// ── Config ────────────────────────────────────────────────────────────────────
const KIND_CONFIG: Record<AlertKind, { label: string; icon: React.ElementType; badge: string; iconWrap: string }> = {
  starting: { label: 'Début imminent', icon: Play, badge: 'bg-orange-100 text-orange-700', iconWrap: 'bg-orange-50 border-orange-200 text-orange-600' },
  score: { label: 'Score enregistré', icon: Target, badge: 'bg-blue-100 text-blue-700', iconWrap: 'bg-blue-50 border-blue-200 text-blue-600' },
  final: { label: 'Résultat final', icon: Trophy, badge: 'bg-emerald-100 text-emerald-700', iconWrap: 'bg-emerald-50 border-emerald-200 text-emerald-600' }
};

const MATCH_COLUMNS =
'id, competition_id, round_name, match_number, tatami, scheduled_time, red_athlete_id, red_name, red_score, blue_athlete_id, blue_name, blue_score, winner_side, match_status, updated_at';

const STARTING_WINDOW_MS = 15 * 60 * 1000;
const MAX_ALERTS = 12;

function timeAgo(ts: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}j`;
}

function normalize(s: string | null | undefined): string {
  return (s ?? '').trim().toLowerCase();
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function LiveMatchAlerts({ userId, userEmail, fullName, role }: LiveMatchAlertsProps) {
  const [alerts, setAlerts] = useState<MatchAlert[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState(false);
  const [, setTick] = useState(0);
  const [prefs, setPrefs] = useState<AlertPreferences>(DEFAULT_ALERT_PREFERENCES);

  const watchedRef = useRef<WatchedAthlete[]>([]);
  const snapshotRef = useRef<Map<string, MatchRow>>(new Map());

  const isMine = useCallback((m: MatchRow): { mine: boolean; athleteName: string } => {
    const list = watchedRef.current;
    for (const a of list) {
      if (m.red_athlete_id === a.id || m.blue_athlete_id === a.id) return { mine: true, athleteName: a.name };
      const n = normalize(a.name);
      if (n && (normalize(m.red_name) === n || normalize(m.blue_name) === n)) return { mine: true, athleteName: a.name };
    }
    return { mine: false, athleteName: '' };
  }, []);

  const buildAlert = useCallback((m: MatchRow, kind: AlertKind, athleteName: string): MatchAlert => {
    const red = m.red_name || 'À déterminer';
    const blue = m.blue_name || 'À déterminer';
    const where = [m.round_name, m.tatami ? `Tatami ${m.tatami}` : null].filter(Boolean).join(' · ');
    const versus = `${red} vs ${blue}`;
    const at = m.updated_at ?? new Date().toISOString();

    if (kind === 'starting') {
      return {
        key: `${m.id}:starting`, kind, matchId: m.id, competitionId: m.competition_id, at,
        title: `Le combat de ${athleteName} va commencer`,
        message: `${versus}${where ? ` — ${where}` : ''}`
      };
    }
    if (kind === 'score') {
      return {
        key: `${m.id}:score:${m.red_score ?? 0}-${m.blue_score ?? 0}`, kind, matchId: m.id, competitionId: m.competition_id, at,
        title: `Score enregistré : ${m.red_score ?? 0} - ${m.blue_score ?? 0}`,
        message: `${versus}${where ? ` — ${where}` : ''}`
      };
    }
    const winner = m.winner_side === 'red' ? red : m.winner_side === 'blue' ? blue : null;
    return {
      key: `${m.id}:final`, kind, matchId: m.id, competitionId: m.competition_id, at,
      title: winner ? `Résultat final : victoire de ${winner}` : 'Résultat final : égalité',
      message: `${versus} (${m.red_score ?? 0} - ${m.blue_score ?? 0})${where ? ` — ${where}` : ''}`
    };
  }, []);

  const pushAlerts = useCallback((incoming: MatchAlert[]) => {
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

  // Resolve athletes to watch + initial state
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    let cancelled = false;

    async function init() {
      const watched = new Map<string, WatchedAthlete>();
      try {
        if (role === 'coach') {
          const { data: roster } = await supabase.
          from('coach_athlete_roster').
          select('athlete_id, athletes:athlete_id (id, name)').
          eq('coach_id', userId!);
          (roster ?? []).forEach((r: any) => {
            const a = Array.isArray(r.athletes) ? r.athletes[0] : r.athletes;
            if (a?.id) watched.set(a.id, { id: a.id, name: a.name ?? '' });
          });
          if (fullName) {
            const { data: byName } = await supabase.
            from('athletes').
            select('id, name').
            ilike('coach', fullName.trim());
            (byName ?? []).forEach((a: any) => watched.set(a.id, { id: a.id, name: a.name ?? '' }));
          }
        } else {
          if (userEmail) {
            const { data: byEmail } = await supabase.
            from('athletes').
            select('id, name').
            ilike('email', userEmail.trim());
            (byEmail ?? []).forEach((a: any) => watched.set(a.id, { id: a.id, name: a.name ?? '' }));
          }
          if (watched.size === 0 && fullName) {
            const { data: byName } = await supabase.
            from('athletes').
            select('id, name').
            ilike('name', fullName.trim());
            (byName ?? []).forEach((a: any) => watched.set(a.id, { id: a.id, name: a.name ?? '' }));
          }
        }
      } catch {

        // fall through with whatever was resolved
      }
      if (cancelled) return;
      watchedRef.current = Array.from(watched.values());

      try {
        const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
        const { data: rows } = await supabase.
        from('kyorugi_matches').
        select(MATCH_COLUMNS).
        or(`match_status.in.(scheduled,in_progress),updated_at.gte.${since}`).
        order('updated_at', { ascending: false }).
        limit(300);
        if (cancelled) return;

        const initial: MatchAlert[] = [];
        const now = Date.now();
        ((rows ?? []) as MatchRow[]).forEach((m) => {
          snapshotRef.current.set(m.id, m);
          const { mine, athleteName } = isMine(m);
          if (!mine) return;
          if (m.match_status === 'in_progress') {
            initial.push(buildAlert(m, 'starting', athleteName));
            if ((m.red_score ?? 0) + (m.blue_score ?? 0) > 0) initial.push(buildAlert(m, 'score', athleteName));
          } else if (m.match_status === 'completed') {
            initial.push(buildAlert(m, 'final', athleteName));
          } else if (m.match_status === 'scheduled' && m.scheduled_time) {
            const diff = new Date(m.scheduled_time).getTime() - now;
            if (diff <= STARTING_WINDOW_MS && diff > -STARTING_WINDOW_MS) initial.push(buildAlert(m, 'starting', athleteName));
          }
        });
        pushAlerts(initial);
      } catch {

        // ignore initial load failure; realtime may still work
      }
      if (!cancelled) setReady(true);
    }

    init();
    return () => {cancelled = true;};
  }, [userId, userEmail, fullName, role, isMine, buildAlert, pushAlerts]);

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

  // Realtime subscription
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const channel = supabase.
    channel(`live-match-alerts:${userId}`).
    on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, (payload) => {
      if (payload.eventType === 'DELETE') return;
      const next = payload.new as MatchRow;
      const prev = snapshotRef.current.get(next.id);
      const merged: MatchRow = { ...(prev ?? {} as MatchRow), ...next };
      snapshotRef.current.set(next.id, merged);

      const { mine, athleteName } = isMine(merged);
      if (!mine) return;

      const out: MatchAlert[] = [];
      const statusChanged = !prev || prev.match_status !== merged.match_status;
      const scoreChanged = !!prev && (prev.red_score !== merged.red_score || prev.blue_score !== merged.blue_score);
      const nowIso = new Date().toISOString();

      if (statusChanged && merged.match_status === 'in_progress') {
        out.push({ ...buildAlert(merged, 'starting', athleteName), at: nowIso });
      }
      if (scoreChanged && merged.match_status !== 'completed') {
        out.push({ ...buildAlert(merged, 'score', athleteName), at: nowIso });
      }
      if (statusChanged && merged.match_status === 'completed') {
        out.push({ ...buildAlert(merged, 'final', athleteName), at: nowIso });
      }
      pushAlerts(out);
    }).
    subscribe((status) => setConnected(status === 'SUBSCRIBED'));

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, isMine, buildAlert, pushAlerts]);

  // Re-evaluate "starting soon" for scheduled matches + refresh relative times
  useEffect(() => {
    const id = setInterval(() => {
      setTick((t) => t + 1);
      const now = Date.now();
      const out: MatchAlert[] = [];
      snapshotRef.current.forEach((m) => {
        if (m.match_status !== 'scheduled' || !m.scheduled_time) return;
        const diff = new Date(m.scheduled_time).getTime() - now;
        if (diff > STARTING_WINDOW_MS || diff <= 0) return;
        const { mine, athleteName } = isMine(m);
        if (mine) out.push({ ...buildAlert(m, 'starting', athleteName), at: new Date().toISOString() });
      });
      pushAlerts(out);
    }, 30000);
    return () => clearInterval(id);
  }, [isMine, buildAlert, pushAlerts]);

  const visible = alerts.filter((a) => !dismissed.includes(a.key) && prefs[a.kind]);
  const allMuted = !prefs.starting && !prefs.score && !prefs.final;

  return (
    <section className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden" aria-label="Alertes de matchs en direct">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-navy-100 bg-gradient-to-r from-orange-50 to-white">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-orange-100 border border-orange-200 flex items-center justify-center shrink-0">
            <Swords size={15} className="text-orange-600" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-700 text-navy-800 truncate">Alertes de combats en direct</h2>
            <p className="text-[11px] text-navy-500 truncate">
              {role === 'coach' ? 'Matchs de vos athlètes' : 'Vos matchs'} · début, scores et résultats
            </p>
          </div>
        </div>
        <span className={`flex items-center gap-1 text-[11px] font-600 px-2 py-1 rounded-full shrink-0 ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
          {connected ? <Wifi size={11} /> : <WifiOff size={11} />}
          {connected ? 'En direct' : 'Connexion…'}
        </span>
        <Link
          href="/alert-preferences"
          className="shrink-0 p-1.5 rounded-lg text-navy-500 hover:bg-navy-100 hover:text-navy-700 transition-colors"
          aria-label="Préférences d'alertes"
          title="Préférences d'alertes">
          <Settings size={15} />
        </Link>
      </div>

      {!ready ?
      <div className="p-4 space-y-2 animate-pulse">
          <div className="h-12 bg-navy-50 rounded-xl" />
          <div className="h-12 bg-navy-50 rounded-xl" />
        </div> :
      visible.length === 0 ?
      <div className="px-4 py-8 text-center">
          <Swords size={24} className="mx-auto text-navy-200 mb-2" />
          <p className="text-sm font-600 text-navy-600">{allMuted ? 'Toutes les alertes sont désactivées' : 'Aucune alerte pour le moment'}</p>
          <p className="text-xs text-navy-400 mt-1">
            {allMuted ?
            <>Activez-les dans vos <Link href="/alert-preferences" className="text-primary-600 font-600 hover:underline">préférences d&apos;alertes</Link>.</> :
            <>Vous serez prévenu dès qu&apos;un combat va commencer, qu&apos;un score est saisi ou qu&apos;un résultat est final.</>}
          </p>
        </div> :

      <ul className="divide-y divide-navy-50 max-h-[420px] overflow-y-auto">
          {visible.map((a) => {
          const cfg = KIND_CONFIG[a.kind];
          const Icon = cfg.icon;
          return (
            <li key={a.key} className="flex items-start gap-3 px-4 py-3 hover:bg-navy-50/50 transition-colors">
                <div className={`shrink-0 w-9 h-9 rounded-lg border flex items-center justify-center ${cfg.iconWrap}`}>
                  <Icon size={15} />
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
                  className="inline-flex items-center gap-1 mt-2 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-700 hover:bg-primary-700 transition-colors min-h-[32px]">
                    Voir le tableau en direct <ChevronRight size={12} />
                  </Link>
                </div>
                <button
                onClick={() => setDismissed((d) => [...d, a.key])}
                className="shrink-0 p-1.5 rounded-lg text-navy-400 hover:bg-navy-100 hover:text-navy-600 transition-colors"
                aria-label="Ignorer l'alerte">
                  <X size={14} />
                </button>
              </li>);

        })}
        </ul>
      }
    </section>);

}
