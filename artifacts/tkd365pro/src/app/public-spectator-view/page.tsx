'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Medal, Radio, RefreshCw, Eye, Activity, ChevronDown, Filter, Clock, CheckCircle2, Users, Award, Swords, Layers, Flame } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  status: string;
  location?: string;
}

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
  category_name: string | null;
  round_name: string | null;
  updated_at: string;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  tatami: number;
  round_name: string;
  match_number: number;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  match_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  category_id: string | null;
  created_at: string;
}

interface MedalEntry {
  id: string;
  competition_id: string;
  entity_type: string;
  entity_name: string;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_points: number;
  rank_position: number;
  category_name: string;
  is_published: boolean;
}

interface ClubMedal {
  id: string;
  competition_id: string;
  club_name: string;
  gold_count: number;
  silver_count: number;
  bronze_count: number;
  total_medals: number;
  rank_position: number;
  discipline: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DISCIPLINE_COLORS: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  kyorugi: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', dot: 'bg-red-500' },
  poomsae: { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200', dot: 'bg-violet-500' },
  casse:   { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  default: { bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-200', dot: 'bg-slate-400' },
};

function getDisciplineStyle(type?: string) {
  if (!type) return DISCIPLINE_COLORS.default;
  const t = type.toLowerCase();
  if (t.includes('kyorugi') || t.includes('combat')) return DISCIPLINE_COLORS.kyorugi;
  if (t.includes('poomsae') || t.includes('forme')) return DISCIPLINE_COLORS.poomsae;
  if (t.includes('casse') || t.includes('cassé')) return DISCIPLINE_COLORS.casse;
  return DISCIPLINE_COLORS.default;
}

function LivePulse({ active }: { active: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`w-2 h-2 rounded-full ${active ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
      <span className={`text-xs font-semibold tracking-wide ${active ? 'text-emerald-600' : 'text-slate-400'}`}>
        {active ? 'EN DIRECT' : 'HORS LIGNE'}
      </span>
    </span>
  );
}

function MedalBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="text-xl">🥇</span>;
  if (rank === 2) return <span className="text-xl">🥈</span>;
  if (rank === 3) return <span className="text-xl">🥉</span>;
  return (
    <span className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 text-sm font-bold flex items-center justify-center border border-slate-200">
      {rank}
    </span>
  );
}

// ─── Live Score Ticker ────────────────────────────────────────────────────────

function LiveScoreTicker({ liveMatches }: { liveMatches: KyorugiMatch[] }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (liveMatches.length <= 1) return;
    const t = setInterval(() => setIdx(i => (i + 1) % liveMatches.length), 4000);
    return () => clearInterval(t);
  }, [liveMatches.length]);

  if (liveMatches.length === 0) return null;
  const m = liveMatches[idx];

  return (
    <div className="bg-gradient-to-r from-red-600 via-red-500 to-orange-500 text-white px-4 py-2.5 flex items-center gap-4 overflow-hidden">
      <div className="flex items-center gap-2 shrink-0">
        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
        <span className="text-xs font-bold uppercase tracking-widest">Live</span>
        {liveMatches.length > 1 && (
          <span className="text-xs opacity-70">{idx + 1}/{liveMatches.length}</span>
        )}
      </div>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="text-xs opacity-80 shrink-0 font-medium">T{m.tatami} · {m.round_name}</span>
        <span className="font-bold truncate">{m.red_name || 'Rouge'}</span>
        <span className="flex items-center gap-1.5 shrink-0 bg-white/20 rounded-lg px-2.5 py-0.5">
          <span className="font-black text-lg text-red-200">{m.red_score}</span>
          <span className="text-xs opacity-60">–</span>
          <span className="font-black text-lg text-blue-200">{m.blue_score}</span>
        </span>
        <span className="font-bold truncate">{m.blue_name || 'Bleu'}</span>
      </div>
    </div>
  );
}

// ─── Tatami Card ──────────────────────────────────────────────────────────────

function TatamiCard({ session, matches }: { session: TatamiSession; matches: KyorugiMatch[] }) {
  const isActive = session.tatami_status === 'active';
  const liveMatch = matches.find(m => m.match_status === 'in_progress' && m.tatami === session.tatami_number);
  const nextMatch = matches.find(m => m.match_status === 'scheduled' && m.tatami === session.tatami_number);
  const doneCount = matches.filter(m => m.match_status === 'completed' && m.tatami === session.tatami_number).length;
  const totalCount = matches.filter(m => m.tatami === session.tatami_number).length;

  return (
    <div className={`rounded-2xl border overflow-hidden transition-all duration-300 ${
      isActive ? 'border-orange-300 shadow-lg shadow-orange-100/60 ring-1 ring-orange-200' : 'border-slate-200 shadow-sm bg-white'
    }`}>
      {/* Header */}
      <div className={`px-4 py-3 flex items-center justify-between border-b ${
        isActive ? 'bg-gradient-to-r from-orange-50 to-red-50 border-orange-100' : 'bg-slate-50 border-slate-100'
      }`}>
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm ${
            isActive ? 'bg-orange-500 text-white shadow-md shadow-orange-200' : 'bg-slate-200 text-slate-600'
          }`}>
            {session.tatami_number}
          </div>
          <div>
            <p className={`text-sm font-bold ${isActive ? 'text-orange-800' : 'text-slate-700'}`}>
              {session.tatami_name || `Tatami ${session.tatami_number}`}
            </p>
            <p className="text-xs text-slate-400 font-medium">{doneCount}/{totalCount || '?'} matchs</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isActive && (
            <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500 text-white text-xs font-bold">
              <Radio size={10} />
              En direct
            </span>
          )}
          {session.tatami_status === 'break' && (
            <span className="px-2.5 py-1 rounded-full bg-yellow-100 text-yellow-700 text-xs font-semibold border border-yellow-200">
              Pause
            </span>
          )}
          {session.tatami_status === 'closed' && (
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 text-xs font-semibold border border-slate-200">
              Fermé
            </span>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3 bg-white">
        {/* Live match from tatami session */}
        {isActive && session.red_athlete && (
          <div className="rounded-xl border border-orange-200 bg-gradient-to-b from-orange-50 to-white overflow-hidden">
            {session.category_name && (
              <div className="px-3 py-1.5 bg-orange-100 border-b border-orange-200">
                <span className="text-xs font-bold text-orange-700">{session.category_name} · {session.round_name || 'Match en cours'}</span>
              </div>
            )}
            <div className="p-3 space-y-2">
              {/* Red athlete */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-3 h-3 rounded-full bg-red-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 truncate">{session.red_athlete}</p>
                    <p className="text-xs text-slate-400 truncate">{session.red_club}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {session.red_gam_jeom > 0 && (
                    <span className="text-xs text-red-500 font-semibold">-{session.red_gam_jeom}</span>
                  )}
                  <span className="text-2xl font-black text-red-600 tabular-nums w-10 text-right">{session.red_score}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-px bg-orange-200" />
                <span className="text-xs font-bold text-orange-400">VS</span>
                <div className="flex-1 h-px bg-orange-200" />
              </div>
              {/* Blue athlete */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 truncate">{session.blue_athlete}</p>
                    <p className="text-xs text-slate-400 truncate">{session.blue_club}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {session.blue_gam_jeom > 0 && (
                    <span className="text-xs text-blue-500 font-semibold">-{session.blue_gam_jeom}</span>
                  )}
                  <span className="text-2xl font-black text-blue-600 tabular-nums w-10 text-right">{session.blue_score}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Fallback: live match from kyorugi_matches */}
        {!isActive && liveMatch && (
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 space-y-2">
            <p className="text-xs font-bold text-orange-600">#{liveMatch.match_number} · {liveMatch.round_name}</p>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-800 truncate">{liveMatch.red_name}</span>
              <span className="font-black text-red-600 text-lg tabular-nums">{liveMatch.red_score}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-800 truncate">{liveMatch.blue_name}</span>
              <span className="font-black text-blue-600 text-lg tabular-nums">{liveMatch.blue_score}</span>
            </div>
          </div>
        )}

        {/* Next match */}
        {nextMatch && !isActive && !liveMatch && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-400 mb-2 flex items-center gap-1">
              <Clock size={10} /> Prochain — #{nextMatch.match_number}
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-700 truncate">{nextMatch.red_name || 'À déterminer'}</span>
              <span className="text-xs font-bold text-slate-400 shrink-0">vs</span>
              <span className="text-sm font-bold text-slate-700 truncate text-right">{nextMatch.blue_name || 'À déterminer'}</span>
            </div>
          </div>
        )}

        {!isActive && !liveMatch && !nextMatch && (
          <div className="text-center py-4">
            <CheckCircle2 size={20} className="text-emerald-400 mx-auto mb-1" />
            <p className="text-xs text-slate-400 font-semibold">Tatami inactif</p>
          </div>
        )}

        {/* Progress */}
        {totalCount > 0 && (
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 transition-all duration-700"
              style={{ width: `${Math.round((doneCount / totalCount) * 100)}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Medal Standings Table ────────────────────────────────────────────────────

function MedalStandingsTable({ entries }: { entries: MedalEntry[] }) {
  if (entries.length === 0) {
    return (
      <div className="text-center py-12">
        <Trophy size={32} className="text-slate-300 mx-auto mb-3" />
        <p className="text-slate-400 font-medium">Aucun palmarès publié</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-100">
            <th className="text-left py-3 px-4 text-xs font-bold text-slate-400 uppercase tracking-wider w-12">Rang</th>
            <th className="text-left py-3 px-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Athlète / Club</th>
            <th className="text-left py-3 px-4 text-xs font-bold text-slate-400 uppercase tracking-wider hidden sm:table-cell">Catégorie</th>
            <th className="text-center py-3 px-3 text-xs font-bold text-yellow-500 uppercase tracking-wider">🥇</th>
            <th className="text-center py-3 px-3 text-xs font-bold text-slate-400 uppercase tracking-wider">🥈</th>
            <th className="text-center py-3 px-3 text-xs font-bold text-orange-500 uppercase tracking-wider">🥉</th>
            <th className="text-center py-3 px-4 text-xs font-bold text-slate-400 uppercase tracking-wider hidden md:table-cell">Pts</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {entries.map((entry) => (
            <tr key={entry.id} className={`hover:bg-slate-50 transition-colors ${entry.rank_position <= 3 ? 'bg-yellow-50/30' : ''}`}>
              <td className="py-3 px-4">
                <MedalBadge rank={entry.rank_position} />
              </td>
              <td className="py-3 px-4">
                <p className="font-bold text-slate-800">{entry.entity_name}</p>
                <p className="text-xs text-slate-400 capitalize">{entry.entity_type}</p>
              </td>
              <td className="py-3 px-4 hidden sm:table-cell">
                <span className="text-xs text-slate-500 font-medium">{entry.category_name || '—'}</span>
              </td>
              <td className="py-3 px-3 text-center">
                <span className="font-black text-yellow-600 text-base">{entry.gold_medals}</span>
              </td>
              <td className="py-3 px-3 text-center">
                <span className="font-black text-slate-500 text-base">{entry.silver_medals}</span>
              </td>
              <td className="py-3 px-3 text-center">
                <span className="font-black text-orange-500 text-base">{entry.bronze_medals}</span>
              </td>
              <td className="py-3 px-4 text-center hidden md:table-cell">
                <span className="font-bold text-slate-600">{entry.total_points}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Club Medal Leaderboard ───────────────────────────────────────────────────

function ClubMedalLeaderboard({ clubs }: { clubs: ClubMedal[] }) {
  if (clubs.length === 0) {
    return (
      <div className="text-center py-10">
        <Award size={28} className="text-slate-300 mx-auto mb-2" />
        <p className="text-slate-400 font-medium text-sm">Aucun palmarès club disponible</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {clubs.slice(0, 10).map((club, i) => (
        <div key={club.id} className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
          i === 0 ? 'bg-yellow-50 border-yellow-200' :
          i === 1 ? 'bg-slate-50 border-slate-200' :
          i === 2 ? 'bg-orange-50 border-orange-200': 'bg-white border-slate-100 hover:bg-slate-50'
        }`}>
          <div className="w-8 shrink-0 flex justify-center">
            <MedalBadge rank={club.rank_position || i + 1} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-slate-800 truncate text-sm">{club.club_name}</p>
            <p className="text-xs text-slate-400 capitalize">{club.discipline}</p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-center">
              <p className="font-black text-yellow-600 text-base leading-none">{club.gold_count}</p>
              <p className="text-xs text-slate-400">Or</p>
            </div>
            <div className="text-center">
              <p className="font-black text-slate-500 text-base leading-none">{club.silver_count}</p>
              <p className="text-xs text-slate-400">Arg</p>
            </div>
            <div className="text-center">
              <p className="font-black text-orange-500 text-base leading-none">{club.bronze_count}</p>
              <p className="text-xs text-slate-400">Bro</p>
            </div>
            <div className="text-center min-w-[2.5rem]">
              <p className="font-black text-slate-700 text-base leading-none">{club.total_medals}</p>
              <p className="text-xs text-slate-400">Total</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Recent Results Feed ──────────────────────────────────────────────────────

function RecentResultsFeed({ matches }: { matches: KyorugiMatch[] }) {
  const completed = matches.filter(m => m.match_status === 'completed').slice(0, 12);

  if (completed.length === 0) {
    return (
      <div className="text-center py-10">
        <Activity size={28} className="text-slate-300 mx-auto mb-2" />
        <p className="text-slate-400 font-medium text-sm">Aucun résultat récent</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {completed.map((m) => {
        const redWon = m.winner_side === 'red';
        const blueWon = m.winner_side === 'blue';
        return (
          <div key={m.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 bg-white hover:bg-slate-50 transition-colors">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs font-semibold text-slate-400">T{m.tatami}</span>
              <span className="w-1 h-1 rounded-full bg-slate-300" />
              <span className="text-xs font-semibold text-slate-400 truncate max-w-[5rem]">{m.round_name}</span>
            </div>
            <div className="flex-1 flex items-center gap-2 min-w-0">
              <span className={`text-sm font-bold truncate ${redWon ? 'text-slate-800' : 'text-slate-400'}`}>
                {redWon && <span className="text-yellow-500 mr-1">👑</span>}
                {m.red_name || 'Rouge'}
              </span>
              <div className="flex items-center gap-1 shrink-0 bg-slate-100 rounded-lg px-2 py-0.5">
                <span className={`font-black text-sm tabular-nums ${redWon ? 'text-red-600' : 'text-slate-400'}`}>{m.red_score}</span>
                <span className="text-xs text-slate-400">–</span>
                <span className={`font-black text-sm tabular-nums ${blueWon ? 'text-blue-600' : 'text-slate-400'}`}>{m.blue_score}</span>
              </div>
              <span className={`text-sm font-bold truncate text-right ${blueWon ? 'text-slate-800' : 'text-slate-400'}`}>
                {m.blue_name || 'Bleu'}
                {blueWon && <span className="text-yellow-500 ml-1">👑</span>}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PublicSpectatorViewPage() {
  const supabase = createClient();
  const mountedRef = useRef(true);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [tatamis, setTatamis] = useState<TatamiSession[]>([]);
  const [liveMatches, setLiveMatches] = useState<KyorugiMatch[]>([]);
  const [allMatches, setAllMatches] = useState<KyorugiMatch[]>([]);
  const [medals, setMedals] = useState<MedalEntry[]>([]);
  const [clubMedals, setClubMedals] = useState<ClubMedal[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<'tatamis' | 'medals' | 'clubs' | 'results'>('tatamis');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [showCompSelector, setShowCompSelector] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, status, location')
        .order('date_start', { ascending: false })
        .limit(20);
      if (data && mountedRef.current) {
        setCompetitions(data as Competition[]);
        const active = data.find(c => c.status === 'active' || c.status === 'en_cours' || c.status === 'published');
        if (active) setSelectedComp(active.id);
        else if (data.length > 0) setSelectedComp(data[0].id);
      }
    };
    fetchComps();
  }, []);

  // Fetch all data
  const fetchData = useCallback(async () => {
    if (!mountedRef.current) return;
    setLoading(true);
    try {
      const [tatamiRes, matchRes, medalRes, clubRes] = await Promise.all([
        supabase
          .from('tatami_sessions')
          .select('*')
          .order('tatami_number'),
        supabase
          .from('kyorugi_matches')
          .select('*')
          .in('match_status', ['in_progress', 'scheduled', 'completed'])
          .order('created_at', { ascending: false })
          .limit(60),
        selectedComp
          ? supabase.from('event_leaderboards').select('*').eq('is_published', true).eq('competition_id', selectedComp).order('rank_position')
          : supabase.from('event_leaderboards').select('*').eq('is_published', true).order('rank_position'),
        selectedComp
          ? supabase.from('club_medal_leaderboard').select('*').eq('competition_id', selectedComp).order('rank_position')
          : supabase.from('club_medal_leaderboard').select('*').order('rank_position'),
      ]);

      if (!mountedRef.current) return;

      const tatamiData = (tatamiRes.data || []) as TatamiSession[];
      const matchData = (matchRes.data || []) as KyorugiMatch[];

      // Filter tatamis by competition if selected
      const filteredTatamis = selectedComp
        ? tatamiData.filter(t => t.competition_id === selectedComp)
        : tatamiData;

      const filteredMatches = selectedComp
        ? matchData.filter(m => m.competition_id === selectedComp)
        : matchData;

      setTatamis(filteredTatamis);
      setAllMatches(filteredMatches);
      setLiveMatches(filteredMatches.filter(m => m.match_status === 'in_progress'));
      setMedals((medalRes.data || []) as MedalEntry[]);
      setClubMedals((clubRes.data || []) as ClubMedal[]);
      setLastUpdate(new Date());
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Realtime subscription
  useEffect(() => {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const channelName = `spectator-view-${selectedComp || 'all'}-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions' }, () => {
        if (mountedRef.current) fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, () => {
        if (mountedRef.current) fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_leaderboards' }, () => {
        if (mountedRef.current) fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'club_medal_leaderboard' }, () => {
        if (mountedRef.current) fetchData();
      })
      .subscribe((status) => {
        if (mountedRef.current) {
          setRealtimeConnected(status === 'SUBSCRIBED');
        }
      });

    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedComp, fetchData]);

  const selectedCompData = competitions.find(c => c.id === selectedComp);
  const disciplineStyle = getDisciplineStyle(selectedCompData?.comp_type);

  // Filter medals by discipline
  const filteredMedals = disciplineFilter === 'all'
    ? medals
    : medals.filter(m => m.category_name?.toLowerCase().includes(disciplineFilter));

  const filteredClubs = disciplineFilter === 'all'
    ? clubMedals
    : clubMedals.filter(c => c.discipline?.toLowerCase().includes(disciplineFilter));

  const activeTatamis = tatamis.filter(t => t.tatami_status === 'active').length;
  const completedMatchCount = allMatches.filter(m => m.match_status === 'completed').length;

  const tabs = [
    { id: 'tatamis', label: 'Tatamis', icon: Layers, count: tatamis.length },
    { id: 'medals', label: 'Classements', icon: Trophy, count: medals.length },
    { id: 'clubs', label: 'Clubs', icon: Award, count: clubMedals.length },
    { id: 'results', label: 'Résultats', icon: Activity, count: completedMatchCount },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      {/* Live score ticker */}
      {liveMatches.length > 0 && <LiveScoreTicker liveMatches={liveMatches} />}

      {/* Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16 gap-4">
            {/* Brand */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-500 to-orange-500 flex items-center justify-center shadow-md shadow-red-200">
                <Eye size={18} className="text-white" />
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-black text-slate-800 leading-none">Vue Spectateurs</p>
                <p className="text-xs text-slate-400 font-medium">Scores & Classements en Direct</p>
              </div>
            </div>

            {/* Competition selector */}
            <div className="flex-1 max-w-sm">
              <div className="relative">
                <button
                  onClick={() => setShowCompSelector(!showCompSelector)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors text-left"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 truncate">
                      {selectedCompData?.name || 'Sélectionner une compétition'}
                    </p>
                    {selectedCompData && (
                      <p className="text-xs text-slate-400 truncate capitalize">{selectedCompData.comp_type} · {selectedCompData.location || 'Lieu non défini'}</p>
                    )}
                  </div>
                  <ChevronDown size={16} className={`text-slate-400 shrink-0 transition-transform ${showCompSelector ? 'rotate-180' : ''}`} />
                </button>

                {showCompSelector && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl border border-slate-200 shadow-xl z-50 overflow-hidden max-h-64 overflow-y-auto">
                    {competitions.map(comp => (
                      <button
                        key={comp.id}
                        onClick={() => { setSelectedComp(comp.id); setShowCompSelector(false); }}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors border-b border-slate-50 last:border-0 ${
                          comp.id === selectedComp ? 'bg-red-50' : ''
                        }`}
                      >
                        <p className={`text-sm font-bold ${comp.id === selectedComp ? 'text-red-700' : 'text-slate-800'}`}>{comp.name}</p>
                        <p className="text-xs text-slate-400 capitalize">{comp.comp_type} · {comp.status}</p>
                      </button>
                    ))}
                    {competitions.length === 0 && (
                      <div className="px-4 py-3 text-sm text-slate-400">Aucune compétition disponible</div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Status */}
            <div className="flex items-center gap-3 shrink-0">
              <LivePulse active={realtimeConnected} />
              <button
                onClick={fetchData}
                disabled={loading}
                className="p-2 rounded-xl hover:bg-slate-100 transition-colors text-slate-500 disabled:opacity-50"
                title="Actualiser"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Stats bar */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3">
          <div className="flex items-center gap-6 overflow-x-auto scrollbar-hide">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-orange-500/20 flex items-center justify-center">
                <Radio size={14} className="text-orange-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400 leading-none">Tatamis actifs</p>
                <p className="text-base font-black text-white leading-tight">{activeTatamis}</p>
              </div>
            </div>
            <div className="w-px h-8 bg-slate-700 shrink-0" />
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-blue-500/20 flex items-center justify-center">
                <Swords size={14} className="text-blue-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400 leading-none">Matchs en cours</p>
                <p className="text-base font-black text-white leading-tight">{liveMatches.length}</p>
              </div>
            </div>
            <div className="w-px h-8 bg-slate-700 shrink-0" />
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                <CheckCircle2 size={14} className="text-emerald-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400 leading-none">Matchs terminés</p>
                <p className="text-base font-black text-white leading-tight">{completedMatchCount}</p>
              </div>
            </div>
            <div className="w-px h-8 bg-slate-700 shrink-0" />
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-yellow-500/20 flex items-center justify-center">
                <Trophy size={14} className="text-yellow-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400 leading-none">Classements publiés</p>
                <p className="text-base font-black text-white leading-tight">{medals.length}</p>
              </div>
            </div>
            <div className="w-px h-8 bg-slate-700 shrink-0" />
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-violet-500/20 flex items-center justify-center">
                <Users size={14} className="text-violet-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400 leading-none">Clubs au palmarès</p>
                <p className="text-base font-black text-white leading-tight">{clubMedals.length}</p>
              </div>
            </div>
            {lastUpdate && (
              <>
                <div className="w-px h-8 bg-slate-700 shrink-0" />
                <div className="flex items-center gap-1.5 shrink-0">
                  <Clock size={12} className="text-slate-500" />
                  <span className="text-xs text-slate-500">
                    Mis à jour {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-red-500 text-red-600' :'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <tab.icon size={15} />
                {tab.label}
                {tab.count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${
                    activeTab === tab.id ? 'bg-red-100 text-red-600' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}

            {/* Discipline filter */}
            {(activeTab === 'medals' || activeTab === 'clubs') && (
              <div className="ml-auto flex items-center gap-2 py-2 shrink-0">
                <Filter size={14} className="text-slate-400" />
                <select
                  value={disciplineFilter}
                  onChange={e => setDisciplineFilter(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-600 font-medium focus:outline-none focus:ring-2 focus:ring-red-500/20"
                >
                  <option value="all">Toutes disciplines</option>
                  <option value="kyorugi">Kyorugi</option>
                  <option value="poomsae">Poomsae</option>
                  <option value="casse">Cassé</option>
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {/* Tatamis tab */}
        {activeTab === 'tatamis' && (
          <div>
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {[...Array(8)].map((_, i) => (
                  <div key={i} className="rounded-2xl border border-slate-200 bg-white h-48 animate-pulse" />
                ))}
              </div>
            ) : tatamis.length === 0 ? (
              <div className="text-center py-20">
                <Layers size={40} className="text-slate-300 mx-auto mb-4" />
                <p className="text-slate-500 font-semibold text-lg">Aucun tatami actif</p>
                <p className="text-slate-400 text-sm mt-1">Les tatamis apparaîtront ici lorsque la compétition débutera</p>
              </div>
            ) : (
              <>
                {/* Active tatamis first */}
                {tatamis.some(t => t.tatami_status === 'active') && (
                  <div className="mb-6">
                    <div className="flex items-center gap-2 mb-3">
                      <Flame size={16} className="text-orange-500" />
                      <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Tatamis en cours</h2>
                      <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-600 text-xs font-bold">{activeTatamis}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {tatamis
                        .filter(t => t.tatami_status === 'active')
                        .map(t => (
                          <TatamiCard key={t.id} session={t} matches={allMatches} />
                        ))}
                    </div>
                  </div>
                )}

                {/* Other tatamis */}
                {tatamis.some(t => t.tatami_status !== 'active') && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <Layers size={16} className="text-slate-400" />
                      <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Autres tatamis</h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {tatamis
                        .filter(t => t.tatami_status !== 'active')
                        .map(t => (
                          <TatamiCard key={t.id} session={t} matches={allMatches} />
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Medals tab */}
        {activeTab === 'medals' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy size={18} className="text-yellow-500" />
                <h2 className="font-bold text-slate-800">Classements & Palmarès</h2>
              </div>
              <span className="text-xs text-slate-400 font-medium">{filteredMedals.length} entrées</span>
            </div>
            {loading ? (
              <div className="p-6 space-y-3">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : (
              <MedalStandingsTable entries={filteredMedals} />
            )}
          </div>
        )}

        {/* Clubs tab */}
        {activeTab === 'clubs' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award size={18} className="text-orange-500" />
                <h2 className="font-bold text-slate-800">Palmarès par Club</h2>
              </div>
              <span className="text-xs text-slate-400 font-medium">{filteredClubs.length} clubs</span>
            </div>
            <div className="p-4">
              {loading ? (
                <div className="space-y-2">
                  {[...Array(6)].map((_, i) => (
                    <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : (
                <ClubMedalLeaderboard clubs={filteredClubs} />
              )}
            </div>
          </div>
        )}

        {/* Results tab */}
        {activeTab === 'results' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity size={18} className="text-blue-500" />
                <h2 className="font-bold text-slate-800">Résultats Récents</h2>
              </div>
              <span className="text-xs text-slate-400 font-medium">{completedMatchCount} matchs terminés</span>
            </div>
            <div className="p-4">
              {loading ? (
                <div className="space-y-2">
                  {[...Array(8)].map((_, i) => (
                    <div key={i} className="h-14 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : (
                <RecentResultsFeed matches={allMatches} />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <p className="text-xs text-slate-400">
            Vue publique — Scores & classements en temps réel
          </p>
          <div className="flex items-center gap-4">
            <Link href="/kyorugi-spectator-view" className="text-xs text-slate-400 hover:text-red-600 transition-colors font-medium">
              Vue Kyorugi
            </Link>
            <Link href="/poomsae-spectator-view" className="text-xs text-slate-400 hover:text-violet-600 transition-colors font-medium">
              Vue Poomsae
            </Link>
            <Link href="/casse-spectator-view" className="text-xs text-slate-400 hover:text-amber-600 transition-colors font-medium">
              Vue Cassé
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
