'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import {useAuth} from '@/contexts/AuthContext';
import PostPublicationReview from '../results-publication-gate/PostPublicationReview';
import {applyPublishedVersions,type CollectiveStanding} from './publishedVersions';
import OfficialAwardDocument from './OfficialAwardDocument';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Medal, Star, Swords, Zap, Search, Filter, ChevronDown, ChevronUp, Globe, Building2, Users, Calendar, MapPin, Eye, RefreshCw, Download, History } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse' | string;
type MedalType = 'gold' | 'silver' | 'bronze';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  venue?: string;
  status: string;
  comp_type?: string;
}

interface MedalResult {
  id: string;
  final_rank: number;
  medal: MedalType | null;
  athlete_name: string;
  athlete_club: string | null;
  category_name: string;
  event_type: string;
  total_score: number | null;
}

interface ClubStanding {
  rank: number;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes_count: number;
}

interface AthleteStanding {
  rank: number;
  athlete_name: string;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_points: number;
  disciplines: string[];
}

interface MatchupRecord {
  id: string;
  red_athlete_name: string | null;
  blue_athlete_name: string | null;
  red_club: string | null;
  blue_club: string | null;
  winner_side: string | null;
  red_score: number | null;
  blue_score: number | null;
  round_name: string | null;
  category_name: string | null;
  tatami_number: number | null;
  match_status: string | null;
  created_at: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const disciplineConfig: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={13} /> },
  casse:   { label: 'Casse',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={13} /> },
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  Poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={13} /> },
  Casse:   { label: 'Casse',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={13} /> },
};

const medalConfig: Record<MedalType, { label: string; color: string; bg: string; border: string; emoji: string }> = {
  gold:   { label: 'Or',     color: 'text-yellow-700', bg: 'bg-yellow-50',  border: 'border-yellow-300', emoji: '🥇' },
  silver: { label: 'Argent', color: 'text-slate-600',  bg: 'bg-slate-50',   border: 'border-slate-300',  emoji: '🥈' },
  bronze: { label: 'Bronze', color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-300', emoji: '🥉' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function groupResultsByCategory(results: MedalResult[]): Record<string, MedalResult[]> {
  return results.reduce<Record<string, MedalResult[]>>((acc, r) => {
    const key = `${r.event_type}__${r.category_name}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(r);
    return acc;
  }, {});
}

function buildClubStandings(results: MedalResult[]): ClubStanding[] {
  const map: Record<string, ClubStanding> = {};
  results.forEach(r => {
    const club = r.athlete_club || 'Club inconnu';
    if (!map[club]) {
      map[club] = { rank: 0, club_name: club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes_count: 0 };
    }
    if (r.medal === 'gold')   { map[club].gold++;   map[club].total_points += 3; }
    if (r.medal === 'silver') { map[club].silver++; map[club].total_points += 2; }
    if (r.medal === 'bronze') { map[club].bronze++; map[club].total_points += 1; }
    if (r.medal) map[club].total_medals++;
    map[club].athletes_count++;
  });
  return Object.values(map)
    .sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze)
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

function buildAthleteStandings(results: MedalResult[]): AthleteStanding[] {
  const map: Record<string, AthleteStanding> = {};
  results.forEach(r => {
    const key = r.athlete_name;
    if (!map[key]) {
      map[key] = { rank: 0, athlete_name: r.athlete_name, club_name: r.athlete_club || '—', gold: 0, silver: 0, bronze: 0, total_points: 0, disciplines: [] };
    }
    if (r.medal === 'gold')   { map[key].gold++;   map[key].total_points += 3; }
    if (r.medal === 'silver') { map[key].silver++; map[key].total_points += 2; }
    if (r.medal === 'bronze') { map[key].bronze++; map[key].total_points += 1; }
    const disc = (r.event_type || '').toLowerCase();
    if (disc && !map[key].disciplines.includes(disc)) map[key].disciplines.push(disc);
  });
  return Object.values(map)
    .sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze)
    .map((a, i) => ({ ...a, rank: i + 1 }));
}

// ─── CSV Export ───────────────────────────────────────────────────────────────

function exportResultsCSV(competition: Competition, results: MedalResult[], categoryFilter?: string) {
  const filtered = categoryFilter ? results.filter(r => r.category_name === categoryFilter) : results;
  const rows = [
    ['Compétition', 'Date', 'Ville', 'Discipline', 'Catégorie', 'Rang', 'Athlète', 'Club', 'Médaille', 'Score'],
    ...filtered.map(r => [
      competition.name,
      competition.date_start ? new Date(competition.date_start).toLocaleDateString('fr-FR') : '',
      competition.city || '',
      r.event_type || '',
      r.category_name || '',
      String(r.final_rank),
      r.athlete_name,
      r.athlete_club || '',
      r.medal ? medalConfig[r.medal]?.label ?? r.medal : '',
      r.total_score != null ? String(r.total_score) : '',
    ]),
  ];
  const csv = rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const suffix = categoryFilter ? `_${categoryFilter.replace(/\s+/g, '_')}` : '_complet';
  a.download = `resultats_${competition.name.replace(/\s+/g, '_')}${suffix}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportMatchupsCSV(competition: Competition, matchups: MatchupRecord[]) {
  const rows = [
    ['Compétition', 'Catégorie', 'Round', 'Tatami', 'Athlète Rouge', 'Club Rouge', 'Score Rouge', 'Athlète Bleu', 'Club Bleu', 'Score Bleu', 'Vainqueur', 'Statut'],
    ...matchups.map(m => [
      competition.name,
      m.category_name || '',
      m.round_name || '',
      m.tatami_number != null ? String(m.tatami_number) : '',
      m.red_athlete_name || '',
      m.red_club || '',
      m.red_score != null ? String(m.red_score) : '',
      m.blue_athlete_name || '',
      m.blue_club || '',
      m.blue_score != null ? String(m.blue_score) : '',
      m.winner_side === 'red' ? (m.red_athlete_name || 'Rouge') : m.winner_side === 'blue' ? (m.blue_athlete_name || 'Bleu') : '',
      m.match_status || '',
    ]),
  ];
  const csv = rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `matchups_${competition.name.replace(/\s+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function MedalBadge({ medal, rank }: { medal: MedalType | null; rank: number }) {
  if (medal && medalConfig[medal]) {
    const m = medalConfig[medal];
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${m.bg} ${m.color} ${m.border}`}>
        {m.emoji} {m.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-50 text-gray-500 border border-gray-200">
      #{rank}
    </span>
  );
}

function DisciplineTag({ discipline }: { discipline: string }) {
  const d = disciplineConfig[discipline] ?? { label: discipline, color: 'text-gray-600', bg: 'bg-gray-50', border: 'border-gray-200', icon: null };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${d.bg} ${d.color} ${d.border}`}>
      {d.icon} {d.label}
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-yellow-100 text-yellow-700 font-bold text-sm border border-yellow-300">1</span>;
  if (rank === 2) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-bold text-sm border border-slate-300">2</span>;
  if (rank === 3) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-orange-100 text-orange-700 font-bold text-sm border border-orange-300">3</span>;
  return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-50 text-gray-500 font-semibold text-sm border border-gray-200">{rank}</span>;
}

// ─── Category Results Card ────────────────────────────────────────────────────

function CategoryCard({ groupKey, results, onDownload }: { groupKey: string; results: MedalResult[]; onDownload: (category: string) => void }) {
  const [expanded, setExpanded] = useState(true);
  const first = results[0];

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <DisciplineTag discipline={first.event_type} />
          <span className="font-semibold text-gray-800 text-sm">{first.category_name}</span>
          <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">{results.length} athlète{results.length > 1 ? 's' : ''}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={e => { e.stopPropagation(); onDownload(first.category_name); }}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 text-xs font-medium hover:bg-blue-100 transition-colors"
            title="Télécharger CSV cette catégorie"
          >
            <Download size={11} /> CSV
          </button>
          {expanded ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-100">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th className="px-4 py-2 text-left w-10">Rang</th>
                <th className="px-4 py-2 text-left">Athlète</th>
                <th className="px-4 py-2 text-left hidden sm:table-cell">Club</th>
                <th className="px-4 py-2 text-center">Médaille</th>
                <th className="px-4 py-2 text-center hidden sm:table-cell">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {results.sort((a, b) => a.final_rank - b.final_rank).map(r => (
                <tr key={r.id} className={`hover:bg-gray-50 transition-colors ${r.final_rank === 1 ? 'bg-yellow-50/30' : ''}`}>
                  <td className="px-4 py-2.5"><RankBadge rank={r.final_rank} /></td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-gray-800">{r.athlete_name}</div>
                  </td>
                  <td className="px-4 py-2.5 hidden sm:table-cell">
                    <div className="flex items-center gap-1.5 text-gray-600">
                      <Building2 size={12} className="text-gray-400 shrink-0" />
                      <span className="text-xs">{r.athlete_club || '—'}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    <MedalBadge medal={r.medal} rank={r.final_rank} />
                  </td>
                  <td className="px-4 py-2.5 text-center hidden sm:table-cell">
                    {r.total_score != null ? (
                      <span className="text-xs font-mono font-semibold text-gray-700 bg-gray-100 px-2 py-0.5 rounded">{r.total_score}</span>
                    ) : <span className="text-gray-300">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Matchup History Tab ──────────────────────────────────────────────────────

function MatchupHistoryTab({
  matchups,
  matchupsLoading,
  matchupSearch,
  setMatchupSearch,
  competition,
  onDownload,
}: {
  matchups: MatchupRecord[];
  matchupsLoading: boolean;
  matchupSearch: string;
  setMatchupSearch: (v: string) => void;
  competition: Competition | undefined;
  onDownload: () => void;
}) {
  const filtered = matchups.filter(m => {
    if (!matchupSearch) return true;
    const q = matchupSearch.toLowerCase();
    return (
      (m.red_athlete_name || '').toLowerCase().includes(q) ||
      (m.blue_athlete_name || '').toLowerCase().includes(q) ||
      (m.category_name || '').toLowerCase().includes(q) ||
      (m.red_club || '').toLowerCase().includes(q) ||
      (m.blue_club || '').toLowerCase().includes(q)
    );
  });

  if (matchupsLoading) {
    return (
      <div className="flex items-center justify-center py-12 gap-2 text-gray-400">
        <div className="w-5 h-5 border-2 border-gray-200 border-t-orange-500 rounded-full animate-spin" />
        Chargement des matchs…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Rechercher athlète, club, catégorie..."
            value={matchupSearch}
            onChange={e => setMatchupSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
          />
        </div>
        {competition && matchups.length > 0 && (
          <button
            onClick={onDownload}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors shrink-0"
          >
            <Download size={13} /> Télécharger CSV matchs
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <History size={40} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aucun historique de match disponible</p>
          <p className="text-xs mt-1 text-gray-300">Les matchs apparaîtront ici après saisie des scores.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-gray-500">{filtered.length} match{filtered.length > 1 ? 's' : ''} trouvé{filtered.length > 1 ? 's' : ''}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  <th className="px-3 py-2.5 text-left hidden md:table-cell">Catégorie</th>
                  <th className="px-3 py-2.5 text-left hidden sm:table-cell">Round</th>
                  <th className="px-3 py-2.5 text-left hidden lg:table-cell">Tatami</th>
                  <th className="px-3 py-2.5 text-right">Rouge</th>
                  <th className="px-3 py-2.5 text-center w-20">Score</th>
                  <th className="px-3 py-2.5 text-left">Bleu</th>
                  <th className="px-3 py-2.5 text-center hidden sm:table-cell">Résultat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map(m => {
                  const redWon = m.winner_side === 'red';
                  const blueWon = m.winner_side === 'blue';
                  return (
                    <tr key={m.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-3 py-2.5 hidden md:table-cell">
                        <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">{m.category_name || '—'}</span>
                      </td>
                      <td className="px-3 py-2.5 hidden sm:table-cell text-xs text-gray-500">{m.round_name || '—'}</td>
                      <td className="px-3 py-2.5 hidden lg:table-cell text-xs text-gray-400 font-mono">T{m.tatami_number ?? '—'}</td>
                      <td className="px-3 py-2.5 text-right">
                        <div className={`font-medium text-sm ${redWon ? 'text-red-700' : 'text-gray-700'}`}>
                          {m.red_athlete_name || '—'}
                          {redWon && <span className="ml-1 text-xs">🏆</span>}
                        </div>
                        <div className="text-xs text-gray-400">{m.red_club || ''}</div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className={`font-bold text-base font-mono ${redWon ? 'text-red-600' : 'text-gray-500'}`}>
                            {m.red_score ?? '—'}
                          </span>
                          <span className="text-gray-300 text-xs">vs</span>
                          <span className={`font-bold text-base font-mono ${blueWon ? 'text-blue-600' : 'text-gray-500'}`}>
                            {m.blue_score ?? '—'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className={`font-medium text-sm ${blueWon ? 'text-blue-700' : 'text-gray-700'}`}>
                          {m.blue_athlete_name || '—'}
                          {blueWon && <span className="ml-1 text-xs">🏆</span>}
                        </div>
                        <div className="text-xs text-gray-400">{m.blue_club || ''}</div>
                      </td>
                      <td className="px-3 py-2.5 text-center hidden sm:table-cell">
                        {m.match_status ? (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            m.match_status === 'completed' || m.match_status === 'terminé'
                              ? 'bg-green-50 text-green-700 border border-green-200' :'bg-gray-50 text-gray-500 border border-gray-200'
                          }`}>
                            {m.match_status === 'completed' ? 'Terminé' : m.match_status}
                          </span>
                        ) : <span className="text-gray-300">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type TabId = 'categories' | 'medals' | 'clubs' | 'athletes' | 'matchups';

export default function PublicCompetitionResultsPage() {
  const supabase = createClient();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [results, setResults] = useState<MedalResult[]>([]);
  const [collective,setCollective]=useState<CollectiveStanding[]>([]);
  const [rectified,setRectified]=useState(0);
  const fetchVersion=useRef(0);
  const {user,profile}=useAuth();
  const [matchups, setMatchups] = useState<MatchupRecord[]>([]);
  const [activeTab, setActiveTab] = useState<TabId>('categories');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [matchupSearch, setMatchupSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [workflowPhaseLoading, setWorkflowPhaseLoading] = useState(false);
  const [matchupsLoading, setMatchupsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch competitions with results_pushed = true (published results)
  useEffect(() => {
    const fetchComps = async () => {
      setLoading(true);
      const { data, error: err } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, venue, status, comp_type')
        .eq('results_pushed', true)
        .order('date_start', { ascending: false })
        .limit(20);
      if (err) {
        // Fallback: fetch all completed competitions
        const { data: fallback } = await supabase
          .from('competitions')
          .select('id, name, date_start, city, venue, status, comp_type')
          .eq('status', 'terminée')
          .order('date_start', { ascending: false })
          .limit(20);
        if (fallback && fallback.length > 0) {
          setCompetitions(fallback as Competition[]);
          setSelectedCompId(fallback[0].id);
        }
      } else if (data && data.length > 0) {
        setCompetitions(data as Competition[]);
        setSelectedCompId(data[0].id);
      } else {
        // Fallback: all competitions
        const { data: all } = await supabase
          .from('competitions')
          .select('id, name, date_start, city, venue, status, comp_type')
          .order('date_start', { ascending: false })
          .limit(20);
        if (all) {
          setCompetitions(all as Competition[]);
          if (all.length > 0) setSelectedCompId(all[0].id);
        }
      }
      setLoading(false);
    };
    fetchComps();
  }, []);

  // Fetch results for selected competition
  const fetchResults = useCallback(async () => {
    if (!selectedCompId) return;
    const ticket=++fetchVersion.current;
    setResultsLoading(true);
    setCollective([]);setRectified(0);
    setWorkflowPhaseLoading(true);
    setError(null);
    const { data: workflowState, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('phase')
      .eq('competition_id', selectedCompId)
      .maybeSingle();
    if(ticket!==fetchVersion.current)return;
    if (workflowError) {
      setError(workflowError.message);
      setWorkflowPhase(null);
      setResults([]);
      setWorkflowPhaseLoading(false);
      setResultsLoading(false);
      return;
    }
    setWorkflowPhase(workflowState?.phase ?? null);
    setWorkflowPhaseLoading(false);
    if (workflowState?.phase !== 'published' && workflowState?.phase !== 'archived') {
      setResults([]);
      setResultsLoading(false);
      return;
    }

    const { data, error: err } = await supabase
      .from('competition_final_results')
      .select('id, competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score')
      .eq('competition_id', selectedCompId)
      .order('final_rank');
    if(ticket!==fetchVersion.current)return;
    if (err) {
      setError(err.message);
      setResults([]);
    } else {
      try {
        const {data: versions,error: versionError}=await supabase.rpc('phase388_public_versions',{p_competition:selectedCompId});
        if(ticket!==fetchVersion.current)return;
        if(versionError)throw Error('Impossible de vérifier les versions officielles.');
        const effective=applyPublishedVersions((data as MedalResult[])||[],versions);
        setResults(effective.results);setCollective(effective.collective);setRectified(effective.rectified);
      }catch(e){if(ticket!==fetchVersion.current)return;setResults([]);setCollective([]);setRectified(0);setError(e instanceof Error?e.message:'Version officielle indisponible.');}
    }
    setResultsLoading(false);
  }, [selectedCompId]);

  // Fetch matchup history for selected competition
  const fetchMatchups = useCallback(async () => {
    if (!selectedCompId) return;
    setMatchupsLoading(true);
    const { data: workflowState, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('phase')
      .eq('competition_id', selectedCompId)
      .maybeSingle();
    if (workflowError || workflowState?.phase !== 'published') {
      setMatchups([]);
      setMatchupsLoading(false);
      return;
    }
    setWorkflowPhase('published');
    // Try match_scores first, then bracket_matches as fallback
    const { data: ms } = await supabase
      .from('match_scores')
      .select('id, red_athlete_name:athlete_red_name, blue_athlete_name:athlete_blue_name, red_club:athlete_red_club, blue_club:athlete_blue_club, winner_side, red_score:score_red, blue_score:score_blue, round_name, category_name, tatami_number, created_at')
      .eq('competition_id', selectedCompId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (ms && ms.length > 0) {
      setMatchups(ms as MatchupRecord[]);
    } else {
      // Fallback: bracket_matches
      const { data: bm } = await supabase
        .from('bracket_matches')
        .select('id, category_name, created_at')
        .eq('competition_id', selectedCompId)
        .order('created_at', { ascending: false })
        .limit(200);
      setMatchups((bm as MatchupRecord[]) || []);
    }
    setMatchupsLoading(false);
  }, [selectedCompId]);

  useEffect(() => { fetchResults(); fetchMatchups(); }, [fetchResults, fetchMatchups]);

  // Derived data
  const filteredResults = results.filter(r => {
    const disc = (r.event_type || '').toLowerCase();
    const matchDiscipline = disciplineFilter === 'all' || disc === disciplineFilter || r.event_type === disciplineFilter;
    const matchSearch = !searchQuery || r.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) || (r.athlete_club || '').toLowerCase().includes(searchQuery.toLowerCase()) || r.category_name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchDiscipline && matchSearch;
  });

  const groupedResults = groupResultsByCategory(filteredResults);
  const clubStandings = buildClubStandings(results);
  const athleteStandings = buildAthleteStandings(results);

  const totalGold = results.filter(r => r.medal === 'gold').length;
  const totalSilver = results.filter(r => r.medal === 'silver').length;
  const totalBronze = results.filter(r => r.medal === 'bronze').length;
  const totalCategories = Object.keys(groupResultsByCategory(results)).length;

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  const uniqueDisciplines = Array.from(new Set(results.map(r => r.event_type).filter(Boolean)));

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'categories', label: 'Résultats par Catégorie', icon: <Filter size={15} /> },
    { id: 'medals',     label: 'Classement Médailles',    icon: <Medal size={15} /> },
    { id: 'clubs',      label: 'Standings Clubs',         icon: <Building2 size={15} /> },
    { id: 'athletes',   label: 'Standings Athlètes',      icon: <Users size={15} /> },
    { id: 'matchups',   label: 'Historique Matchs',       icon: <History size={15} /> },
  ];

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-64 gap-2 text-gray-400">
          <div className="w-6 h-6 border-2 border-gray-200 border-t-orange-500 rounded-full animate-spin" />
          Chargement des compétitions…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Trophy size={22} className="text-orange-500" />
              <h1 className="text-2xl font-bold text-gray-900">Résultats des Compétitions</h1>
            </div>
            <p className="text-sm text-gray-500">Classements finaux, palmarès, historique des matchs et résultats téléchargeables</p>
          </div>
          <div className="flex items-center gap-2">
            {selectedComp && results.length > 0 && (
              <button
                onClick={() => exportResultsCSV(selectedComp, results)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors shadow-sm"
              >
                <Download size={13} /> Télécharger résultats complets
              </button>
            )}
            <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded-lg text-xs text-green-700 font-medium">
              <Globe size={13} />
              Accès public
            </div>
          </div>
        </div>

        {rectified>0&&<p className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-900">{rectified} résultats rectifiés officiellement. Les scores et matchs historiques ne sont pas réécrits.</p>}
        {selectedCompId&&(workflowPhase==='published'||workflowPhase==='archived')&&<OfficialAwardDocument key={selectedCompId} competitionId={selectedCompId}/>}
        {collective.length>0&&<section className="bg-white border rounded-xl p-4 space-y-2"><h2 className="font-semibold">Poomsae — classements collectifs certifiés</h2>{collective.map(r=><div key={r.result_id} className="text-sm flex justify-between gap-2"><span>{r.category} · {r.kind==='pair'?'Paire':'Équipe'} · {r.name} ({r.club})</span><span>Place {r.rank}</span></div>)}</section>}
        {user&&profile?.isActive&&selectedCompId&&(workflowPhase==='published'||workflowPhase==='archived')&&<PostPublicationReview key={user.id+':'+selectedCompId} userId={user.id} federal={false} competitionId={selectedCompId} results={results} onApplied={()=>{void fetchResults();}}/>}

        {/* Competition Selector */}
        {competitions.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center text-amber-700">
            <Trophy size={32} className="mx-auto mb-2 opacity-40" />
            <p className="font-medium">Aucun résultat publié pour le moment</p>
            <p className="text-sm mt-1 text-amber-600">Les résultats apparaîtront ici après publication par la fédération.</p>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Sélectionner une compétition</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {competitions.map(comp => (
                <button
                  key={comp.id}
                  onClick={() => setSelectedCompId(comp.id)}
                  className={`text-left p-3 rounded-lg border-2 transition-all ${
                    selectedCompId === comp.id
                      ? 'border-orange-400 bg-orange-50' : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <div className="font-semibold text-gray-800 text-sm leading-tight mb-1">{comp.name}</div>
                  <div className="flex items-center gap-1 text-xs text-gray-500 mb-1.5">
                    <Calendar size={11} />
                    {comp.date_start ? new Date(comp.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                  </div>
                  {comp.city && (
                    <div className="flex items-center gap-1 text-xs text-gray-400">
                      <MapPin size={11} />
                      {comp.city}
                    </div>
                  )}
                  {comp.comp_type && (
                    <div className="mt-2">
                      <DisciplineTag discipline={comp.comp_type} />
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* KPI Stats */}
        {selectedComp && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Catégories', value: totalCategories, icon: <Filter size={18} className="text-blue-500" />, bg: 'bg-blue-50', border: 'border-blue-100' },
              { label: 'Médailles Or', value: totalGold, icon: <span className="text-xl">🥇</span>, bg: 'bg-yellow-50', border: 'border-yellow-100' },
              { label: 'Médailles Argent', value: totalSilver, icon: <span className="text-xl">🥈</span>, bg: 'bg-slate-50', border: 'border-slate-200' },
              { label: 'Médailles Bronze', value: totalBronze, icon: <span className="text-xl">🥉</span>, bg: 'bg-orange-50', border: 'border-orange-100' },
            ].map(kpi => (
              <div key={kpi.label} className={`${kpi.bg} border ${kpi.border} rounded-xl p-4 flex items-center gap-3`}>
                <div>{kpi.icon}</div>
                <div>
                  <div className="text-2xl font-bold text-gray-800">{kpi.value}</div>
                  <div className="text-xs text-gray-500">{kpi.label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tabs */}
        {selectedComp && (
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="flex border-b border-gray-200 overflow-x-auto">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                    activeTab === tab.id
                      ? 'border-orange-500 text-orange-600 bg-orange-50/50' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-4">

              {resultsLoading && activeTab !== 'matchups' ? (
                <div className="flex items-center justify-center py-12 gap-2 text-gray-400">
                  <div className="w-5 h-5 border-2 border-gray-200 border-t-orange-500 rounded-full animate-spin" />
                  Chargement des résultats…
                </div>
              ) : error && activeTab !== 'matchups' ? (
                <div className="text-center py-12 text-red-500">
                  <p className="text-sm font-medium">Erreur lors du chargement</p>
                  <p className="text-xs mt-1 text-red-400">{error}</p>
                  <button onClick={fetchResults} className="mt-3 flex items-center gap-1.5 mx-auto px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs font-medium hover:bg-red-100 transition-colors">
                    <RefreshCw size={12} /> Réessayer
                  </button>
                </div>
              ) : !workflowPhaseLoading && workflowPhase !== 'published' && workflowPhase !== 'archived' ? (
                <div className="text-center py-12 text-amber-800">
                  <Globe size={32} className="mx-auto mb-3 text-amber-500" />
                  <p className="text-sm font-semibold">Résultats non publiés</p>
                  <p className="text-xs mt-1 text-amber-700">Les résultats et l’historique des matchs apparaîtront après la publication officielle.</p>
                </div>
              ) : (
                <>
                  {/* ── Tab: Résultats par Catégorie ── */}
                  {activeTab === 'categories' && (
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1">
                          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher athlète, club, catégorie..."
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                          />
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          <button
                            onClick={() => setDisciplineFilter('all')}
                            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${disciplineFilter === 'all' ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}`}
                          >
                            Toutes
                          </button>
                          {uniqueDisciplines.map(d => (
                            <button
                              key={d}
                              onClick={() => setDisciplineFilter(d.toLowerCase())}
                              className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                                disciplineFilter === d.toLowerCase()
                                  ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                              }`}
                            >
                              {disciplineConfig[d]?.label ?? d}
                            </button>
                          ))}
                        </div>
                      </div>

                      {Object.keys(groupedResults).length === 0 ? (
                        <div className="text-center py-12 text-gray-400">
                          <Trophy size={40} className="mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Aucun résultat trouvé</p>
                          <p className="text-xs mt-1 text-gray-300">Les résultats seront disponibles après publication officielle.</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {Object.entries(groupedResults).map(([key, res]) => (
                            <CategoryCard
                              key={key}
                              groupKey={key}
                              results={res}
                              onDownload={(category) => selectedComp && exportResultsCSV(selectedComp, results, category)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── Tab: Classement Médailles ── */}
                  {activeTab === 'medals' && (
                    <div className="space-y-3">
                      <p className="text-xs text-gray-500 mb-3">Classement complet des médailles par athlète</p>
                      {results.filter(r => r.medal).length === 0 ? (
                        <div className="text-center py-12 text-gray-400">
                          <Medal size={40} className="mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Aucune médaille enregistrée</p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                                <th className="px-4 py-2.5 text-left w-12">#</th>
                                <th className="px-4 py-2.5 text-left">Athlète</th>
                                <th className="px-4 py-2.5 text-left hidden sm:table-cell">Club</th>
                                <th className="px-4 py-2.5 text-left hidden md:table-cell">Catégorie</th>
                                <th className="px-4 py-2.5 text-left hidden sm:table-cell">Discipline</th>
                                <th className="px-4 py-2.5 text-center">Médaille</th>
                                <th className="px-4 py-2.5 text-center hidden sm:table-cell">Score</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {results
                                .filter(r => r.medal)
                                .sort((a, b) => {
                                  const order: Record<MedalType, number> = { gold: 0, silver: 1, bronze: 2 };
                                  return (order[a.medal!] ?? 3) - (order[b.medal!] ?? 3);
                                })
                                .map((r, idx) => (
                                  <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                                    <td className="px-4 py-2.5 text-gray-400 text-xs font-mono">{idx + 1}</td>
                                    <td className="px-4 py-2.5">
                                      <div className="font-medium text-gray-800">{r.athlete_name}</div>
                                    </td>
                                    <td className="px-4 py-2.5 hidden sm:table-cell text-xs text-gray-600">{r.athlete_club || '—'}</td>
                                    <td className="px-4 py-2.5 hidden md:table-cell text-xs text-gray-500">{r.category_name}</td>
                                    <td className="px-4 py-2.5 hidden sm:table-cell"><DisciplineTag discipline={r.event_type} /></td>
                                    <td className="px-4 py-2.5 text-center"><MedalBadge medal={r.medal} rank={r.final_rank} /></td>
                                    <td className="px-4 py-2.5 text-center hidden sm:table-cell">
                                      {r.total_score != null ? <span className="text-xs font-mono font-semibold text-gray-700 bg-gray-100 px-2 py-0.5 rounded">{r.total_score}</span> : <span className="text-gray-300">—</span>}
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── Tab: Standings Clubs ── */}
                  {activeTab === 'clubs' && (
                    <div className="space-y-3">
                      <p className="text-xs text-gray-500 mb-3">Classement des clubs par nombre de médailles</p>
                      {clubStandings.length === 0 ? (
                        <div className="text-center py-12 text-gray-400">
                          <Building2 size={40} className="mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Aucun classement club disponible</p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                                <th className="px-4 py-2.5 text-left w-12">Rang</th>
                                <th className="px-4 py-2.5 text-left">Club</th>
                                <th className="px-4 py-2.5 text-center">🥇</th>
                                <th className="px-4 py-2.5 text-center">🥈</th>
                                <th className="px-4 py-2.5 text-center">🥉</th>
                                <th className="px-4 py-2.5 text-center hidden sm:table-cell">Total</th>
                                <th className="px-4 py-2.5 text-center hidden sm:table-cell">Points</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {clubStandings.map(club => (
                                <tr key={club.club_name} className={`hover:bg-gray-50 transition-colors ${club.rank === 1 ? 'bg-yellow-50/30' : ''}`}>
                                  <td className="px-4 py-2.5"><RankBadge rank={club.rank} /></td>
                                  <td className="px-4 py-2.5">
                                    <div className="flex items-center gap-2">
                                      <Building2 size={14} className="text-gray-400 shrink-0" />
                                      <span className="font-medium text-gray-800">{club.club_name}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-2.5 text-center font-bold text-yellow-600">{club.gold}</td>
                                  <td className="px-4 py-2.5 text-center font-bold text-slate-500">{club.silver}</td>
                                  <td className="px-4 py-2.5 text-center font-bold text-orange-600">{club.bronze}</td>
                                  <td className="px-4 py-2.5 text-center hidden sm:table-cell">
                                    <span className="font-semibold text-gray-700 bg-gray-100 px-2 py-0.5 rounded text-xs">{club.total_medals}</span>
                                  </td>
                                  <td className="px-4 py-2.5 text-center hidden sm:table-cell">
                                    <span className="font-semibold text-blue-600 text-sm">{club.total_points}</span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── Tab: Standings Athlètes ── */}
                  {activeTab === 'athletes' && (
                    <div className="space-y-3">
                      <p className="text-xs text-gray-500 mb-3">Classement individuel des athlètes par total de médailles</p>
                      {athleteStandings.length === 0 ? (
                        <div className="text-center py-12 text-gray-400">
                          <Users size={40} className="mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Aucun classement athlète disponible</p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                                <th className="px-4 py-2.5 text-left w-12">Rang</th>
                                <th className="px-4 py-2.5 text-left">Athlète</th>
                                <th className="px-4 py-2.5 text-left hidden sm:table-cell">Club</th>
                                <th className="px-4 py-2.5 text-center">🥇</th>
                                <th className="px-4 py-2.5 text-center">🥈</th>
                                <th className="px-4 py-2.5 text-center">🥉</th>
                                <th className="px-4 py-2.5 text-center hidden sm:table-cell">Points</th>
                                <th className="px-4 py-2.5 text-left hidden md:table-cell">Disciplines</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {athleteStandings.map(ath => (
                                <tr key={ath.athlete_name} className={`hover:bg-gray-50 transition-colors ${ath.rank === 1 ? 'bg-yellow-50/30' : ''}`}>
                                  <td className="px-4 py-2.5"><RankBadge rank={ath.rank} /></td>
                                  <td className="px-4 py-2.5">
                                    <div className="font-medium text-gray-800">{ath.athlete_name}</div>
                                  </td>
                                  <td className="px-4 py-2.5 hidden sm:table-cell text-xs text-gray-600">{ath.club_name}</td>
                                  <td className="px-4 py-2.5 text-center font-bold text-yellow-600">{ath.gold}</td>
                                  <td className="px-4 py-2.5 text-center font-bold text-slate-500">{ath.silver}</td>
                                  <td className="px-4 py-2.5 text-center font-bold text-orange-600">{ath.bronze}</td>
                                  <td className="px-4 py-2.5 text-center hidden sm:table-cell">
                                    <span className="font-semibold text-blue-600 text-sm">{ath.total_points}</span>
                                  </td>
                                  <td className="px-4 py-2.5 hidden md:table-cell">
                                    <div className="flex flex-wrap gap-1">
                                      {ath.disciplines.map(d => <DisciplineTag key={d} discipline={d} />)}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── Tab: Historique Matchs ── */}
                  {activeTab === 'matchups' && (
                    <MatchupHistoryTab
                      matchups={matchups}
                      matchupsLoading={matchupsLoading}
                      matchupSearch={matchupSearch}
                      setMatchupSearch={setMatchupSearch}
                      competition={selectedComp}
                      onDownload={() => selectedComp && exportMatchupsCSV(selectedComp, matchups)}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Footer note */}
        <div className="flex items-center gap-2 text-xs text-gray-400 bg-white border border-gray-100 rounded-lg px-4 py-3">
          <Eye size={13} />
          <span>Cette page est en lecture seule. Les résultats sont publiés par la fédération après validation officielle. Les fichiers CSV sont téléchargeables par compétition et par catégorie.</span>
        </div>

      </div>
    </div>
  );
}
