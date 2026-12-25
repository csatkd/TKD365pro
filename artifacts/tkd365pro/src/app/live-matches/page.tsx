'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import AppLogo from '@/components/ui/AppLogo';
import { getStandardFooterText } from '@/lib/footerBranding';
import { Radio, RefreshCw, Wifi, WifiOff, Clock, Shield, Swords, Activity, ChevronDown, ChevronUp } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
interface TatamiSession {
  id: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string | null;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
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
  updated_at: string | null;
}

interface KyorugiPairing {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string | null;
  athlete2_name: string | null;
  athlete2_club: string | null;
  tatami: string | null;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  score_athlete1: string | null;
  score_athlete2: string | null;
  winner_name: string | null;
  round_label: string;
  updated_at: string;
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city: string | null;
  comp_type: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const STATUS_CONFIG = {
  idle:   { label: 'Inactif',   bg: 'bg-slate-100',  text: 'text-slate-500',  dot: 'bg-slate-400',  border: 'border-slate-200' },
  active: { label: 'En cours',  bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500', border: 'border-emerald-200' },
  break:  { label: 'Pause',     bg: 'bg-amber-50',   text: 'text-amber-700',  dot: 'bg-amber-500',  border: 'border-amber-200' },
  closed: { label: 'Terminé',   bg: 'bg-slate-50',   text: 'text-slate-500',  dot: 'bg-slate-400',  border: 'border-slate-200' },
};

const PAIRING_STATUS_CONFIG = {
  pending:     { label: 'À venir',   bg: 'bg-slate-100',  text: 'text-slate-600' },
  in_progress: { label: 'En cours',  bg: 'bg-emerald-100', text: 'text-emerald-700' },
  completed:   { label: 'Terminé',   bg: 'bg-blue-100',   text: 'text-blue-700' },
  cancelled:   { label: 'Annulé',    bg: 'bg-red-100',    text: 'text-red-700' },
};

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function timeAgo(ts: string): string {
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `il y a ${diff}s`;
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)}min`;
  return `il y a ${Math.floor(diff / 3600)}h`;
}

// ─── Scoreboard Card ──────────────────────────────────────────────────────────
function TatamiCard({ session }: { session: TatamiSession }) {
  const cfg = STATUS_CONFIG[session.tatami_status] ?? STATUS_CONFIG.idle;
  const isActive = session.tatami_status === 'active';

  return (
    <div className={`rounded-2xl border-2 ${cfg.border} bg-white shadow-sm overflow-hidden transition-all duration-300 ${isActive ? 'shadow-md ring-2 ring-emerald-200' : ''}`}>
      {/* Header */}
      <div className={`px-4 py-3 ${cfg.bg} flex items-center justify-between`}>
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot} ${isActive ? 'animate-pulse' : ''}`} />
          <span className={`text-sm font-bold ${cfg.text}`}>
            Tatami {session.tatami_number}{session.tatami_name ? ` — ${session.tatami_name}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {session.category_name && (
            <span className="text-xs bg-white/70 text-slate-600 px-2 py-0.5 rounded-full font-medium border border-slate-200">
              {session.category_name}
            </span>
          )}
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text} border ${cfg.border}`}>
            {cfg.label}
          </span>
        </div>
      </div>

      {/* Scoreboard */}
      {isActive || session.tatami_status === 'break' ? (
        <div className="p-4">
          {/* Athletes vs Score */}
          <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center">
            {/* Red corner */}
            <div className="text-center">
              <div className="w-8 h-8 rounded-full bg-red-500 flex items-center justify-center mx-auto mb-2">
                <span className="text-white text-xs font-bold">R</span>
              </div>
              <p className="font-bold text-slate-800 text-sm leading-tight truncate">
                {session.red_athlete || '—'}
              </p>
              {session.red_club && (
                <p className="text-xs text-slate-500 truncate mt-0.5">{session.red_club}</p>
              )}
              {session.red_gam_jeom > 0 && (
                <p className="text-xs text-red-500 font-semibold mt-1">
                  {session.red_gam_jeom} gam-jeom
                </p>
              )}
            </div>

            {/* Score display */}
            <div className="text-center">
              <div className="flex items-center gap-1">
                <span className="text-4xl font-black text-red-600 tabular-nums w-12 text-center">
                  {session.red_score ?? 0}
                </span>
                <span className="text-2xl font-light text-slate-300">—</span>
                <span className="text-4xl font-black text-blue-600 tabular-nums w-12 text-center">
                  {session.blue_score ?? 0}
                </span>
              </div>
              {session.round_name && (
                <p className="text-xs text-slate-500 mt-1 font-medium">{session.round_name}</p>
              )}
              {isActive && (
                <div className="flex items-center justify-center gap-1 mt-1">
                  <Clock className="w-3 h-3 text-slate-400" />
                  <span className="text-sm font-mono font-bold text-slate-700">
                    {formatTime(session.time_remaining_secs ?? 0)}
                  </span>
                  {session.is_running && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </div>
              )}
            </div>

            {/* Blue corner */}
            <div className="text-center">
              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center mx-auto mb-2">
                <span className="text-white text-xs font-bold">B</span>
              </div>
              <p className="font-bold text-slate-800 text-sm leading-tight truncate">
                {session.blue_athlete || '—'}
              </p>
              {session.blue_club && (
                <p className="text-xs text-slate-500 truncate mt-0.5">{session.blue_club}</p>
              )}
              {session.blue_gam_jeom > 0 && (
                <p className="text-xs text-blue-500 font-semibold mt-1">
                  {session.blue_gam_jeom} gam-jeom
                </p>
              )}
            </div>
          </div>

          {/* Referee */}
          {session.referee_name && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs text-slate-500">Arbitre : <span className="font-medium text-slate-700">{session.referee_name}</span></span>
            </div>
          )}
        </div>
      ) : (
        <div className="p-6 text-center">
          <Swords className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-400">
            {session.tatami_status === 'closed' ? 'Tatami fermé' : 'En attente du prochain match'}
          </p>
        </div>
      )}

      {/* Footer */}
      {session.updated_at && (
        <div className="px-4 py-2 bg-slate-50 border-t border-slate-100">
          <p className="text-xs text-slate-400 text-right">
            Mis à jour {timeAgo(session.updated_at)}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Pairing Row ──────────────────────────────────────────────────────────────
function PairingRow({ pairing }: { pairing: KyorugiPairing }) {
  const cfg = PAIRING_STATUS_CONFIG[pairing.status] ?? PAIRING_STATUS_CONFIG.pending;
  const isInProgress = pairing.status === 'in_progress';
  const isCompleted = pairing.status === 'completed';

  return (
    <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all ${isInProgress ? 'border-emerald-200 bg-emerald-50' : 'border-slate-100 bg-white hover:bg-slate-50'}`}>
      {/* Tatami badge */}
      <div className="flex-shrink-0 w-14 text-center">
        {pairing.tatami ? (
          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-lg">
            T{pairing.tatami}
          </span>
        ) : (
          <span className="text-xs text-slate-300">—</span>
        )}
      </div>

      {/* Athlete 1 */}
      <div className="flex-1 text-right">
        <p className={`text-sm font-semibold truncate ${isCompleted && pairing.winner_name === pairing.athlete1_name ? 'text-amber-600' : 'text-slate-800'}`}>
          {pairing.athlete1_name}
          {isCompleted && pairing.winner_name === pairing.athlete1_name && ' 🏆'}
        </p>
        {pairing.athlete1_club && (
          <p className="text-xs text-slate-400 truncate">{pairing.athlete1_club}</p>
        )}
      </div>

      {/* Score / VS */}
      <div className="flex-shrink-0 text-center w-20">
        {isCompleted && pairing.score_athlete1 && pairing.score_athlete2 ? (
          <span className="text-sm font-black text-slate-700 tabular-nums">
            {pairing.score_athlete1} — {pairing.score_athlete2}
          </span>
        ) : isInProgress ? (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text} animate-pulse`}>
            LIVE
          </span>
        ) : (
          <span className="text-xs text-slate-400 font-medium">VS</span>
        )}
      </div>

      {/* Athlete 2 */}
      <div className="flex-1 text-left">
        <p className={`text-sm font-semibold truncate ${isCompleted && pairing.winner_name === pairing.athlete2_name ? 'text-amber-600' : 'text-slate-800'}`}>
          {pairing.athlete2_name || 'BYE'}
          {isCompleted && pairing.winner_name === pairing.athlete2_name && ' 🏆'}
        </p>
        {pairing.athlete2_club && (
          <p className="text-xs text-slate-400 truncate">{pairing.athlete2_club}</p>
        )}
      </div>

      {/* Status */}
      <div className="flex-shrink-0">
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text}`}>
          {cfg.label}
        </span>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function LiveMatchesPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [pairings, setPairings] = useState<KyorugiPairing[]>([]);
  const [loading, setLoading] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [showPairings, setShowPairings] = useState(true);
  const [pairingFilter, setPairingFilter] = useState<'all' | 'in_progress' | 'pending' | 'completed'>('all');

  // ── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, comp_type')
        .order('date_start', { ascending: false })
        .limit(20);
      if (data && data.length > 0) {
        setCompetitions(data as Competition[]);
        setSelectedComp(data[0].id);
      }
    };
    fetchComps();
  }, []);

  // ── Fetch live data ─────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    try {
      const [sessRes, pairRes] = await Promise.all([
        supabase
          .from('tatami_sessions')
          .select('*')
          .eq('competition_id', selectedComp)
          .order('tatami_number'),
        supabase
          .from('kyorugi_match_pairings')
          .select('*')
          .eq('competition_id', selectedComp)
          .order('tatami')
          .order('round_number')
          .order('match_number'),
      ]);

      if (sessRes.data) setSessions((sessRes.data as TatamiSession[]) || []);
      if (pairRes.data) setPairings((pairRes.data as KyorugiPairing[]) || []);
      setLastUpdate(new Date());
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Realtime subscriptions ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;

    const ch1 = supabase
      .channel(`public-live-tatami-${selectedComp}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tatami_sessions',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        fetchData();
        setIsConnected(true);
      })
      .subscribe((status) => {
        setIsConnected(status === 'SUBSCRIBED');
      });

    const ch2 = supabase
      .channel(`public-live-pairings-${selectedComp}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'kyorugi_match_pairings',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        fetchData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch1);
      supabase.removeChannel(ch2);
    };
  }, [selectedComp, fetchData]);

  // ── Auto-refresh every 20s ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;
    const interval = setInterval(fetchData, 20000);
    return () => clearInterval(interval);
  }, [selectedComp, fetchData]);

  // ── Derived data ────────────────────────────────────────────────────────────
  const activeSessions = sessions.filter(s => s.tatami_status === 'active');
  const idleSessions = sessions.filter(s => s.tatami_status !== 'active');

  const filteredPairings = pairings.filter(p => {
    if (pairingFilter === 'all') return true;
    return p.status === pairingFilter;
  });

  const inProgressCount = pairings.filter(p => p.status === 'in_progress').length;
  const pendingCount = pairings.filter(p => p.status === 'pending').length;
  const completedCount = pairings.filter(p => p.status === 'completed').length;

  const selectedCompData = competitions.find(c => c.id === selectedComp);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Top bar ── */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex-shrink-0">
              <AppLogo className="h-8 w-auto" />
            </Link>
            <div className="hidden sm:block w-px h-6 bg-slate-200" />
            <div className="hidden sm:flex items-center gap-2">
              <Radio className="w-4 h-4 text-red-500 animate-pulse" />
              <span className="font-bold text-slate-800 text-sm">Matchs en Direct</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Connection status */}
            <div className="flex items-center gap-1.5">
              {isConnected ? (
                <>
                  <Wifi className="w-4 h-4 text-emerald-500" />
                  <span className="text-xs text-emerald-600 font-medium hidden sm:block">En direct</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4 text-red-400" />
                  <span className="text-xs text-red-500 font-medium hidden sm:block">Déconnecté</span>
                </>
              )}
            </div>

            {/* Refresh button */}
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:block">Actualiser</span>
            </button>

            {/* Last update */}
            {lastUpdate && (
              <span className="text-xs text-slate-400 hidden md:block">
                {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* ── Competition selector ── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                Compétition
              </label>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full text-sm font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                {competitions.length === 0 && (
                  <option value="">Aucune compétition disponible</option>
                )}
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.date_start ? `— ${new Date(c.date_start).toLocaleDateString('fr-FR')}` : ''}
                    {c.city ? ` (${c.city})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {selectedCompData && (
              <div className="flex gap-3 sm:flex-shrink-0">
                <div className="text-center px-4 py-2 bg-emerald-50 rounded-xl border border-emerald-100">
                  <p className="text-2xl font-black text-emerald-600">{activeSessions.length}</p>
                  <p className="text-xs text-emerald-600 font-medium">Tatami actifs</p>
                </div>
                <div className="text-center px-4 py-2 bg-blue-50 rounded-xl border border-blue-100">
                  <p className="text-2xl font-black text-blue-600">{inProgressCount}</p>
                  <p className="text-xs text-blue-600 font-medium">Matchs en cours</p>
                </div>
                <div className="text-center px-4 py-2 bg-slate-50 rounded-xl border border-slate-100">
                  <p className="text-2xl font-black text-slate-600">{pendingCount}</p>
                  <p className="text-xs text-slate-500 font-medium">À venir</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── No competition selected ── */}
        {!selectedComp && (
          <div className="text-center py-20">
            <Activity className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucune compétition sélectionnée</p>
            <p className="text-sm text-slate-400 mt-1">Sélectionnez une compétition pour voir les matchs en direct</p>
          </div>
        )}

        {/* ── Live Tatami Scoreboards ── */}
        {selectedComp && (
          <>
            <section>
              <div className="flex items-center gap-2 mb-4">
                <Radio className="w-4 h-4 text-red-500 animate-pulse" />
                <h2 className="text-base font-bold text-slate-800">Tableaux de Bord Tatami</h2>
                <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full font-medium">
                  {sessions.length} tatami{sessions.length !== 1 ? 's' : ''}
                </span>
              </div>

              {loading && sessions.length === 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[1, 2, 3].map(i => (
                    <div key={i} className="rounded-2xl border-2 border-slate-100 bg-white h-52 animate-pulse" />
                  ))}
                </div>
              ) : sessions.length === 0 ? (
                <div className="text-center py-12 bg-white rounded-2xl border border-slate-200">
                  <Swords className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">Aucun tatami actif pour le moment</p>
                  <p className="text-sm text-slate-400 mt-1">Les tableaux de bord apparaîtront dès que les matchs commenceront</p>
                </div>
              ) : (
                <>
                  {/* Active tatamis first */}
                  {activeSessions.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
                      {activeSessions.map(s => (
                        <TatamiCard key={s.id} session={s} />
                      ))}
                    </div>
                  )}
                  {/* Idle/closed tatamis */}
                  {idleSessions.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {idleSessions.map(s => (
                        <TatamiCard key={s.id} session={s} />
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* ── Match Pairings ── */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Section header */}
              <div
                className="flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-slate-50 transition-colors"
                onClick={() => setShowPairings(v => !v)}
              >
                <div className="flex items-center gap-2">
                  <Swords className="w-4 h-4 text-slate-500" />
                  <h2 className="text-base font-bold text-slate-800">Appariements Kyorugi</h2>
                  <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full font-medium">
                    {pairings.length} match{pairings.length !== 1 ? 's' : ''}
                  </span>
                </div>
                {showPairings ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>

              {showPairings && (
                <>
                  {/* Filter tabs */}
                  <div className="px-5 pb-3 flex gap-2 border-b border-slate-100 flex-wrap">
                    {([
                      { key: 'all', label: 'Tous', count: pairings.length },
                      { key: 'in_progress', label: 'En cours', count: inProgressCount },
                      { key: 'pending', label: 'À venir', count: pendingCount },
                      { key: 'completed', label: 'Terminés', count: completedCount },
                    ] as const).map(tab => (
                      <button
                        key={tab.key}
                        onClick={() => setPairingFilter(tab.key)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          pairingFilter === tab.key
                            ? 'bg-slate-800 text-white' :'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {tab.label}
                        <span className={`px-1.5 py-0.5 rounded-full text-xs ${
                          pairingFilter === tab.key ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                        }`}>
                          {tab.count}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Pairings list */}
                  <div className="p-4 space-y-2">
                    {loading && pairings.length === 0 ? (
                      <div className="space-y-2">
                        {[1, 2, 3, 4].map(i => (
                          <div key={i} className="h-14 rounded-xl bg-slate-100 animate-pulse" />
                        ))}
                      </div>
                    ) : filteredPairings.length === 0 ? (
                      <div className="text-center py-10">
                        <p className="text-slate-400 text-sm">Aucun match dans cette catégorie</p>
                      </div>
                    ) : (
                      <>
                        {/* Column headers */}
                        <div className="grid grid-cols-[56px_1fr_80px_1fr_80px] gap-3 px-4 pb-1">
                          <span className="text-xs text-slate-400 font-semibold text-center">Tatami</span>
                          <span className="text-xs text-slate-400 font-semibold text-right">Athlète Rouge</span>
                          <span className="text-xs text-slate-400 font-semibold text-center">Score</span>
                          <span className="text-xs text-slate-400 font-semibold text-left">Athlète Bleu</span>
                          <span className="text-xs text-slate-400 font-semibold text-right">Statut</span>
                        </div>
                        {filteredPairings.map(p => (
                          <PairingRow key={p.id} pairing={p} />
                        ))}
                      </>
                    )}
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </main>

      {/* ── Footer ── */}
      <footer className="mt-12 border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <p className="text-xs text-slate-400">
            Affichage public en lecture seule · Mis à jour automatiquement via Supabase Realtime · {getStandardFooterText()}
          </p>
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-red-400'}`} />
            <span className="text-xs text-slate-400">{isConnected ? 'Connecté' : 'Déconnecté'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
