'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import {
  Trophy, Medal, Crown, Download, ChevronDown, Search,
  Users, Star, Award, TrendingUp, TrendingDown, Minus,
  Filter, RefreshCw, Globe, Swords, LayoutGrid, List
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import {resolvePublishedRows} from '../public-competition-results/publishedVersions';


// ─── Types ────────────────────────────────────────────────────────────────────
interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  city: string | null;
  status: string;
}

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: 'Kyorugi' | 'Poomsae';
  athlete_id: string | null;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notification_sent: boolean;
  notes: string | null;
  created_at: string;
}

interface CategoryPodium {
  category_name: string;
  event_type: 'Kyorugi' | 'Poomsae';
  results: FinalResult[];
  gold: FinalResult | null;
  silver: FinalResult | null;
  bronze: FinalResult[];
}

interface ClubStanding {
  club: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes: number;
}

// ─── Medal config ─────────────────────────────────────────────────────────────
const MEDAL = {
  gold:   { label: 'Or',     emoji: '🥇', bg: 'bg-amber-50',  border: 'border-amber-300',  text: 'text-amber-700',  ring: 'ring-amber-400',  podium: 'bg-gradient-to-b from-amber-400 to-amber-600',  height: 'h-28' },
  silver: { label: 'Argent', emoji: '🥈', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600',  ring: 'ring-slate-400',  podium: 'bg-gradient-to-b from-slate-400 to-slate-600',  height: 'h-20' },
  bronze: { label: 'Bronze', emoji: '🥉', bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', ring: 'ring-orange-400', podium: 'bg-gradient-to-b from-orange-400 to-orange-600', height: 'h-16' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-0.5 text-slate-400 text-xs"><Minus className="w-3 h-3" />—</span>;
  if (delta > 0)  return <span className="flex items-center gap-0.5 text-emerald-600 text-xs font-semibold"><TrendingUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-0.5 text-red-500 text-xs font-semibold"><TrendingDown className="w-3 h-3" />{delta}</span>;
}

function MedalBadge({ medal }: { medal: 'gold' | 'silver' | 'bronze' | null }) {
  if (!medal) return null;
  const m = MEDAL[medal];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${m.bg} ${m.text} border ${m.border}`}>
      {m.emoji} {m.label}
    </span>
  );
}

function PodiumCard({ podium }: { podium: CategoryPodium }) {
  const bronzeList = podium.bronze.slice(0, 2);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow">
      {/* Header */}
      <div className="px-5 py-3 bg-gradient-to-r from-slate-800 to-slate-700 flex items-center justify-between">
        <div>
          <p className="text-white font-semibold text-sm leading-tight">{podium.category_name}</p>
          <span className={`mt-0.5 inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
            podium.event_type === 'Kyorugi' ?'bg-red-500/20 text-red-200' :'bg-blue-500/20 text-blue-200'
          }`}>
            {podium.event_type === 'Kyorugi' ? <Swords className="w-3 h-3" /> : <Star className="w-3 h-3" />}
            {podium.event_type}
          </span>
        </div>
        <Trophy className="w-5 h-5 text-amber-400 opacity-80" />
      </div>

      {/* Podium visual */}
      <div className="px-5 pt-6 pb-4">
        <div className="flex items-end justify-center gap-3 mb-5">
          {/* Silver — left */}
          <div className="flex flex-col items-center gap-1 flex-1">
            {podium.silver ? (
              <>
                <div className="w-10 h-10 rounded-full bg-slate-100 border-2 border-slate-300 flex items-center justify-center text-lg">🥈</div>
                <p className="text-xs font-semibold text-slate-700 text-center leading-tight line-clamp-2">{podium.silver.athlete_name}</p>
                <p className="text-xs text-slate-400 text-center truncate w-full">{podium.silver.athlete_club ?? '—'}</p>
                {podium.silver.total_score != null && (
                  <p className="text-xs font-bold text-slate-600">{podium.silver.total_score} pts</p>
                )}
              </>
            ) : <div className="w-10 h-10 rounded-full bg-slate-100 border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-300 text-xs">—</div>}
            <div className={`w-full ${MEDAL.silver.podium} rounded-t-md ${MEDAL.silver.height} flex items-center justify-center`}>
              <span className="text-white font-bold text-lg">2</span>
            </div>
          </div>

          {/* Gold — center, tallest */}
          <div className="flex flex-col items-center gap-1 flex-1">
            {podium.gold ? (
              <>
                <Crown className="w-4 h-4 text-amber-500" />
                <div className="w-12 h-12 rounded-full bg-amber-50 border-2 border-amber-400 flex items-center justify-center text-xl ring-2 ring-amber-200">🥇</div>
                <p className="text-xs font-bold text-slate-800 text-center leading-tight line-clamp-2">{podium.gold.athlete_name}</p>
                <p className="text-xs text-slate-400 text-center truncate w-full">{podium.gold.athlete_club ?? '—'}</p>
                {podium.gold.total_score != null && (
                  <p className="text-xs font-bold text-amber-600">{podium.gold.total_score} pts</p>
                )}
              </>
            ) : <div className="w-12 h-12 rounded-full bg-amber-50 border-2 border-dashed border-amber-200 flex items-center justify-center text-amber-300 text-xs">—</div>}
            <div className={`w-full ${MEDAL.gold.podium} rounded-t-md ${MEDAL.gold.height} flex items-center justify-center`}>
              <span className="text-white font-bold text-xl">1</span>
            </div>
          </div>

          {/* Bronze — right */}
          <div className="flex flex-col items-center gap-1 flex-1">
            {bronzeList[0] ? (
              <>
                <div className="w-10 h-10 rounded-full bg-orange-50 border-2 border-orange-300 flex items-center justify-center text-lg">🥉</div>
                <p className="text-xs font-semibold text-slate-700 text-center leading-tight line-clamp-2">{bronzeList[0].athlete_name}</p>
                <p className="text-xs text-slate-400 text-center truncate w-full">{bronzeList[0].athlete_club ?? '—'}</p>
                {bronzeList[0].total_score != null && (
                  <p className="text-xs font-bold text-orange-600">{bronzeList[0].total_score} pts</p>
                )}
              </>
            ) : <div className="w-10 h-10 rounded-full bg-orange-50 border-2 border-dashed border-orange-200 flex items-center justify-center text-orange-300 text-xs">—</div>}
            <div className={`w-full ${MEDAL.bronze.podium} rounded-t-md ${MEDAL.bronze.height} flex items-center justify-center`}>
              <span className="text-white font-bold text-lg">3</span>
            </div>
          </div>
        </div>

        {/* Second bronze if exists */}
        {bronzeList[1] && (
          <div className="flex items-center gap-2 px-2 py-1.5 bg-orange-50 rounded-lg border border-orange-100 mb-3">
            <span className="text-base">🥉</span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-700 truncate">{bronzeList[1].athlete_name}</p>
              <p className="text-xs text-slate-400 truncate">{bronzeList[1].athlete_club ?? '—'}</p>
            </div>
          </div>
        )}

        {/* Full ranking */}
        {podium.results.length > 3 && (
          <div className="border-t border-slate-100 pt-3 space-y-1">
            <p className="text-xs text-slate-400 font-medium mb-1.5">Classement complet</p>
            {podium.results.slice(3).map((r) => (
              <div key={r.id} className="flex items-center gap-2 py-1">
                <span className="w-5 text-center text-xs font-bold text-slate-400">{r.final_rank}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-slate-700 truncate">{r.athlete_name}</p>
                  <p className="text-xs text-slate-400 truncate">{r.athlete_club ?? '—'}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {r.total_score != null && <span className="text-xs text-slate-500">{r.total_score} pts</span>}
                  <RankDelta delta={r.ranking_delta} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ClubStandingsTable({ standings }: { standings: ClubStanding[] }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
        <Globe className="w-4 h-4 text-slate-500" />
        <h3 className="font-semibold text-slate-800 text-sm">Classement Général par Club</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
              <th className="px-4 py-2.5 text-left font-semibold w-8">#</th>
              <th className="px-4 py-2.5 text-left font-semibold">Club</th>
              <th className="px-4 py-2.5 text-center font-semibold">🥇</th>
              <th className="px-4 py-2.5 text-center font-semibold">🥈</th>
              <th className="px-4 py-2.5 text-center font-semibold">🥉</th>
              <th className="px-4 py-2.5 text-center font-semibold">Total</th>
              <th className="px-4 py-2.5 text-center font-semibold">Points</th>
              <th className="px-4 py-2.5 text-center font-semibold">Athlètes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {standings.map((club, idx) => (
              <tr key={club.club} className={`hover:bg-slate-50 transition-colors ${idx < 3 ? 'font-medium' : ''}`}>
                <td className="px-4 py-3 text-center">
                  {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : (
                    <span className="text-slate-400 font-semibold text-xs">{idx + 1}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">
                      {club.club.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-slate-800 font-medium text-sm">{club.club}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-center">
                  {club.gold > 0 ? <span className="font-bold text-amber-600">{club.gold}</span> : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-4 py-3 text-center">
                  {club.silver > 0 ? <span className="font-bold text-slate-500">{club.silver}</span> : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-4 py-3 text-center">
                  {club.bronze > 0 ? <span className="font-bold text-orange-600">{club.bronze}</span> : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-700 font-bold text-xs">
                    {club.total_medals}
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="text-slate-700 font-semibold">{club.total_points}</span>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="text-slate-500 text-xs">{club.athletes}</span>
                </td>
              </tr>
            ))}
            {standings.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400 text-sm">Aucun classement disponible</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function OfficialCompetitionResultsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [allResults, setAllResults] = useState<FinalResult[]>([]);
  const [podiums, setPodiums] = useState<CategoryPodium[]>([]);
  const [clubStandings, setClubStandings] = useState<ClubStanding[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEvent, setFilterEvent] = useState<'all' | 'Kyorugi' | 'Poomsae'>('all');
  const [activeTab, setActiveTab] = useState<'podiums' | 'rankings' | 'standings'>('podiums');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // ── Fetch competitions ──────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, date_end, city, status')
      .order('date_start', { ascending: false })
      .limit(50);
    if (data) setCompetitions(data as Competition[]);
  }, [supabase]);

  // ── Fetch results ───────────────────────────────────────────────────────────
  const resultRequest=useRef(0);
  const fetchResults = useCallback(async (compId: string) => {
    const ticket=++resultRequest.current;
    setAllResults([]);setPodiums([]);setClubStandings([]);
    setLoading(true);
    const { data, error } = await supabase
      .from('competition_final_results')
      .select('*')
      .eq('competition_id', compId)
      .order('category_name')
      .order('final_rank');

    if(ticket!==resultRequest.current)return;
    if (error) {
      addToast('Erreur lors du chargement des résultats', 'error');
      setLoading(false);
      return;
    }

    let results:FinalResult[];
    try{results=await resolvePublishedRows(supabase,compId,(data??[]) as FinalResult[]);}catch{if(ticket===resultRequest.current){addToast('Version officielle indisponible','error');setLoading(false);}return;}
    if(ticket!==resultRequest.current)return;
    setAllResults(results);

    // Build podiums per category
    const grouped: Record<string, CategoryPodium> = {};
    results.forEach((r) => {
      const key = `${r.category_name}__${r.event_type}`;
      if (!grouped[key]) {
        grouped[key] = {
          category_name: r.category_name,
          event_type: r.event_type,
          results: [],
          gold: null,
          silver: null,
          bronze: [],
        };
      }
      grouped[key].results.push(r);
      if (r.medal === 'gold') grouped[key].gold = r;
      else if (r.medal === 'silver') grouped[key].silver = r;
      else if (r.medal === 'bronze') grouped[key].bronze.push(r);
    });
    setPodiums(Object.values(grouped));

    // Build club standings
    const clubMap: Record<string, ClubStanding> = {};
    const athletesByClub: Record<string, Set<string>> = {};
    results.forEach((r) => {
      const club = r.athlete_club ?? 'Club inconnu';
      if (!clubMap[club]) {
        clubMap[club] = { club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes: 0 };
        athletesByClub[club] = new Set();
      }
      if (r.medal === 'gold') { clubMap[club].gold++; clubMap[club].total_medals++; }
      else if (r.medal === 'silver') { clubMap[club].silver++; clubMap[club].total_medals++; }
      else if (r.medal === 'bronze') { clubMap[club].bronze++; clubMap[club].total_medals++; }
      clubMap[club].total_points += r.ranking_points_awarded ?? 0;
      athletesByClub[club].add(r.athlete_name);
    });
    Object.keys(clubMap).forEach((c) => {
      clubMap[c].athletes = athletesByClub[c].size;
    });
    const sorted = Object.values(clubMap).sort((a, b) => {
      if (b.gold !== a.gold) return b.gold - a.gold;
      if (b.silver !== a.silver) return b.silver - a.silver;
      if (b.bronze !== a.bronze) return b.bronze - a.bronze;
      return b.total_points - a.total_points;
    });
    setClubStandings(sorted);
    setLoading(false);
  }, [supabase, addToast]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  useEffect(() => {
    if (selectedComp) {
      const comp = competitions.find((c) => c.id === selectedComp) ?? null;
      setActiveComp(comp);
      fetchResults(selectedComp);
    } else {
      resultRequest.current++;
      setAllResults([]);
      setPodiums([]);
      setClubStandings([]);
      setActiveComp(null);
    }
  }, [selectedComp, competitions, fetchResults]);

  // ── Filtered podiums ────────────────────────────────────────────────────────
  const filteredPodiums = podiums.filter((p) => {
    const matchEvent = filterEvent === 'all' || p.event_type === filterEvent;
    const matchSearch = searchQuery === '' ||
      p.category_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.results.some((r) => r.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchEvent && matchSearch;
  });

  // ── Medal summary ───────────────────────────────────────────────────────────
  const medalSummary = allResults.reduce(
    (acc, r) => {
      if (r.medal === 'gold') acc.gold++;
      else if (r.medal === 'silver') acc.silver++;
      else if (r.medal === 'bronze') acc.bronze++;
      return acc;
    },
    { gold: 0, silver: 0, bronze: 0 }
  );

  // ── Export ──────────────────────────────────────────────────────────────────
  const handleExport = () => {
    if (!activeComp) return;
    const lines: string[] = [];
    lines.push(`RÉSULTATS OFFICIELS — ${activeComp.name.toUpperCase()}`);
    lines.push(`Date: ${new Date(activeComp.date_start).toLocaleDateString('fr-FR')} | Ville: ${activeComp.city ?? '—'}`);
    lines.push('='.repeat(70));
    lines.push('');
    podiums.forEach((p) => {
      lines.push(`CATÉGORIE: ${p.category_name} (${p.event_type})`);
      lines.push('-'.repeat(50));
      p.results.forEach((r) => {
        const medal = r.medal ? MEDAL[r.medal].emoji : '  ';
        lines.push(`  ${String(r.final_rank).padEnd(4)} ${medal} ${r.athlete_name.padEnd(28)} ${(r.athlete_club ?? '').padEnd(20)} Pts: ${r.ranking_points_awarded}`);
      });
      lines.push('');
    });
    lines.push('CLASSEMENT GÉNÉRAL PAR CLUB');
    lines.push('-'.repeat(50));
    clubStandings.forEach((c, i) => {
      lines.push(`  ${i + 1}. ${c.club.padEnd(30)} Or:${c.gold} Arg:${c.silver} Bro:${c.bronze} Total:${c.total_medals} Pts:${c.total_points}`);
    });
    lines.push('');
    lines.push(`Généré le ${new Date().toLocaleString('fr-FR')}`);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resultats_officiels_${activeComp.name.replace(/\s+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Export téléchargé', 'success');
  };

  const hasData = allResults.length > 0;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {/* ── Page header ── */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-sm">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Résultats Officiels de Compétition
              </h1>
              <p className="text-sm text-slate-500">Médaillés par catégorie · Classements athlètes · Palmarès général</p>
            </div>
          </div>
        </div>

        {/* ── Competition selector ── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-5">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            <div className="flex-1 relative">
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select
                value={selectedComp}
                onChange={(e) => setSelectedComp(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent pr-9"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {new Date(c.date_start).toLocaleDateString('fr-FR')} {c.city ? `· ${c.city}` : ''}
                  </option>
                ))}
              </select>
            </div>
            {selectedComp && (
              <button
                onClick={() => fetchResults(selectedComp)}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-medium transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Actualiser
              </button>
            )}
            {hasData && (
              <button
                onClick={handleExport}
                className="flex items-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold transition-colors shadow-sm"
              >
                <Download className="w-4 h-4" />
                Exporter
              </button>
            )}
          </div>
        </div>

        {/* ── Competition banner ── */}
        {activeComp && (
          <div className="bg-gradient-to-r from-slate-800 via-slate-700 to-slate-800 rounded-2xl p-5 mb-5 text-white shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-slate-400 text-xs uppercase tracking-widest font-semibold mb-1">Résultats Officiels</p>
                <h2 className="text-xl font-bold" style={{ fontFamily: 'DM Sans, sans-serif' }}>{activeComp.name}</h2>
                <p className="text-slate-300 text-sm mt-0.5">
                  {new Date(activeComp.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  {activeComp.city && ` · ${activeComp.city}`}
                </p>
              </div>
              {hasData && (
                <div className="flex gap-4 shrink-0">
                  <div className="text-center">
                    <p className="text-2xl font-bold text-amber-400">{medalSummary.gold}</p>
                    <p className="text-xs text-slate-400">🥇 Or</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-slate-300">{medalSummary.silver}</p>
                    <p className="text-xs text-slate-400">🥈 Argent</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-orange-400">{medalSummary.bronze}</p>
                    <p className="text-xs text-slate-400">🥉 Bronze</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-white">{podiums.length}</p>
                    <p className="text-xs text-slate-400">Catégories</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── No competition selected ── */}
        {!selectedComp && (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 text-center">
            <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Sélectionnez une compétition pour afficher les résultats officiels</p>
            <p className="text-slate-400 text-sm mt-1">Médaillés, classements par catégorie et palmarès général</p>
          </div>
        )}

        {/* ── Loading ── */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-slate-500 text-sm">Chargement des résultats…</p>
            </div>
          </div>
        )}

        {/* ── No results ── */}
        {selectedComp && !loading && !hasData && (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 text-center">
            <Award className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucun résultat officiel disponible</p>
            <p className="text-slate-400 text-sm mt-1">Les résultats seront affichés une fois la compétition terminée</p>
          </div>
        )}

        {/* ── Main content ── */}
        {hasData && !loading && (
          <>
            {/* Tabs */}
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-5 w-fit shadow-sm">
              {([
                { key: 'podiums',   label: 'Podiums',          icon: Trophy },
                { key: 'rankings',  label: 'Classements',      icon: List },
                { key: 'standings', label: 'Palmarès Clubs',   icon: Users },
              ] as const).map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                    activeTab === key
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* Filters (podiums + rankings tabs) */}
            {activeTab !== 'standings' && (
              <div className="flex flex-col sm:flex-row gap-3 mb-5">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher catégorie ou athlète…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
                  />
                </div>
                <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1">
                  {(['all', 'Kyorugi', 'Poomsae'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFilterEvent(f)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                        filterEvent === f
                          ? 'bg-slate-800 text-white' :'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {f === 'all' ? 'Tous' : f}
                    </button>
                  ))}
                </div>
                {activeTab === 'podiums' && (
                  <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1">
                    <button
                      onClick={() => setViewMode('grid')}
                      className={`p-1.5 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-600'}`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setViewMode('list')}
                      className={`p-1.5 rounded-lg transition-all ${viewMode === 'list' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-600'}`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── Podiums tab ── */}
            {activeTab === 'podiums' && (
              <>
                {filteredPodiums.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                    <Filter className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-slate-400 text-sm">Aucune catégorie ne correspond aux filtres</p>
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {filteredPodiums.map((p) => (
                      <PodiumCard key={`${p.category_name}__${p.event_type}`} podium={p} />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredPodiums.map((p) => (
                      <div key={`${p.category_name}__${p.event_type}`} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="px-4 py-3 bg-slate-800 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              p.event_type === 'Kyorugi' ? 'bg-red-500/20 text-red-200' : 'bg-blue-500/20 text-blue-200'
                            }`}>{p.event_type}</span>
                            <span className="text-white font-semibold text-sm">{p.category_name}</span>
                          </div>
                          <span className="text-slate-400 text-xs">{p.results.length} athlètes</span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {p.results.map((r) => (
                            <div key={r.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 transition-colors">
                              <span className="w-6 text-center text-sm font-bold text-slate-400">{r.final_rank}</span>
                              {r.medal ? (
                                <span className="text-lg">{MEDAL[r.medal].emoji}</span>
                              ) : (
                                <span className="w-6" />
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-slate-800 truncate">{r.athlete_name}</p>
                                <p className="text-xs text-slate-400 truncate">{r.athlete_club ?? '—'}</p>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                {r.total_score != null && (
                                  <span className="text-xs text-slate-500 font-medium">{r.total_score} pts</span>
                                )}
                                <span className="text-xs text-slate-400 font-medium">{r.ranking_points_awarded} pts classement</span>
                                <RankDelta delta={r.ranking_delta} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── Rankings tab ── */}
            {activeTab === 'rankings' && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Star className="w-4 h-4 text-amber-500" />
                    <h3 className="font-semibold text-slate-800 text-sm">Classement Athlètes — Tous Résultats</h3>
                  </div>
                  <span className="text-xs text-slate-400">{filteredPodiums.reduce((s, p) => s + p.results.length, 0)} résultats</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
                        <th className="px-4 py-2.5 text-left font-semibold">Athlète</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Club</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Catégorie</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Discipline</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Rang</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Médaille</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Score</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Pts Classement</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Évolution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPodiums.flatMap((p) => p.results).map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-800">{r.athlete_name}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-500 text-xs">{r.athlete_club ?? '—'}</td>
                          <td className="px-4 py-3 text-slate-600 text-xs font-medium">{r.category_name}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
                              r.event_type === 'Kyorugi' ?'bg-red-100 text-red-700' :'bg-blue-100 text-blue-700'
                            }`}>
                              {r.event_type === 'Kyorugi' ? <Swords className="w-3 h-3" /> : <Star className="w-3 h-3" />}
                              {r.event_type}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="font-bold text-slate-700">{r.final_rank}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <MedalBadge medal={r.medal} />
                          </td>
                          <td className="px-4 py-3 text-center text-slate-600 text-xs">
                            {r.total_score != null ? `${r.total_score}` : '—'}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="font-semibold text-slate-700">{r.ranking_points_awarded}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <RankDelta delta={r.ranking_delta} />
                          </td>
                        </tr>
                      ))}
                      {filteredPodiums.flatMap((p) => p.results).length === 0 && (
                        <tr>
                          <td colSpan={9} className="px-4 py-8 text-center text-slate-400 text-sm">Aucun résultat</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── Standings tab ── */}
            {activeTab === 'standings' && (
              <ClubStandingsTable standings={clubStandings} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
