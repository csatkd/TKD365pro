'use client';
import { getStandardFooterText } from '@/lib/footerBranding';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { Trophy, Medal, Download, TrendingUp, Minus, Search, RefreshCw, Star, Calendar, MapPin, ChevronDown, ChevronUp, FileText, CheckCircle, Clock, XCircle, ArrowUp, ArrowDown, BarChart2, Loader2,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface FinalStanding {
  competition_id: string;
  competition_name: string;
  competition_date: string;
  competition_city: string | null;
  discipline: 'Kyorugi' | 'Poomsae' | 'Cassé';
  category_name: string;
  weight_category: string | null;
  belt_grade: string | null;
  athlete_name: string;
  club_name: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  notes: string | null;
  created_at: string;
}

interface CertificateLog {
  id: string;
  competition_id: string;
  competition_name: string | null;
  athlete_name: string;
  athlete_email: string | null;
  category_name: string;
  event_type: string;
  medal: string | null;
  final_rank: number;
  email_status: 'queued' | 'sent' | 'failed' | 'skipped';
  sent_at: string | null;
  queued_at: string;
  created_at: string;
}

interface RankingHistory {
  id: string;
  competition_name: string;
  competition_date: string | null;
  category_name: string;
  discipline?: string;
  final_rank: number;
  medal: string | null;
  computed_points: number;
  cumulative_points: number;
  rank_before: number | null;
  rank_after: number | null;
  rank_delta: number;
  snapshot_at: string;
}

type TabKey = 'results' | 'certificates' | 'history';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MEDAL_CONFIG = {
  gold:   { label: 'Or',     icon: '🥇', bg: 'bg-yellow-50',  border: 'border-yellow-300', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800' },
  silver: { label: 'Argent', icon: '🥈', bg: 'bg-slate-50',   border: 'border-slate-300',  text: 'text-slate-600',  badge: 'bg-slate-100 text-slate-700' },
  bronze: { label: 'Bronze', icon: '🥉', bg: 'bg-orange-50',  border: 'border-orange-300', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-800' },
};

const DISCIPLINE_COLORS: Record<string, string> = {
  Kyorugi: 'bg-primary-50 text-primary-700 border-primary-200',
  Poomsae: 'bg-amber-50 text-amber-700 border-amber-200',
  'Cassé':   'bg-purple-50 text-purple-700 border-purple-200',
};

const STATUS_CONFIG = {
  sent:    { label: 'Envoyé',    icon: CheckCircle, color: 'text-emerald-600', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  queued:  { label: 'En attente', icon: Clock,       color: 'text-amber-600',   bg: 'bg-amber-50 text-amber-700 border-amber-200' },
  failed:  { label: 'Échoué',    icon: XCircle,     color: 'text-red-600',     bg: 'bg-red-50 text-red-700 border-red-200' },
  skipped: { label: 'Ignoré',    icon: Minus,       color: 'text-slate-500',   bg: 'bg-slate-50 text-slate-600 border-slate-200' },
};

function RankBadge({ rank }: { rank: number }) {
  const colors =
    rank === 1 ? 'bg-yellow-100 text-yellow-800 border-yellow-300' :
    rank === 2 ? 'bg-slate-100 text-slate-700 border-slate-300' :
    rank === 3 ? 'bg-orange-100 text-orange-800 border-orange-300': 'bg-navy-50 text-navy-700 border-navy-200';
  return (
    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full border font-bold text-sm ${colors}`}>
      {rank}
    </span>
  );
}

function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-1 text-slate-400 text-xs"><Minus className="w-3 h-3" />—</span>;
  if (delta > 0)  return <span className="flex items-center gap-1 text-emerald-600 text-xs font-semibold"><ArrowUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-1 text-red-500 text-xs font-semibold"><ArrowDown className="w-3 h-3" />{delta}</span>;
}

function generateCertificateHTML(cert: CertificateLog): string {
  const medal = cert.medal ? MEDAL_CONFIG[cert.medal as keyof typeof MEDAL_CONFIG] : null;
  const rankSuffix = cert.final_rank === 1 ? 'er' : 'ème';
  const dateStr = cert.sent_at
    ? new Date(cert.sent_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : new Date(cert.queued_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8"/>
<title>Certificat — ${cert.athlete_name}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700&display=swap');
  body { margin:0; padding:0; background:#f8f7f4; font-family:'DM Sans',sans-serif; }
  .page { width:794px; min-height:560px; margin:40px auto; background:#fff; border-radius:12px; overflow:hidden; box-shadow:0 4px 32px rgba(0,0,0,.12); }
  .header { background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 60%,#1e3a5f 100%); padding:36px 48px 28px; text-align:center; }
  .header h1 { color:#fff; font-size:22px; font-weight:700; margin:0 0 4px; letter-spacing:.04em; text-transform:uppercase; }
  .header p { color:rgba(255,255,255,.75); font-size:13px; margin:0; }
  .body { padding:40px 56px; text-align:center; }
  .label { font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:.08em; margin-bottom:6px; }
  .name { font-size:32px; font-weight:700; color:#1e3a5f; margin:0 0 24px; }
  .medal-row { display:flex; align-items:center; justify-content:center; gap:16px; margin:24px 0; }
  .medal-icon { font-size:56px; line-height:1; }
  .rank-box { background:#f0f4f8; border-radius:10px; padding:14px 28px; }
  .rank-num { font-size:36px; font-weight:700; color:#1e3a5f; line-height:1; }
  .rank-label { font-size:12px; color:#6b7280; margin-top:2px; }
  .details { display:flex; justify-content:center; gap:32px; margin:24px 0; flex-wrap:wrap; }
  .detail-item { text-align:center; }
  .detail-val { font-size:15px; font-weight:600; color:#374151; }
  .detail-key { font-size:11px; color:#9ca3af; text-transform:uppercase; letter-spacing:.06em; margin-top:2px; }
   .footer { border-top:1px solid #e5e7eb; padding:20px 48px; display:grid; grid-template-columns:1fr auto 1fr; align-items:center; }
   .footer-left { font-size:11px; color:#9ca3af; }
   .footer-brand { grid-column:2; grid-row:1; text-align:center; font-size:11px; color:#64748b; font-weight:700; white-space:nowrap; }
   .seal { grid-column:3; justify-self:end; width:52px; height:52px; border-radius:50%; background:linear-gradient(135deg,#1e3a5f,#2d5a8e); display:flex; align-items:center; justify-content:center; color:#fff; font-size:20px; }
</style>
</head>
<body>
<div class="page">
  <div class="header">
    <h1>🥋 Fédération Ivoirienne de Taekwondo</h1>
    <p>Certificat Officiel de Résultat de Compétition</p>
  </div>
  <div class="body">
    <div class="label">Décerné à</div>
    <div class="name">${cert.athlete_name}</div>
    <div class="medal-row">
      ${medal ? `<div class="medal-icon">${medal.icon}</div>` : ''}
      <div class="rank-box">
        <div class="rank-num">${cert.final_rank}${rankSuffix}</div>
        <div class="rank-label">Classement</div>
      </div>
    </div>
    <div class="details">
      <div class="detail-item"><div class="detail-val">${cert.competition_name || 'Compétition'}</div><div class="detail-key">Compétition</div></div>
      <div class="detail-item"><div class="detail-val">${cert.category_name}</div><div class="detail-key">Catégorie</div></div>
    <div class="detail-item"><div class="detail-val">${cert.event_type === 'Cassé' ? 'Casse' : cert.event_type}</div><div class="detail-key">Discipline</div></div>
      ${cert.athlete_email ? `<div class="detail-item"><div class="detail-val">${cert.athlete_email}</div><div class="detail-key">Athlète</div></div>` : ''}
    </div>
  </div>
  <div class="footer">
    <div class="footer-left">Émis le ${dateStr}</div>
    <div class="footer-brand">${getStandardFooterText()}</div>
    <div class="seal">🏅</div>
  </div>
</div>
</body>
</html>`;
}

function downloadCertificate(cert: CertificateLog) {
  const html = generateCertificateHTML(cert);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `certificat_${cert.athlete_name.replace(/\s+/g, '_')}_${cert.category_name.replace(/\s+/g, '_')}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteCompetitionResultsPage() {
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('results');
  const [standings, setStandings] = useState<FinalStanding[]>([]);
  const [certificates, setCertificates] = useState<CertificateLog[]>([]);
  const [rankingHistory, setRankingHistory] = useState<RankingHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [expandedCompetitions, setExpandedCompetitions] = useState<Set<string>>(new Set());

  const athleteName = profile?.fullName ?? '';

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    if (!athleteName && !profile?.id) return;
    setLoading(true);
    const supabase = createClient();
    try {
      // ── 1. Fetch official standings (view: kyorugi + poomsae + casse final results) ──
      // Primary: match by athlete_name (view doesn't expose athlete_id)
      let standingsQuery = supabase
        .from('official_final_standings')
        .select('*')
        .order('competition_date', { ascending: false });

      if (athleteName) {
        standingsQuery = standingsQuery.ilike('athlete_name', `%${athleteName}%`);
      }

      // ── 2. Fetch certificates ──
      let certsQuery = supabase
        .from('competition_certificate_delivery_log')
        .select('*')
        .order('created_at', { ascending: false });

      if (athleteName) {
        certsQuery = certsQuery.ilike('athlete_name', `%${athleteName}%`);
      }

      // ── 3. Fetch ranking history ──
      // Try by athlete_id first (more reliable), fallback to athlete_name
      let historyQuery = supabase
        .from('federation_ranking_points_history')
        .select('*')
        .order('snapshot_at', { ascending: false })
        .limit(50);

      if (profile?.id) {
        historyQuery = historyQuery.eq('athlete_id', profile.id);
      } else if (athleteName) {
        historyQuery = historyQuery.ilike('athlete_name', `%${athleteName}%`);
      }

      const [standingsRes, certsRes, historyRes] = await Promise.all([
        standingsQuery,
        certsQuery,
        historyQuery,
      ]);

      if (standingsRes.error) throw standingsRes.error;
      if (certsRes.error) throw certsRes.error;
      if (historyRes.error) throw historyRes.error;

      let standingsData = (standingsRes.data as FinalStanding[]) ?? [];

      // ── Fallback: if official_final_standings is empty, try competition_final_results ──
      if (standingsData.length === 0 && (profile?.id || athleteName)) {
        let fallbackQuery = supabase
          .from('competition_final_results')
          .select(`
            id,
            competition_id,
            category_name,
            event_type,
            athlete_name,
            athlete_club,
            final_rank,
            medal,
            total_score,
            notes,
            created_at,
            competitions!inner(name, date_start, city)`)
          .order('created_at', { ascending: false });

        if (profile?.id) {
          fallbackQuery = fallbackQuery.eq('athlete_id', profile.id);
        } else if (athleteName) {
          fallbackQuery = fallbackQuery.ilike('athlete_name', `%${athleteName}%`);
        }

        const { data: fallbackData } = await fallbackQuery;

        if (fallbackData && fallbackData.length > 0) {
          // Map competition_final_results to FinalStanding shape
          standingsData = fallbackData.map((r: any) => ({
            competition_id: r.competition_id,
            competition_name: r.competitions?.name ?? 'Compétition',
            competition_date: r.competitions?.date_start ?? r.created_at,
            competition_city: r.competitions?.city ?? null,
            discipline: (r.event_type as 'Kyorugi' | 'Poomsae' | 'Cassé') ?? 'Kyorugi',
            category_name: r.category_name,
            weight_category: null,
            belt_grade: null,
            athlete_name: r.athlete_name,
            club_name: r.athlete_club ?? null,
            final_rank: r.final_rank,
            medal: r.medal ?? null,
            total_score: r.total_score ?? null,
            ranking_points_awarded: 0,
            notes: r.notes ?? null,
            created_at: r.created_at,
          }));
        }
      }

      const standingsCompetitionIds = [...new Set(standingsData.map((standing) => standing.competition_id))];
      if (standingsCompetitionIds.length > 0) {
        const { data: workflowStates, error: workflowError } = await supabase
          .from('competition_workflow_states')
          .select('competition_id, phase')
          .in('competition_id', standingsCompetitionIds);
        if (workflowError) throw workflowError;
        const publishedCompetitionIds = new Set(
          (workflowStates ?? [])
            .filter((state: { competition_id: string; phase: string }) => state.phase === 'published')
            .map((state: { competition_id: string; phase: string }) => state.competition_id)
        );
        standingsData = standingsData.filter((standing) => publishedCompetitionIds.has(standing.competition_id));
      }

      // ── Fallback for ranking history: try by athlete_name if athlete_id returned nothing ──
      let historyData = (historyRes.data as RankingHistory[]) ?? [];
      if (historyData.length === 0 && athleteName && profile?.id) {
        const { data: historyByName } = await supabase
          .from('federation_ranking_points_history')
          .select('*')
          .ilike('athlete_name', `%${athleteName}%`)
          .order('snapshot_at', { ascending: false })
          .limit(50);
        historyData = (historyByName as RankingHistory[]) ?? [];
      }

      setStandings(standingsData);
      setCertificates((certsRes.data as CertificateLog[]) ?? []);
      setRankingHistory(historyData);
    } catch (err: any) {
      addToast('Erreur lors du chargement des données.', 'error');
    } finally {
      setLoading(false);
    }
  }, [athleteName, profile?.id]);

  // ─── Realtime subscription for live results updates ─────────────────────────
  useEffect(() => {
    if (!isAuthorized) return;
    const supabase = createClient();

    // Subscribe to federation_ranking_points_history changes for this athlete
    const rankingChannel = supabase
      .channel('athlete-results-ranking')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'federation_ranking_points_history',
      }, () => {
        // Refresh data when new ranking points are added
        fetchData();
      })
      .subscribe();

    // Subscribe to competition_certificate_delivery_log changes
    const certChannel = supabase
      .channel('athlete-results-certs')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competition_certificate_delivery_log',
      }, () => {
        fetchData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(rankingChannel);
      supabase.removeChannel(certChannel);
    };
  }, [isAuthorized, fetchData]);

  useEffect(() => {
    if (isAuthorized && (athleteName || profile?.id)) fetchData();
  }, [isAuthorized, athleteName, profile?.id, fetchData]);

  // ─── Derived Data ───────────────────────────────────────────────────────────

  const filteredStandings = standings.filter((s) => {
    const matchesSearch =
      !searchQuery ||
      s.competition_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.category_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDiscipline = disciplineFilter === 'all' || s.discipline === disciplineFilter;
    return matchesSearch && matchesDiscipline;
  });

  // Group by competition
  const groupedByCompetition = filteredStandings.reduce<Record<string, { meta: FinalStanding; results: FinalStanding[] }>>((acc, s) => {
    if (!acc[s.competition_id]) {
      acc[s.competition_id] = { meta: s, results: [] };
    }
    acc[s.competition_id].results.push(s);
    return acc;
  }, {});

  const totalMedals = standings.filter((s) => s.medal).length;
  const goldCount = standings.filter((s) => s.medal === 'gold').length;
  const totalPoints = rankingHistory.reduce((sum, h) => {
    const latest = rankingHistory.find((r) => r.category_name === h.category_name);
    return latest ? latest.cumulative_points : sum;
  }, 0);
  const bestRank = rankingHistory.length > 0
    ? Math.min(...rankingHistory.filter((h) => h.rank_after !== null).map((h) => h.rank_after!))
    : null;

  const toggleCompetition = (id: string) => {
    setExpandedCompetitions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    );
  }
  if (!isAuthorized) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'results',      label: 'Résultats par Catégorie', icon: <Trophy size={15} /> },
    { key: 'certificates', label: 'Certificats Officiels',   icon: <FileText size={15} /> },
    { key: 'history',      label: 'Historique Classement',   icon: <TrendingUp size={15} /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-6xl mx-auto px-4 py-8">

        {/* ── Page Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-navy-900">Mes Résultats de Compétition</h1>
              <p className="text-sm text-slate-500">Classements, certificats et historique personnel</p>
            </div>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Compétitions', value: Object.keys(groupedByCompetition).length || standings.reduce((s, r) => { s.add(r.competition_id); return s; }, new Set()).size, icon: <Calendar className="w-5 h-5 text-primary-600" />, bg: 'bg-primary-50' },
            { label: 'Médailles', value: totalMedals, icon: <Medal className="w-5 h-5 text-amber-600" />, bg: 'bg-amber-50' },
            { label: 'Médailles d\'Or', value: goldCount, icon: <Star className="w-5 h-5 text-yellow-600" />, bg: 'bg-yellow-50' },
            { label: 'Certificats', value: certificates.filter((c) => c.email_status === 'sent').length, icon: <FileText className="w-5 h-5 text-emerald-600" />, bg: 'bg-emerald-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center flex-shrink-0`}>
                {kpi.icon}
              </div>
              <div>
                <div className="text-2xl font-bold text-navy-900">{kpi.value}</div>
                <div className="text-xs text-slate-500">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex border-b border-slate-200 overflow-x-auto">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  activeTab === tab.key
                    ? 'border-b-2 border-primary-600 text-primary-700 bg-primary-50/40' :'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
            <div className="ml-auto flex items-center pr-4">
              <button
                onClick={fetchData}
                className="p-2 text-slate-400 hover:text-primary-600 transition-colors"
                title="Actualiser"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* ── Tab: Results ── */}
          {activeTab === 'results' && (
            <div className="p-6">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3 mb-6">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une compétition ou catégorie…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select
                  value={disciplineFilter}
                  onChange={(e) => setDisciplineFilter(e.target.value)}
                  className="px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="all">Toutes disciplines</option>
                  <option value="Kyorugi">Kyorugi</option>
                  <option value="Poomsae">Poomsae</option>
                  <option value="Cassé">Casse</option>
                </select>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
                </div>
              ) : Object.keys(groupedByCompetition).length === 0 ? (
                <div className="text-center py-16">
                  <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">Aucun résultat trouvé</p>
                  <p className="text-slate-400 text-sm mt-1">Vos résultats de compétition apparaîtront ici après publication.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {Object.entries(groupedByCompetition).map(([compId, group]) => {
                    const { meta, results } = group;
                    const isExpanded = expandedCompetitions.has(compId);
                    const compMedals = results.filter((r) => r.medal);
                    return (
                      <div key={compId} className="border border-slate-200 rounded-xl overflow-hidden">
                        {/* Competition header */}
                        <button
                          onClick={() => toggleCompetition(compId)}
                          className="w-full flex items-center justify-between px-5 py-4 bg-slate-50 hover:bg-slate-100 transition-colors text-left"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-primary-100 flex items-center justify-center">
                              <Trophy className="w-4 h-4 text-primary-600" />
                            </div>
                            <div>
                              <div className="font-semibold text-navy-900 text-sm">{meta.competition_name}</div>
                              <div className="flex items-center gap-3 mt-0.5">
                                <span className="flex items-center gap-1 text-xs text-slate-500">
                                  <Calendar className="w-3 h-3" />
                                  {new Date(meta.competition_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                                </span>
                                {meta.competition_city && (
                                  <span className="flex items-center gap-1 text-xs text-slate-500">
                                    <MapPin className="w-3 h-3" />
                                    {meta.competition_city}
                                  </span>
                                )}
                                <span className="text-xs text-slate-400">{results.length} catégorie{results.length > 1 ? 's' : ''}</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {compMedals.map((r, i) => (
                              <span key={i} className="text-lg">{MEDAL_CONFIG[r.medal as keyof typeof MEDAL_CONFIG]?.icon}</span>
                            ))}
                            {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                          </div>
                        </button>

                        {/* Category results */}
                        {isExpanded && (
                          <div className="divide-y divide-slate-100">
                            {results.map((r, idx) => {
                              const medal = r.medal ? MEDAL_CONFIG[r.medal] : null;
                              return (
                                <div key={idx} className={`flex items-center gap-4 px-5 py-3.5 ${medal ? medal.bg : 'bg-white'}`}>
                                  <RankBadge rank={r.final_rank} />
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-medium text-sm text-navy-900">{r.category_name}</span>
                                      <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${DISCIPLINE_COLORS[r.discipline] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                                        {r.discipline === 'Cassé' ? 'Casse' : r.discipline}
                                      </span>
                                      {r.belt_grade && (
                                        <span className="text-xs text-slate-500">Ceinture: {r.belt_grade}</span>
                                      )}
                                      {r.weight_category && (
                                        <span className="text-xs text-slate-500">{r.weight_category}</span>
                                      )}
                                    </div>
                                    {r.club_name && (
                                      <div className="text-xs text-slate-400 mt-0.5">{r.club_name}</div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-3 flex-shrink-0">
                                    {r.total_score !== null && (
                                      <div className="text-right">
                                        <div className="text-sm font-semibold text-navy-900">{r.total_score}</div>
                                        <div className="text-xs text-slate-400">pts score</div>
                                      </div>
                                    )}
                                    {r.ranking_points_awarded > 0 && (
                                      <div className="text-right">
                                        <div className="text-sm font-semibold text-primary-700">+{r.ranking_points_awarded}</div>
                                        <div className="text-xs text-slate-400">pts ranking</div>
                                      </div>
                                    )}
                                    {medal && (
                                      <span className={`text-xs px-2.5 py-1 rounded-full border font-semibold ${medal.badge}`}>
                                        {medal.icon} {medal.label}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Certificates ── */}
          {activeTab === 'certificates' && (
            <div className="p-6">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
                </div>
              ) : certificates.length === 0 ? (
                <div className="text-center py-16">
                  <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">Aucun certificat disponible</p>
                  <p className="text-slate-400 text-sm mt-1">Les certificats sont générés automatiquement à la publication des résultats.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {certificates.map((cert) => {
                    const status = STATUS_CONFIG[cert.email_status];
                    const StatusIcon = status.icon;
                    const medal = cert.medal ? MEDAL_CONFIG[cert.medal as keyof typeof MEDAL_CONFIG] : null;
                    return (
                      <div key={cert.id} className="flex items-center gap-4 p-4 border border-slate-200 rounded-xl bg-white hover:border-primary-200 transition-colors">
                        <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                          <FileText className="w-5 h-5 text-primary-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm text-navy-900 truncate">
                              {cert.competition_name || 'Compétition'}
                            </span>
                            <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${DISCIPLINE_COLORS[cert.event_type] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                              {cert.event_type === 'Cassé' ? 'Casse' : cert.event_type}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 mt-1 flex-wrap">
                            <span className="text-xs text-slate-500">{cert.category_name}</span>
                            <span className="text-xs text-slate-400">
                              Rang {cert.final_rank}{cert.final_rank === 1 ? 'er' : 'ème'}
                            </span>
                            {medal && <span className="text-sm">{medal.icon}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <span className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border font-medium ${status.bg}`}>
                            <StatusIcon className="w-3 h-3" />
                            {status.label}
                          </span>
                          {cert.email_status === 'sent' && (
                            <button
                              onClick={() => {
                                downloadCertificate(cert);
                                addToast('Certificat téléchargé avec succès.', 'success');
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white text-xs font-medium rounded-lg hover:bg-primary-700 transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Télécharger
                            </button>
                          )}
                          {(cert.email_status === 'queued' || cert.email_status === 'failed') && (
                            <button
                              onClick={() => {
                                downloadCertificate(cert);
                                addToast('Certificat téléchargé (aperçu local).', 'info');
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-600 text-xs font-medium rounded-lg hover:bg-slate-200 transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Aperçu
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Ranking History ── */}
          {activeTab === 'history' && (
            <div className="p-6">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
                </div>
              ) : rankingHistory.length === 0 ? (
                <div className="text-center py-16">
                  <BarChart2 className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">Aucun historique de classement</p>
                  <p className="text-slate-400 text-sm mt-1">Votre progression de classement sera visible ici après vos premières compétitions.</p>
                </div>
              ) : (
                <>
                  {/* Summary stats */}
                  {rankingHistory.length > 0 && (
                    <div className="grid grid-cols-3 gap-4 mb-6">
                      <div className="bg-primary-50 rounded-xl p-4 text-center">
                        <div className="text-2xl font-bold text-primary-700">
                          {rankingHistory[0]?.cumulative_points ?? 0}
                        </div>
                        <div className="text-xs text-primary-600 mt-1">Points cumulés</div>
                      </div>
                      <div className="bg-amber-50 rounded-xl p-4 text-center">
                        <div className="text-2xl font-bold text-amber-700">
                          {rankingHistory[0]?.rank_after ?? '—'}
                        </div>
                        <div className="text-xs text-amber-600 mt-1">Classement actuel</div>
                      </div>
                      <div className="bg-emerald-50 rounded-xl p-4 text-center">
                        <div className="text-2xl font-bold text-emerald-700">
                          {rankingHistory.filter((h) => h.rank_delta > 0).length}
                        </div>
                        <div className="text-xs text-emerald-600 mt-1">Progressions</div>
                      </div>
                    </div>
                  )}

                  {/* History table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200">
                          <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</th>
                          <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                          <th className="text-center py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
                          <th className="text-center py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Médaille</th>
                          <th className="text-right py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Points</th>
                          <th className="text-right py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Cumul</th>
                          <th className="text-center py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Évolution</th>
                          <th className="text-right py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rankingHistory.map((h) => {
                          const medal = h.medal ? MEDAL_CONFIG[h.medal as keyof typeof MEDAL_CONFIG] : null;
                          return (
                            <tr key={h.id} className="hover:bg-slate-50 transition-colors">
                              <td className="py-3 px-3">
                                <div className="font-medium text-navy-900 text-sm">{h.competition_name}</div>
                                {h.competition_date && (
                                  <div className="text-xs text-slate-400">
                                    {new Date(h.competition_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 text-slate-600 text-sm">{h.category_name}</td>
                              <td className="py-3 px-3 text-center">
                                <RankBadge rank={h.final_rank} />
                              </td>
                              <td className="py-3 px-3 text-center text-lg">
                                {medal ? medal.icon : <span className="text-slate-300 text-sm">—</span>}
                              </td>
                              <td className="py-3 px-3 text-right font-semibold text-primary-700">+{h.computed_points}</td>
                              <td className="py-3 px-3 text-right font-bold text-navy-900">{h.cumulative_points}</td>
                              <td className="py-3 px-3">
                                <div className="flex flex-col items-center gap-0.5">
                                  <RankDelta delta={h.rank_delta} />
                                  {h.rank_before !== null && h.rank_after !== null && (
                                    <span className="text-xs text-slate-400">{h.rank_before} → {h.rank_after}</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right text-xs text-slate-400">
                                {new Date(h.snapshot_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
