'use client';
import { downloadDocument } from '@/lib/privateDocuments';
import { makePrivateReference } from '@/lib/privateDocumentReference';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import {
  Calendar,
  Trophy,
  Medal,
  Award,
  Download,
  FileText,
  CheckCircle,
  Clock,
  XCircle,
  AlertCircle,
  Star,
  TrendingUp,
  TrendingDown,
  User,
  MapPin,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Shield,
  Target,
  BarChart2,
  Activity,
  Minus,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EventRegistration {
  id: string;
  event_id: string;
  full_name: string;
  email: string;
  registration_status: string;
  submitted_at: string;
  check_in_time: string | null;
  tkd_events?: {
    title: string;
    event_type: string;
    event_status: string;
    date_start: string;
    date_end: string | null;
    venue: string | null;
    city: string | null;
  } | null;
}

interface CompetitionEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string | null;
  location?: string | null;
  category: string | null;
  result: string | null;
  rank: number | null;
  notes: string | null;
  created_at: string;
}

interface PoomsaeRanking {
  id: string;
  poomsae_name: string;
  score_accuracy: number;
  score_presentation: number;
  final_score: number | null;
  rank_position: number | null;
  created_at: string;
}

interface MatchScore {
  id: string;
  athlete_red_name: string;
  athlete_blue_name: string;
  score_red: number;
  score_blue: number;
  winner_side: string | null;
  created_at: string;
  athlete_red_id: string | null;
  athlete_blue_id: string | null;
}

interface CertificateEntry {
  name: string;
  path: string;
  url: string;
  uploaded_at: string;
}

interface AthleteInfo {
  id: string;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  category: string;
  certificate_urls?: CertificateEntry[];
}

interface LeaderboardEntry {
  id: string;
  athlete_name: string;
  club_name: string | null;
  category_name: string;
  competition_type: string;
  gender: string;
  age_group: string;
  weight_class: string | null;
  total_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_competitions: number;
  wins: number;
  losses: number;
  win_rate: number;
  rank_position: number;
  previous_rank: number | null;
  rank_delta: number;
  season: string;
  last_competition_date: string | null;
}

interface PerformanceMetric {
  id: string;
  period_label: string;
  period_month: number | null;
  period_year: number | null;
  wins: number;
  losses: number;
  draws: number;
  total_matches: number;
  win_rate: number;
  avg_score: number;
  poomsae_avg: number;
  attendance_rate: number;
  sessions_attended: number;
  sessions_total: number;
  notes: string | null;
}

interface FinalResult {
  id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: string | null;
  total_score: number | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  created_at: string;
}

// ─── Status Config ────────────────────────────────────────────────────────────

const REGISTRATION_STATUS: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  approved: { label: 'Approuvé', color: 'bg-secondary-100 text-secondary-700', icon: <CheckCircle className="w-3.5 h-3.5" /> },
  pending: { label: 'En attente', color: 'bg-amber-100 text-amber-700', icon: <Clock className="w-3.5 h-3.5" /> },
  rejected: { label: 'Refusé', color: 'bg-red-100 text-red-700', icon: <XCircle className="w-3.5 h-3.5" /> },
  waitlisted: { label: "Liste d'attente", color: 'bg-blue-100 text-blue-700', icon: <AlertCircle className="w-3.5 h-3.5" /> },
};

const RESULT_COLOR: Record<string, string> = {
  '1er': 'text-yellow-600',
  '2e': 'text-slate-500',
  '3e': 'text-amber-700',
  Or: 'text-yellow-600',
  Argent: 'text-slate-500',
  Bronze: 'text-amber-700',
};

const BELT_COLORS: Record<string, string> = {
  blanche: 'bg-white border border-navy-300 text-navy-700',
  jaune: 'bg-yellow-100 text-yellow-800',
  orange: 'bg-orange-100 text-orange-800',
  verte: 'bg-green-100 text-green-800',
  bleue: 'bg-blue-100 text-blue-800',
  rouge: 'bg-red-100 text-red-800',
  '1dan': 'bg-navy-800 text-white',
  '2dan': 'bg-navy-800 text-white',
  '3dan': 'bg-navy-800 text-white',
  '4dan': 'bg-navy-800 text-white',
  '5dan': 'bg-navy-900 text-yellow-300',
  '6dan': 'bg-navy-900 text-yellow-300',
};

const MEDAL_COLORS: Record<string, { bg: string; text: string; border: string; label: string }> = {
  gold: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200', label: 'Or' },
  silver: { bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200', label: 'Argent' },
  bronze: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', label: 'Bronze' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatDate = (d: string | null | undefined) => {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatEventType = (t: string) => {
  const map: Record<string, string> = {
    kyorugi: 'Kyorugi',
    poomsae: 'Poomsae',
    competition: 'Compétition',
    formation: 'Formation',
    stage: 'Stage',
    ceremonie: 'Cérémonie',
  };
  return map[t?.toLowerCase()] ?? t ?? '—';
};

const formatBelt = (belt: string) =>
  belt
    ?.replace(/(\d)(dan)/, '$1er Dan')
    .replace('blanche', 'Blanche')
    .replace('jaune', 'Jaune')
    .replace('orange', 'Orange')
    .replace('verte', 'Verte')
    .replace('bleue', 'Bleue')
    .replace('rouge', 'Rouge') ?? '';

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ value, label, color }: { value: string | number; label: string; color: string }) {
  const colorMap: Record<string, string> = {
    primary: 'bg-primary-50 text-primary-700',
    secondary: 'bg-secondary-50 text-secondary-700',
    amber: 'bg-amber-50 text-amber-700',
    yellow: 'bg-yellow-50 text-yellow-700',
    slate: 'bg-slate-50 text-slate-600',
    green: 'bg-green-50 text-green-700',
  };
  return (
    <div className={`rounded-xl p-3 text-center ${colorMap[color] ?? 'bg-navy-50 text-navy-700'}`}>
      <div className="text-xl font-800 font-tabular leading-none">{value}</div>
      <div className="text-[10px] font-500 mt-1 leading-tight">{label}</div>
    </div>
  );
}

function EmptyState({ icon, message }: { icon: React.ReactNode; message: string }) {
  return (
    <div className="py-14 flex flex-col items-center text-center px-6">
      <div className="text-navy-300 mb-3">{icon}</div>
      <p className="font-500 text-navy-600">{message}</p>
    </div>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-navy-400">{label}</p>
      <p className="text-sm font-500 text-navy-700 mt-0.5">{value}</p>
    </div>
  );
}

// ─── Tab type ─────────────────────────────────────────────────────────────────

type Tab = 'registrations' | 'history' | 'rankings' | 'statistics' | 'certificates';

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthletePortalPage() {
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'federation', 'ligue']);
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<Tab>('registrations');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data states
  const [athleteInfo, setAthleteInfo] = useState<AthleteInfo | null>(null);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [competitionHistory, setCompetitionHistory] = useState<CompetitionEntry[]>([]);
  const [poomsaeRankings, setPoomsaeRankings] = useState<PoomsaeRanking[]>([]);
  const [matchScores, setMatchScores] = useState<MatchScore[]>([]);
  const [certificates, setCertificates] = useState<CertificateEntry[]>([]);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [performanceMetrics, setPerformanceMetrics] = useState<PerformanceMetric[]>([]);
  const [finalResults, setFinalResults] = useState<FinalResult[]>([]);

  // UI states
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [documentError, setDocumentError] = useState('');

  // ── Fetch athlete profile ──────────────────────────────────────────────────
  const fetchAthleteInfo = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, category, certificate_urls')
      .eq('user_id', user.id)
      .maybeSingle();
    if (data) setAthleteInfo(data as AthleteInfo);
  }, [user]);

  // ── Fetch event registrations ──────────────────────────────────────────────
  const fetchRegistrations = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('event_registrations')
      .select(`
        id, event_id, full_name, email, registration_status, submitted_at, check_in_time,
        tkd_events!event_registrations_event_id_fkey ( title, event_type, event_status, date_start, date_end, venue, city )`)
      .eq('user_id', user.id)
      .order('submitted_at', { ascending: false });
    if (data) setRegistrations(data as unknown as EventRegistration[]);
  }, [user]);

  // ── Fetch competition history ──────────────────────────────────────────────
  const fetchHistory = useCallback(async () => {
    if (!athleteInfo?.id) return;
    const { data } = await supabase
      .from('athlete_competition_entries')
      .select('id, competition_name, competition_type, competition_date, location, category, result, rank:rank_position, notes, created_at')
      .eq('athlete_id', athleteInfo.id)
      .order('competition_date', { ascending: false });
    if (data) setCompetitionHistory(data as CompetitionEntry[]);
  }, [athleteInfo?.id]);

  // ── Fetch poomsae rankings ─────────────────────────────────────────────────
  const fetchPoomsaeRankings = useCallback(async () => {
    if (!athleteInfo?.id) return;
    const { data } = await supabase
      .from('poomsae_rankings')
      .select('id, poomsae_name, score_accuracy, score_presentation, final_score, rank_position, created_at')
      .eq('athlete_id', athleteInfo.id)
      .order('created_at', { ascending: false });
    if (data) setPoomsaeRankings(data as PoomsaeRanking[]);
  }, [athleteInfo?.id]);

  // ── Fetch match scores ─────────────────────────────────────────────────────
  const fetchMatchScores = useCallback(async () => {
    if (!athleteInfo?.id) return;
    const { data } = await supabase
      .from('match_scores')
      .select('id, athlete_red_id, athlete_blue_id, athlete_red_name, athlete_blue_name, score_red, score_blue, winner_side, created_at')
      .or(`athlete_red_id.eq.${athleteInfo.id},athlete_blue_id.eq.${athleteInfo.id}`)
      .order('created_at', { ascending: false })
      .limit(20);
    if (data) setMatchScores(data as MatchScore[]);
  }, [athleteInfo?.id]);

  // ── Fetch leaderboard entries ──────────────────────────────────────────────
  const fetchLeaderboard = useCallback(async () => {
    if (!athleteInfo?.id) return;
    const { data } = await supabase
      .from('historical_leaderboard')
      .select('id, athlete_name, club_name, category_name, competition_type, gender, age_group, weight_class, total_points, gold_medals, silver_medals, bronze_medals, total_competitions, wins, losses, win_rate, rank_position, previous_rank, rank_delta, season, last_competition_date')
      .eq('athlete_id', athleteInfo.id)
      .order('rank_position', { ascending: true });
    if (data) setLeaderboardEntries(data as LeaderboardEntry[]);
  }, [athleteInfo?.id]);

  // ── Fetch performance metrics ──────────────────────────────────────────────
  const fetchPerformanceMetrics = useCallback(async () => {
    if (!athleteInfo?.id) return;
    const { data } = await supabase
      .from('athlete_performance_metrics')
      .select('id, period_label, period_month, period_year, wins, losses, draws, total_matches, win_rate, avg_score, poomsae_avg, attendance_rate, sessions_attended, sessions_total, notes')
      .eq('athlete_id', athleteInfo.id)
      .order('period_year', { ascending: false })
      .order('period_month', { ascending: false })
      .limit(12);
    if (data) setPerformanceMetrics(data as PerformanceMetric[]);
  }, [athleteInfo?.id]);

  // ── Fetch final results ────────────────────────────────────────────────────
  const fetchFinalResults = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('competition_final_results')
      .select('id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score, ranking_points_awarded, ranking_delta, previous_rank, new_rank, created_at')
      .eq('athlete_id', user.id)
      .order('created_at', { ascending: false });
    if (data) setFinalResults(data as FinalResult[]);
  }, [user]);

  // ── Fetch certificates ─────────────────────────────────────────────────────
  const fetchCertificates = useCallback(async () => {
    if (!athleteInfo) return;
    const certs: CertificateEntry[] = [];
    if (athleteInfo.certificate_urls && Array.isArray(athleteInfo.certificate_urls)) {
      certs.push(...athleteInfo.certificate_urls);
    }
    try {
      const { data: files } = await supabase.storage
        .from('athlete-documents')
        .list(`${athleteInfo.id}/certificates`, { limit: 50 });
      if (files) {
        for (const f of files) {
          if (certs.find((c) => c.path?.includes(f.name))) continue;
          const reference = makePrivateReference('athlete-documents', `${athleteInfo.id}/certificates/${f.name}`);
          certs.push({
            name: f.name,
            path: `${athleteInfo.id}/certificates/${f.name}`,
            url: reference,
            uploaded_at: f.created_at ?? '',
          });
        }
      }
    } catch {
      // bucket may not exist — ignore
    }
    setCertificates(certs);
  }, [athleteInfo]);

  // ── Initial load ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    setLoading(true);
    fetchAthleteInfo().finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    if (!athleteInfo) return;
    fetchRegistrations();
    fetchHistory();
    fetchPoomsaeRankings();
    fetchMatchScores();
    fetchCertificates();
    fetchLeaderboard();
    fetchPerformanceMetrics();
    fetchFinalResults();
  }, [athleteInfo]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchAthleteInfo();
    await Promise.all([
      fetchRegistrations(),
      fetchHistory(),
      fetchPoomsaeRankings(),
      fetchMatchScores(),
      fetchCertificates(),
      fetchLeaderboard(),
      fetchPerformanceMetrics(),
      fetchFinalResults(),
    ]);
    setRefreshing(false);
  };

  // ── Download certificate ───────────────────────────────────────────────────
  const handleDownload = async (cert: CertificateEntry) => {
    setDownloadingId(cert.path);
    setDocumentError('');
    try {
      await downloadDocument(cert.url, ['athlete-files', 'athlete-documents', 'athlete-certificates'], cert.name);
    } catch {
      setDocumentError('Document indisponible. Vérifiez votre connexion et vos droits.');
    } finally {
      setDownloadingId(null);
    }
  };

  // ── Computed stats ─────────────────────────────────────────────────────────
  const totalWins = competitionHistory.filter((c) => c.result?.toLowerCase().includes('1') || c.rank === 1).length;
  const totalMedals = competitionHistory.filter((c) => c.rank != null && c.rank <= 3).length;
  const approvedRegs = registrations.filter((r) => r.registration_status === 'approved').length;

  const totalGold = leaderboardEntries.reduce((s, e) => s + (e.gold_medals ?? 0), 0);
  const totalSilver = leaderboardEntries.reduce((s, e) => s + (e.silver_medals ?? 0), 0);
  const totalBronze = leaderboardEntries.reduce((s, e) => s + (e.bronze_medals ?? 0), 0);
  const totalMedalsLeaderboard = totalGold + totalSilver + totalBronze;

  const bestRank = leaderboardEntries.length > 0 ? Math.min(...leaderboardEntries.map((e) => e.rank_position)) : null;

  const latestMetric = performanceMetrics[0] ?? null;
  const totalMatchesAll = performanceMetrics.reduce((s, m) => s + (m.total_matches ?? 0), 0);
  const totalWinsAll = performanceMetrics.reduce((s, m) => s + (m.wins ?? 0), 0);
  const totalLossesAll = performanceMetrics.reduce((s, m) => s + (m.losses ?? 0), 0);
  const overallWinRate = totalMatchesAll > 0 ? Math.round((totalWinsAll / totalMatchesAll) * 100) : 0;

  const goldFinal = finalResults.filter((r) => r.medal === 'gold').length;
  const silverFinal = finalResults.filter((r) => r.medal === 'silver').length;
  const bronzeFinal = finalResults.filter((r) => r.medal === 'bronze').length;

  const displayGold = totalMedalsLeaderboard > 0 ? totalGold : goldFinal;
  const displaySilver = totalMedalsLeaderboard > 0 ? totalSilver : silverFinal;
  const displayBronze = totalMedalsLeaderboard > 0 ? totalBronze : bronzeFinal;
  const displayTotalMedals = displayGold + displaySilver + displayBronze || totalMedals;

  // ─── Tabs config ───────────────────────────────────────────────────────────

  const tabs: { key: Tab; label: string; shortLabel: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'registrations', label: 'Inscriptions', shortLabel: 'Inscrip.', icon: <Calendar className="w-4 h-4" />, count: registrations.length },
    { key: 'history', label: 'Historique', shortLabel: 'Histor.', icon: <Trophy className="w-4 h-4" />, count: competitionHistory.length },
    { key: 'rankings', label: 'Résultats', shortLabel: 'Résult.', icon: <BarChart2 className="w-4 h-4" />, count: poomsaeRankings.length + matchScores.length },
    { key: 'statistics', label: 'Statistiques', shortLabel: 'Stats', icon: <Activity className="w-4 h-4" /> },
    { key: 'certificates', label: 'Certificats', shortLabel: 'Certif.', icon: <Award className="w-4 h-4" />, count: certificates.length },
  ];

  return (
    <div className="min-h-screen bg-navy-50 pb-20 sm:pb-0">
      <TopBar />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-3 mb-4 sm:mb-8">
          <div>
            <h1 className="text-lg sm:text-2xl font-700 text-navy-900 flex items-center gap-2">
              <Shield className="w-5 h-5 sm:w-6 sm:h-6 text-primary-500" />
              Mon Espace Athlète
            </h1>
            <p className="text-navy-500 text-xs sm:text-sm mt-0.5 hidden sm:block">
              Inscriptions, historique, classements, médailles et statistiques personnelles
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-3 py-2.5 bg-white border border-navy-200 rounded-xl text-navy-700 text-sm font-500 hover:bg-navy-50 transition-colors disabled:opacity-50 min-h-[44px]"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Actualiser</span>
          </button>
        </div>

        {/* ── Athlete Identity Card — compact on mobile ───────────────────── */}
        {athleteInfo && (
          <div className="bg-white rounded-xl border border-navy-200 p-4 mb-4 sm:mb-6">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                <User className="w-6 h-6 sm:w-7 sm:h-7 text-primary-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-700 text-navy-900 truncate">{athleteInfo.name}</h2>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${BELT_COLORS[athleteInfo.belt] ?? 'bg-navy-100 text-navy-700'}`}>
                    {formatBelt(athleteInfo.belt)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs text-navy-500">
                  <span className="flex items-center gap-1"><Shield className="w-3 h-3" />{athleteInfo.license_no}</span>
                  <span className="flex items-center gap-1 hidden sm:flex"><MapPin className="w-3 h-3" />{athleteInfo.club}</span>
                  <span className="flex items-center gap-1 hidden sm:flex"><Target className="w-3 h-3" />{athleteInfo.category}</span>
                </div>
                {/* Mobile-only club/category */}
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5 text-xs text-navy-500 sm:hidden">
                  <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{athleteInfo.club}</span>
                </div>
              </div>
            </div>

            {/* KPI row — scrollable on mobile */}
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none mt-4 pt-4 border-t border-navy-100 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-4 lg:grid-cols-7">
              <div className="shrink-0 sm:shrink w-[80px] sm:w-auto"><KpiCard value={approvedRegs} label="Inscrip." color="primary" /></div>
              <div className="shrink-0 sm:shrink w-[80px] sm:w-auto"><KpiCard value={displayTotalMedals} label="Médailles" color="secondary" /></div>
              {bestRank != null && <div className="shrink-0 sm:shrink w-[80px] sm:w-auto"><KpiCard value={`#${bestRank}`} label="Classement" color="amber" /></div>}
              <div className="shrink-0 sm:shrink w-[80px] sm:w-auto"><KpiCard value={displayGold} label="Or 🥇" color="yellow" /></div>
              <div className="shrink-0 sm:shrink w-[80px] sm:w-auto"><KpiCard value={displaySilver} label="Argent 🥈" color="slate" /></div>
              <div className="shrink-0 sm:shrink w-[80px] sm:w-auto"><KpiCard value={displayBronze} label="Bronze 🥉" color="amber" /></div>
              <div className="shrink-0 sm:shrink w-[80px] sm:w-auto"><KpiCard value={`${overallWinRate}%`} label="Victoires" color="green" /></div>
            </div>
          </div>
        )}

        {/* ── Desktop Tabs ─────────────────────────────────────────────────── */}
        <div className="hidden sm:flex gap-1 bg-white border border-navy-200 rounded-xl p-1 mb-6 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-500 whitespace-nowrap transition-all flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-primary-500 text-white shadow-sm'
                  : 'text-navy-600 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-600 ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-navy-100 text-navy-600'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Loading ──────────────────────────────────────────────────────── */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* ── Tab: Inscriptions ────────────────────────────────────────────── */}
        {!loading && activeTab === 'registrations' && (
          <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-navy-100 flex items-center justify-between">
              <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                <Calendar className="w-4 h-4 text-primary-500" />
                Mes Inscriptions
              </h3>
              <span className="text-xs sm:text-sm text-navy-500">{registrations.length} inscription(s)</span>
            </div>
            {registrations.length === 0 ? (
              <EmptyState icon={<Calendar className="w-10 h-10 text-navy-300" />} message="Aucune inscription trouvée" />
            ) : (
              <div className="divide-y divide-navy-50">
                {registrations.map((reg) => {
                  const status = REGISTRATION_STATUS[reg.registration_status] ?? REGISTRATION_STATUS.pending;
                  const isExpanded = expandedRow === reg.id;
                  return (
                    <div key={reg.id} className="hover:bg-navy-50/50 transition-colors">
                      <button
                        className="w-full px-4 sm:px-6 py-4 flex items-center gap-3 text-left min-h-[64px]"
                        onClick={() => setExpandedRow(isExpanded ? null : reg.id)}
                      >
                        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary-50 flex items-center justify-center shrink-0">
                          <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-primary-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-600 text-navy-900 truncate text-sm">
                            {reg.tkd_events?.title ?? 'Événement'}
                          </div>
                          <div className="text-xs text-navy-400 flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
                            <span>{formatEventType(reg.tkd_events?.event_type ?? '')}</span>
                            <span>·</span>
                            <span>{formatDate(reg.tkd_events?.date_start)}</span>
                            {reg.tkd_events?.city && <><span>·</span><span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{reg.tkd_events.city}</span></>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-600 ${status.color}`}>
                            {status.icon}{status.label}
                          </span>
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-navy-400" /> : <ChevronDown className="w-4 h-4 text-navy-400" />}
                        </div>
                      </button>
                      {isExpanded && (
                        <div className="px-4 sm:px-6 pb-4 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-navy-50/50">
                          <InfoCell label="Lieu" value={reg.tkd_events?.venue ?? '—'} />
                          <InfoCell label="Fin" value={formatDate(reg.tkd_events?.date_end)} />
                          <InfoCell label="Inscrit le" value={formatDate(reg.submitted_at)} />
                          <InfoCell label="Check-in" value={reg.check_in_time ? formatDate(reg.check_in_time) : 'Non effectué'} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Historique ──────────────────────────────────────────────── */}
        {!loading && activeTab === 'history' && (
          <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-navy-100 flex items-center justify-between">
              <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                <Trophy className="w-4 h-4 text-primary-500" />
                Historique de Compétitions
              </h3>
              <span className="text-xs sm:text-sm text-navy-500">{competitionHistory.length} compétition(s)</span>
            </div>
            {competitionHistory.length === 0 ? (
              <EmptyState icon={<Trophy className="w-10 h-10 text-navy-300" />} message="Aucun historique de compétition" />
            ) : (
              <>
                {/* Mobile: card list */}
                <div className="sm:hidden divide-y divide-navy-50">
                  {competitionHistory.map((entry) => (
                    <div key={entry.id} className="px-4 py-3.5">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="font-600 text-navy-900 text-sm leading-tight flex-1 min-w-0">{entry.competition_name}</div>
                        {entry.rank != null && (
                          <span className={`shrink-0 text-sm font-700 ${entry.rank === 1 ? 'text-yellow-600' : entry.rank === 2 ? 'text-slate-500' : entry.rank === 3 ? 'text-amber-700' : 'text-navy-600'}`}>
                            {entry.rank <= 3 && '🏅'}{entry.rank}e
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-navy-500">
                        <span>{formatEventType(entry.competition_type)}</span>
                        <span>·</span>
                        <span>{formatDate(entry.competition_date)}</span>
                        {entry.category && <><span>·</span><span>{entry.category}</span></>}
                      </div>
                      {entry.result && (
                        <span className={`inline-block mt-1.5 text-xs font-600 ${RESULT_COLOR[entry.result ?? ''] ?? 'text-navy-700'}`}>
                          {entry.result}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                {/* Desktop: table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                        <th className="px-6 py-3 text-left font-600">Compétition</th>
                        <th className="px-4 py-3 text-left font-600">Type</th>
                        <th className="px-4 py-3 text-left font-600">Date</th>
                        <th className="px-4 py-3 text-left font-600">Catégorie</th>
                        <th className="px-4 py-3 text-left font-600">Résultat</th>
                        <th className="px-4 py-3 text-left font-600">Classement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {competitionHistory.map((entry) => (
                        <tr key={entry.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-6 py-3.5">
                            <div className="font-500 text-navy-900">{entry.competition_name}</div>
                            {entry.location && <div className="text-xs text-navy-400 flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{entry.location}</div>}
                          </td>
                          <td className="px-4 py-3.5 text-navy-600">{formatEventType(entry.competition_type)}</td>
                          <td className="px-4 py-3.5 text-navy-600">{formatDate(entry.competition_date)}</td>
                          <td className="px-4 py-3.5 text-navy-600">{entry.category ?? '—'}</td>
                          <td className="px-4 py-3.5">
                            <span className={`font-600 ${RESULT_COLOR[entry.result ?? ''] ?? 'text-navy-700'}`}>
                              {entry.result ?? '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            {entry.rank != null ? (
                              <span className={`flex items-center gap-1 font-600 ${entry.rank === 1 ? 'text-yellow-600' : entry.rank === 2 ? 'text-slate-500' : entry.rank === 3 ? 'text-amber-700' : 'text-navy-600'}`}>
                                {entry.rank <= 3 && <Medal className="w-3.5 h-3.5" />}
                                {entry.rank}e
                              </span>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Tab: Résultats & Classements ─────────────────────────────────── */}
        {!loading && activeTab === 'rankings' && (
          <div className="space-y-4 sm:space-y-6">
            {/* Official final results */}
            {finalResults.length > 0 && (
              <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                  <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                    <Trophy className="w-4 h-4 text-yellow-500" />
                    Résultats Officiels
                  </h3>
                  <span className="text-xs sm:text-sm text-navy-500">{finalResults.length} résultat(s)</span>
                </div>
                {/* Mobile: cards */}
                <div className="sm:hidden divide-y divide-navy-50">
                  {finalResults.map((r) => (
                    <div key={r.id} className="px-4 py-3.5 flex items-center gap-3">
                      <div className="shrink-0">
                        {r.medal ? (
                          <span className={`px-2.5 py-1.5 rounded-xl text-sm font-700 border ${MEDAL_COLORS[r.medal]?.bg} ${MEDAL_COLORS[r.medal]?.text} ${MEDAL_COLORS[r.medal]?.border}`}>
                            {r.medal === 'gold' ? '🥇' : r.medal === 'silver' ? '🥈' : '🥉'}
                          </span>
                        ) : (
                          <span className={`px-2.5 py-1.5 rounded-xl text-sm font-700 bg-navy-50 text-navy-600`}>{r.final_rank}e</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-600 text-navy-900 text-sm truncate">{r.category_name}</div>
                        <div className="text-xs text-navy-500 mt-0.5">{r.event_type} · {formatDate(r.created_at)}</div>
                      </div>
                      <div className="text-right shrink-0">
                        {r.total_score != null && <div className="text-sm font-700 text-primary-600">{r.total_score.toFixed(2)}</div>}
                        <div className="text-xs text-secondary-600 font-600">+{r.ranking_points_awarded} pts</div>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Desktop: table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                        <th className="px-6 py-3 text-left font-600">Catégorie</th>
                        <th className="px-4 py-3 text-left font-600">Type</th>
                        <th className="px-4 py-3 text-center font-600">Classement</th>
                        <th className="px-4 py-3 text-center font-600">Médaille</th>
                        <th className="px-4 py-3 text-center font-600">Score</th>
                        <th className="px-4 py-3 text-center font-600">Points</th>
                        <th className="px-4 py-3 text-left font-600">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {finalResults.map((r) => (
                        <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-6 py-3.5 font-500 text-navy-900">{r.category_name}</td>
                          <td className="px-4 py-3.5 text-navy-600">{r.event_type}</td>
                          <td className="px-4 py-3.5 text-center">
                            <span className={`font-700 ${r.final_rank === 1 ? 'text-yellow-600' : r.final_rank === 2 ? 'text-slate-500' : r.final_rank === 3 ? 'text-amber-700' : 'text-navy-600'}`}>
                              {r.final_rank}e
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            {r.medal ? (
                              <span className={`px-2.5 py-1 rounded-full text-xs font-600 border ${MEDAL_COLORS[r.medal]?.bg} ${MEDAL_COLORS[r.medal]?.text} ${MEDAL_COLORS[r.medal]?.border}`}>
                                {MEDAL_COLORS[r.medal]?.label}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-center font-600 text-primary-600">{r.total_score?.toFixed(2) ?? '—'}</td>
                          <td className="px-4 py-3.5 text-center">
                            <span className={`font-600 ${r.ranking_points_awarded > 0 ? 'text-secondary-600' : 'text-navy-500'}`}>
                              +{r.ranking_points_awarded}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-navy-500">{formatDate(r.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Kyorugi match results */}
            <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                  <TrendingUp className="w-4 h-4 text-primary-500" />
                  Résultats Kyorugi
                </h3>
                <span className="text-xs sm:text-sm text-navy-500">{matchScores.length} match(s)</span>
              </div>
              {matchScores.length === 0 ? (
                <EmptyState icon={<TrendingUp className="w-10 h-10 text-navy-300" />} message="Aucun résultat de match" />
              ) : (
                <>
                  {/* Mobile: cards */}
                  <div className="sm:hidden divide-y divide-navy-50">
                    {matchScores.map((m) => {
                      const isRed = m.athlete_red_id === athleteInfo?.id;
                      const myScore = isRed ? m.score_red : m.score_blue;
                      const oppScore = isRed ? m.score_blue : m.score_red;
                      const oppName = isRed ? m.athlete_blue_name : m.athlete_red_name;
                      const won = m.winner_side === (isRed ? 'red' : 'blue');
                      return (
                        <div key={m.id} className="px-4 py-3.5 flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${won ? 'bg-secondary-100' : m.winner_side == null ? 'bg-navy-100' : 'bg-red-100'}`}>
                            {won ? <CheckCircle className="w-5 h-5 text-secondary-600" /> : m.winner_side == null ? <Minus className="w-5 h-5 text-navy-500" /> : <XCircle className="w-5 h-5 text-red-600" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-600 text-navy-900 text-sm truncate">{oppName}</div>
                            <div className="text-xs text-navy-500 mt-0.5">{formatDate(m.created_at)}</div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-base font-800 font-tabular">
                              <span className={won ? 'text-secondary-600' : 'text-red-600'}>{myScore}</span>
                              <span className="text-navy-400 mx-1 text-sm">–</span>
                              <span className="text-navy-600">{oppScore}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {/* Desktop: table */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                          <th className="px-6 py-3 text-left font-600">Adversaire</th>
                          <th className="px-4 py-3 text-center font-600">Score</th>
                          <th className="px-4 py-3 text-center font-600">Résultat</th>
                          <th className="px-4 py-3 text-left font-600">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {matchScores.map((m) => {
                          const isRed = m.athlete_red_id === athleteInfo?.id;
                          const myScore = isRed ? m.score_red : m.score_blue;
                          const oppScore = isRed ? m.score_blue : m.score_red;
                          const oppName = isRed ? m.athlete_blue_name : m.athlete_red_name;
                          const won = m.winner_side === (isRed ? 'red' : 'blue');
                          return (
                            <tr key={m.id} className="hover:bg-navy-50/50 transition-colors">
                              <td className="px-6 py-3.5 font-500 text-navy-900">{oppName}</td>
                              <td className="px-4 py-3.5 text-center">
                                <span className={`font-700 ${won ? 'text-secondary-600' : 'text-red-600'}`}>{myScore}</span>
                                <span className="text-navy-400 mx-1">–</span>
                                <span className="text-navy-600">{oppScore}</span>
                              </td>
                              <td className="px-4 py-3.5 text-center">
                                {m.winner_side == null ? (
                                  <span className="px-2.5 py-1 rounded-full text-xs font-600 bg-navy-100 text-navy-600">—</span>
                                ) : won ? (
                                  <span className="px-2.5 py-1 rounded-full text-xs font-600 bg-secondary-100 text-secondary-700 flex items-center gap-1 justify-center w-fit mx-auto"><CheckCircle className="w-3 h-3" />Victoire</span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-full text-xs font-600 bg-red-100 text-red-700 flex items-center gap-1 justify-center w-fit mx-auto"><XCircle className="w-3 h-3" />Défaite</span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-navy-500">{formatDate(m.created_at)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* Poomsae rankings */}
            <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                  <Star className="w-4 h-4 text-primary-500" />
                  Classements Poomsae
                </h3>
                <span className="text-xs sm:text-sm text-navy-500">{poomsaeRankings.length} entrée(s)</span>
              </div>
              {poomsaeRankings.length === 0 ? (
                <EmptyState icon={<Star className="w-10 h-10 text-navy-300" />} message="Aucun classement Poomsae" />
              ) : (
                <>
                  {/* Mobile: cards */}
                  <div className="sm:hidden divide-y divide-navy-50">
                    {poomsaeRankings.map((r) => (
                      <div key={r.id} className="px-4 py-3.5 flex items-center gap-3">
                        <div className="shrink-0 w-10 text-center">
                          {r.rank_position != null ? (
                            <span className={`text-lg font-800 ${r.rank_position === 1 ? 'text-yellow-600' : r.rank_position === 2 ? 'text-slate-500' : r.rank_position === 3 ? 'text-amber-700' : 'text-navy-600'}`}>
                              {r.rank_position <= 3 ? ['🥇','🥈','🥉'][r.rank_position - 1] : `${r.rank_position}e`}
                            </span>
                          ) : <span className="text-navy-400 text-sm">—</span>}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-600 text-navy-900 text-sm">{r.poomsae_name}</div>
                          <div className="text-xs text-navy-500 mt-0.5">{formatDate(r.created_at)}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-base font-700 text-primary-600">{r.final_score?.toFixed(2) ?? '—'}</div>
                          <div className="text-xs text-navy-400">{r.score_accuracy?.toFixed(1)} / {r.score_presentation?.toFixed(1)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Desktop: table */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                          <th className="px-6 py-3 text-left font-600">Poomsae</th>
                          <th className="px-4 py-3 text-center font-600">Précision</th>
                          <th className="px-4 py-3 text-center font-600">Présentation</th>
                          <th className="px-4 py-3 text-center font-600">Score Final</th>
                          <th className="px-4 py-3 text-center font-600">Classement</th>
                          <th className="px-4 py-3 text-left font-600">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {poomsaeRankings.map((r) => (
                          <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-6 py-3.5 font-500 text-navy-900">{r.poomsae_name}</td>
                            <td className="px-4 py-3.5 text-center text-navy-700">{r.score_accuracy?.toFixed(2) ?? '—'}</td>
                            <td className="px-4 py-3.5 text-center text-navy-700">{r.score_presentation?.toFixed(2) ?? '—'}</td>
                            <td className="px-4 py-3.5 text-center font-700 text-primary-600">{r.final_score?.toFixed(2) ?? '—'}</td>
                            <td className="px-4 py-3.5 text-center">
                              {r.rank_position != null ? (
                                <span className={`flex items-center gap-1 justify-center font-600 ${r.rank_position === 1 ? 'text-yellow-600' : r.rank_position === 2 ? 'text-slate-500' : r.rank_position === 3 ? 'text-amber-700' : 'text-navy-600'}`}>
                                  {r.rank_position <= 3 && <Medal className="w-3.5 h-3.5" />}
                                  {r.rank_position}e
                                </span>
                              ) : '—'}
                            </td>
                            <td className="px-4 py-3.5 text-navy-500">{formatDate(r.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ── Tab: Statistiques ────────────────────────────────────────────── */}
        {!loading && activeTab === 'statistics' && (
          <div className="space-y-4 sm:space-y-6">

            {/* Medal Showcase */}
            <div className="bg-white rounded-xl border border-navy-200 p-4 sm:p-6">
              <h3 className="font-600 text-navy-900 flex items-center gap-2 mb-4 sm:mb-5 text-sm sm:text-base">
                <Medal className="w-4 h-4 text-yellow-500" />
                Palmarès — Médailles
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                <div className="flex flex-col items-center justify-center p-4 sm:p-5 rounded-xl bg-yellow-50 border border-yellow-200">
                  <div className="text-3xl sm:text-4xl mb-1.5">🥇</div>
                  <div className="text-2xl sm:text-3xl font-700 text-yellow-700">{displayGold}</div>
                  <div className="text-xs sm:text-sm text-yellow-600 font-500 mt-1 text-center">Médailles d&apos;Or</div>
                </div>
                <div className="flex flex-col items-center justify-center p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-3xl sm:text-4xl mb-1.5">🥈</div>
                  <div className="text-2xl sm:text-3xl font-700 text-slate-600">{displaySilver}</div>
                  <div className="text-xs sm:text-sm text-slate-500 font-500 mt-1 text-center">Médailles d&apos;Argent</div>
                </div>
                <div className="flex flex-col items-center justify-center p-4 sm:p-5 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-3xl sm:text-4xl mb-1.5">🥉</div>
                  <div className="text-2xl sm:text-3xl font-700 text-amber-700">{displayBronze}</div>
                  <div className="text-xs sm:text-sm text-amber-600 font-500 mt-1 text-center">Médailles de Bronze</div>
                </div>
                <div className="flex flex-col items-center justify-center p-4 sm:p-5 rounded-xl bg-primary-50 border border-primary-200">
                  <div className="text-3xl sm:text-4xl mb-1.5">🏆</div>
                  <div className="text-2xl sm:text-3xl font-700 text-primary-700">{displayTotalMedals}</div>
                  <div className="text-xs sm:text-sm text-primary-600 font-500 mt-1 text-center">Total Médailles</div>
                </div>
              </div>
            </div>

            {/* Current Rankings */}
            {leaderboardEntries.length > 0 && (
              <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-navy-100">
                  <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                    <TrendingUp className="w-4 h-4 text-primary-500" />
                    Classement Actuel par Catégorie
                  </h3>
                </div>
                {/* Mobile: cards */}
                <div className="sm:hidden divide-y divide-navy-50">
                  {leaderboardEntries.map((e) => {
                    const delta = e.rank_delta ?? 0;
                    return (
                      <div key={e.id} className="px-4 py-3.5 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center shrink-0">
                          <span className="text-lg font-800 text-primary-700">#{e.rank_position}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-600 text-navy-900 text-sm truncate">{e.category_name}</div>
                          <div className="text-xs text-navy-500 mt-0.5">{e.competition_type} · {e.season}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-700 text-navy-700">{e.total_points} pts</div>
                          <div className={`text-xs font-600 flex items-center justify-end gap-0.5 mt-0.5 ${delta > 0 ? 'text-secondary-600' : delta < 0 ? 'text-red-500' : 'text-navy-400'}`}>
                            {delta > 0 ? <TrendingUp className="w-3 h-3" /> : delta < 0 ? <TrendingDown className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                            {delta !== 0 ? Math.abs(delta) : '—'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {/* Desktop: table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                        <th className="px-6 py-3 text-center font-600">Rang</th>
                        <th className="px-4 py-3 text-left font-600">Catégorie</th>
                        <th className="px-4 py-3 text-left font-600">Type</th>
                        <th className="px-4 py-3 text-center font-600">Points</th>
                        <th className="px-4 py-3 text-center font-600">V/D</th>
                        <th className="px-4 py-3 text-center font-600">Taux</th>
                        <th className="px-4 py-3 text-center font-600">Évolution</th>
                        <th className="px-4 py-3 text-left font-600">Saison</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {leaderboardEntries.map((e) => {
                        const delta = e.rank_delta ?? 0;
                        return (
                          <tr key={e.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-6 py-3.5 text-center">
                              <span className={`text-lg font-800 ${e.rank_position === 1 ? 'text-yellow-600' : e.rank_position === 2 ? 'text-slate-500' : e.rank_position === 3 ? 'text-amber-700' : 'text-navy-700'}`}>
                                #{e.rank_position}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-500 text-navy-900">{e.category_name}</td>
                            <td className="px-4 py-3.5 text-navy-600">{e.competition_type}</td>
                            <td className="px-4 py-3.5 text-center font-700 text-primary-600">{e.total_points}</td>
                            <td className="px-4 py-3.5 text-center text-navy-600">{e.wins}V / {e.losses}D</td>
                            <td className="px-4 py-3.5 text-center">
                              <span className={`font-600 ${e.win_rate >= 60 ? 'text-secondary-600' : e.win_rate >= 40 ? 'text-amber-600' : 'text-red-500'}`}>
                                {e.win_rate?.toFixed(1)}%
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span className={`flex items-center gap-1 justify-center font-600 ${delta > 0 ? 'text-secondary-600' : delta < 0 ? 'text-red-500' : 'text-navy-400'}`}>
                                {delta > 0 ? <TrendingUp className="w-3.5 h-3.5" /> : delta < 0 ? <TrendingDown className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                                {delta !== 0 ? Math.abs(delta) : '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-navy-500">{e.season}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Performance Metrics */}
            {performanceMetrics.length > 0 && (
              <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-navy-100">
                  <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                    <Activity className="w-4 h-4 text-primary-500" />
                    Métriques de Performance
                  </h3>
                </div>
                {/* Mobile: scrollable cards */}
                <div className="sm:hidden p-4 space-y-3">
                  {performanceMetrics.slice(0, 6).map((m) => (
                    <div key={m.id} className="bg-navy-50 rounded-xl p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-600 text-navy-900">{m.period_label}</span>
                        <span className={`text-sm font-700 ${m.win_rate >= 60 ? 'text-secondary-600' : m.win_rate >= 40 ? 'text-amber-600' : 'text-red-500'}`}>
                          {m.win_rate?.toFixed(0)}% victoires
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div>
                          <div className="text-base font-700 text-secondary-600">{m.wins}</div>
                          <div className="text-[10px] text-navy-500">Victoires</div>
                        </div>
                        <div>
                          <div className="text-base font-700 text-red-500">{m.losses}</div>
                          <div className="text-[10px] text-navy-500">Défaites</div>
                        </div>
                        <div>
                          <div className="text-base font-700 text-primary-600">{m.avg_score?.toFixed(1)}</div>
                          <div className="text-[10px] text-navy-500">Moy. score</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Desktop: table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                        <th className="px-6 py-3 text-left font-600">Période</th>
                        <th className="px-4 py-3 text-center font-600">V</th>
                        <th className="px-4 py-3 text-center font-600">D</th>
                        <th className="px-4 py-3 text-center font-600">N</th>
                        <th className="px-4 py-3 text-center font-600">Matchs</th>
                        <th className="px-4 py-3 text-center font-600">Taux V.</th>
                        <th className="px-4 py-3 text-center font-600">Moy. Score</th>
                        <th className="px-4 py-3 text-center font-600">Poomsae</th>
                        <th className="px-4 py-3 text-center font-600">Présence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {performanceMetrics.map((m) => (
                        <tr key={m.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-6 py-3.5 font-500 text-navy-900">{m.period_label}</td>
                          <td className="px-4 py-3.5 text-center font-600 text-secondary-600">{m.wins}</td>
                          <td className="px-4 py-3.5 text-center font-600 text-red-500">{m.losses}</td>
                          <td className="px-4 py-3.5 text-center text-navy-500">{m.draws}</td>
                          <td className="px-4 py-3.5 text-center text-navy-600">{m.total_matches}</td>
                          <td className="px-4 py-3.5 text-center">
                            <span className={`font-600 ${m.win_rate >= 60 ? 'text-secondary-600' : m.win_rate >= 40 ? 'text-amber-600' : 'text-red-500'}`}>
                              {m.win_rate?.toFixed(1)}%
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center font-600 text-primary-600">{m.avg_score?.toFixed(2)}</td>
                          <td className="px-4 py-3.5 text-center text-navy-600">{m.poomsae_avg?.toFixed(2)}</td>
                          <td className="px-4 py-3.5 text-center">
                            <span className={`font-600 ${m.attendance_rate >= 80 ? 'text-secondary-600' : m.attendance_rate >= 60 ? 'text-amber-600' : 'text-red-500'}`}>
                              {m.attendance_rate?.toFixed(0)}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Certificats ─────────────────────────────────────────────── */}
        {!loading && activeTab === 'certificates' && (
          <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-navy-100 flex items-center justify-between">
              <h3 className="font-600 text-navy-900 flex items-center gap-2 text-sm sm:text-base">
                <Award className="w-4 h-4 text-primary-500" />
                Mes Certificats
              </h3>
              <span className="text-xs sm:text-sm text-navy-500">{certificates.length} certificat(s)</span>
            </div>
            {documentError && <p role="alert" className="px-4 py-2 text-sm text-red-600">{documentError}</p>}
            {certificates.length === 0 ? (
              <EmptyState icon={<Award className="w-10 h-10 text-navy-300" />} message="Aucun certificat disponible" />
            ) : (
              <div className="divide-y divide-navy-50">
                {certificates.map((cert) => (
                  <div key={cert.path} className="px-4 sm:px-6 py-4 flex items-center gap-3 hover:bg-navy-50/50 transition-colors">
                    <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-primary-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-500 text-navy-900 truncate text-sm">{cert.name}</div>
                      {cert.uploaded_at && (
                        <div className="text-xs text-navy-400 mt-0.5">{formatDate(cert.uploaded_at)}</div>
                      )}
                    </div>
                    <button
                      onClick={() => handleDownload(cert)}
                      disabled={downloadingId === cert.path}
                      className="flex items-center gap-1.5 px-3 py-2.5 bg-primary-50 border border-primary-200 text-primary-600 rounded-xl text-xs font-600 hover:bg-primary-100 transition-colors disabled:opacity-50 shrink-0 min-h-[44px]"
                    >
                      {downloadingId === cert.path ? (
                        <div className="w-4 h-4 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span className="hidden sm:inline">Télécharger</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Mobile Bottom Tab Bar ── */}
      <div className="fixed bottom-0 left-0 right-0 z-40 sm:hidden bg-white border-t border-navy-200 shadow-lg">
        <div className="grid grid-cols-5 divide-x divide-navy-100">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex flex-col items-center gap-1 py-3 px-1 transition-colors relative ${activeTab === tab.key ? 'text-primary-600 bg-primary-50' : 'text-navy-500 hover:text-navy-700'}`}
            >
              <div className="w-5 h-5">{tab.icon}</div>
              <span className="text-[9px] font-600 leading-tight">{tab.shortLabel}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span className="absolute top-1.5 right-1 w-4 h-4 rounded-full bg-primary-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {tab.count > 9 ? '9+' : tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
