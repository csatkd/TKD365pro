'use client';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { Trophy, Calendar, Medal, Star, Clock, MapPin, CheckCircle2, AlertCircle, XCircle, RefreshCw, User, Hash, Award, Loader2, Target, TrendingUp, ChevronRight, Swords, Layers, BarChart2, Flag, AlertTriangle, Info, ArrowUp, ArrowDown, Minus,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string | null;
  club: string | null;
  belt: string | null;
  gender: string | null;
  ligue: string | null;
}

interface RegisteredCompetition {
  id: string;
  competition_id: string;
  discipline: string;
  weight_category: string | null;
  age_category: string | null;
  belt_grade: string | null;
  registration_status: 'pending' | 'approved' | 'rejected' | 'waitlisted';
  payment_status: 'en_attente' | 'payé' | 'exonéré';
  created_at: string;
  competitions?: {
    name: string;
    date_start: string | null;
    date_end: string | null;
    location: string | null;
    city: string | null;
    status: string | null;
    registration_deadline: string | null;
  } | null;
}

interface CompetitionResult {
  id: string;
  competition_id: string | null;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  created_at?: string;
  competitions?: { name: string; date_start: string | null } | null;
}

interface RankingEntry {
  id: string;
  athlete_id: string;
  discipline: string;
  category: string | null;
  rank_position: number;
  total_points: number;
  season: string | null;
  trend: 'up' | 'down' | 'stable' | null;
  previous_rank: number | null;
}

interface DeadlineItem {
  id: string;
  competition_name: string;
  deadline_type: 'registration' | 'submission' | 'payment' | 'document';
  deadline_date: string;
  status: 'upcoming' | 'urgent' | 'overdue';
  discipline: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return d;
  }
}

function daysUntil(d: string): number {
  const now = new Date();
  const target = new Date(d);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

const DISCIPLINE_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  kyorugi:  { label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50 border-red-200',    icon: <Swords size={13} /> },
  poomsae:  { label: 'Poomsae',  color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200', icon: <Layers size={13} /> },
  casse:    { label: 'Casse',    color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200', icon: <Target size={13} /> },
  default:  { label: 'Général',  color: 'text-navy-600',   bg: 'bg-navy-50 border-navy-200',   icon: <Trophy size={13} /> },
};

function getDisciplineConfig(discipline: string) {
  const key = discipline?.toLowerCase();
  return DISCIPLINE_CONFIG[key] ?? DISCIPLINE_CONFIG.default;
}

const REG_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  pending:    { label: 'En attente',       color: 'text-amber-700 bg-amber-50 border-amber-200',   icon: <Clock size={11} /> },
  approved:   { label: 'Approuvée',        color: 'text-green-700 bg-green-50 border-green-200',   icon: <CheckCircle2 size={11} /> },
  rejected:   { label: 'Rejetée',          color: 'text-red-700 bg-red-50 border-red-200',         icon: <XCircle size={11} /> },
  waitlisted: { label: "Liste d'attente",  color: 'text-blue-700 bg-blue-50 border-blue-200',      icon: <Info size={11} /> },
};

const MEDAL_CONFIG: Record<string, { label: string; color: string; bg: string; emoji: string }> = {
  gold:   { label: 'Or',     color: 'text-amber-600',  bg: 'bg-amber-50 border-amber-200',   emoji: '🥇' },
  silver: { label: 'Argent', color: 'text-slate-500',  bg: 'bg-slate-50 border-slate-200',   emoji: '🥈' },
  bronze: { label: 'Bronze', color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200', emoji: '🥉' },
};

function StatusBadge({ config }: { config: { label: string; color: string; icon?: React.ReactNode } }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${config.color}`}>
      {config.icon}
      {config.label}
    </span>
  );
}

function EmptyState({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
      <div className="w-14 h-14 rounded-2xl bg-navy-50 border border-navy-100 flex items-center justify-center text-navy-300">
        {icon}
      </div>
      <div>
        <p className="font-semibold text-navy-700 text-sm">{title}</p>
        <p className="text-xs text-navy-400 mt-0.5">{desc}</p>
      </div>
    </div>
  );
}

type TabKey = 'competitions' | 'deadlines' | 'results' | 'rankings';

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteCentralHubPage() {
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'federation', 'ligue']);
  const { profile } = useAuth();
  const supabase = createClient();

  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [registrations, setRegistrations] = useState<RegisteredCompetition[]>([]);
  const [results, setResults] = useState<CompetitionResult[]>([]);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);
  const [deadlines, setDeadlines] = useState<DeadlineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('competitions');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Resolve athlete profile
      let athleteData: AthleteProfile | null = null;
      if (profile?.tkdCode) {
        const { data } = await supabase
          .from('athletes')
          .select('id,name,license_no,club,belt,gender,ligue')
          .eq('license_no', profile.tkdCode)
          .maybeSingle();
        if (data) athleteData = data as AthleteProfile;
      }
      if (!athleteData && profile?.fullName) {
        const { data } = await supabase
          .from('athletes')
          .select('id,name,license_no,club,belt,gender,ligue')
          .ilike('name', `%${profile.fullName}%`)
          .limit(1)
          .maybeSingle();
        if (data) athleteData = data as AthleteProfile;
      }
      setAthlete(athleteData);

      if (!athleteData) {
        setLoading(false);
        return;
      }

      // Fetch Kyorugi registrations
      const { data: kyorugiRegs } = await supabase
        .from('kyorugi_registrations')
        .select('id,competition_id,athlete_name,athlete_license,weight_category,age_category,belt_grade,registration_status,payment_status,created_at,competitions(name,date_start,date_end,location,city,status,registration_deadline)')
        .eq('athlete_id', athleteData.id)
        .order('created_at', { ascending: false });

      const kyorugiMapped: RegisteredCompetition[] = ((kyorugiRegs ?? []) as any[]).map((r) => ({
        ...r,
        discipline: 'kyorugi',
      }));

      // Fetch Poomsae registrations
      const { data: poomsaeRegs } = await supabase
        .from('poomsae_registrations')
        .select('id,competition_id,athlete_name,athlete_license,age_category,belt_grade,registration_status,payment_status,created_at,competitions(name,date_start,date_end,location,city,status,registration_deadline)')
        .eq('athlete_license', athleteData.license_no ?? '')
        .order('created_at', { ascending: false });

      const poomsaeMapped: RegisteredCompetition[] = ((poomsaeRegs ?? []) as any[]).map((r) => ({
        ...r,
        discipline: 'poomsae',
      }));

      // Fetch Casse registrations
      const { data: casseRegs } = await supabase
        .from('casse_registrations')
        .select('id,competition_id,athlete_name,athlete_license,weight_category,age_category,belt_grade,registration_status,payment_status,created_at,competitions(name,date_start,date_end,location,city,status,registration_deadline)')
        .eq('athlete_license', athleteData.license_no ?? '')
        .order('created_at', { ascending: false });

      const casseMapped: RegisteredCompetition[] = ((casseRegs ?? []) as any[]).map((r) => ({
        ...r,
        discipline: 'casse',
      }));

      const allRegs = [...kyorugiMapped, ...poomsaeMapped, ...casseMapped].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      setRegistrations(allRegs);

      // Build deadlines from registrations
      const now = new Date();
      const deadlineItems: DeadlineItem[] = [];
      allRegs.forEach((reg) => {
        const comp = reg.competitions;
        if (comp?.registration_deadline) {
          const days = daysUntil(comp.registration_deadline);
          const status: DeadlineItem['status'] = days < 0 ? 'overdue' : days <= 3 ? 'urgent' : 'upcoming';
          deadlineItems.push({
            id: `reg-${reg.id}`,
            competition_name: comp.name ?? 'Compétition',
            deadline_type: 'registration',
            deadline_date: comp.registration_deadline,
            status,
            discipline: reg.discipline,
          });
        }
        if (reg.payment_status === 'en_attente' && comp?.date_start) {
          const days = daysUntil(comp.date_start);
          const status: DeadlineItem['status'] = days < 0 ? 'overdue' : days <= 7 ? 'urgent' : 'upcoming';
          deadlineItems.push({
            id: `pay-${reg.id}`,
            competition_name: comp.name ?? 'Compétition',
            deadline_type: 'payment',
            deadline_date: comp.date_start,
            status,
            discipline: reg.discipline,
          });
        }
      });
      deadlineItems.sort((a, b) => new Date(a.deadline_date).getTime() - new Date(b.deadline_date).getTime());
      setDeadlines(deadlineItems);

      // Fetch competition final results
      const { data: resultsData } = await supabase
        .from('competition_final_results')
        .select('id,competition_id,category_name,event_type,athlete_name,athlete_club,final_rank,medal,total_score,ranking_points_awarded,created_at,competitions(name,date_start)')
        .eq('athlete_id', athleteData.id)
        .order('created_at', { ascending: false });
      setResults((resultsData as unknown as CompetitionResult[]) ?? []);

      // Fetch federal rankings
      const { data: rankingsData } = await supabase
        .from('historical_leaderboard')
        .select('id,athlete_id,discipline:competition_type,category:category_name,rank_position,total_points,season,previous_rank,rank_delta')
        .eq('athlete_id', athleteData.id)
        .order('total_points', { ascending: false });
      // rank_delta > 0 means the athlete climbed in the ranking
      setRankings(((rankingsData ?? []) as (Omit<RankingEntry, 'trend'> & { rank_delta: number | null })[]).map(({ rank_delta, ...r }) => ({
        ...r,
        trend: rank_delta == null || rank_delta === 0 ? 'stable' : rank_delta > 0 ? 'up' : 'down',
      })));
    } catch (err: any) {
      setError(err?.message ?? 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!guardLoading && isAuthorized) {
      fetchData();
    }
  }, [guardLoading, isAuthorized, fetchData]);

  if (guardLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-navy-400">
            <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
            <span className="text-sm font-medium">Chargement de votre espace centralisé…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ── KPIs ──
  const totalRegs = registrations.length;
  const approvedRegs = registrations.filter((r) => r.registration_status === 'approved').length;
  const urgentDeadlines = deadlines.filter((d) => d.status === 'urgent' || d.status === 'overdue').length;
  const totalMedals = results.filter((r) => r.medal).length;
  const totalPoints = rankings.reduce((s, r) => s + (r.total_points ?? 0), 0);
  const bestRank = rankings.length > 0 ? Math.min(...rankings.map((r) => r.rank_position)) : null;

  const disciplines = ['all', ...Array.from(new Set(registrations.map((r) => r.discipline)))];

  const filteredRegs = disciplineFilter === 'all'
    ? registrations
    : registrations.filter((r) => r.discipline === disciplineFilter);

  const tabs: { key: TabKey; label: string; icon: React.ReactNode; count?: number; alert?: boolean }[] = [
    { key: 'competitions', label: 'Compétitions',  icon: <Trophy size={14} />,    count: totalRegs },
    { key: 'deadlines',    label: 'Délais',         icon: <Clock size={14} />,     count: deadlines.length, alert: urgentDeadlines > 0 },
    { key: 'results',      label: 'Résultats',      icon: <Award size={14} />,     count: results.length },
    { key: 'rankings',     label: 'Classements',    icon: <BarChart2 size={14} />, count: rankings.length },
  ];

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <div className="flex-1 max-w-5xl mx-auto w-full px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Flag className="w-6 h-6 text-primary-600" />
              Mon Espace Athlète — Vue Centralisée
            </h1>
            {athlete ? (
              <p className="text-sm text-navy-500 mt-1 flex items-center gap-2 flex-wrap">
                <User size={13} />
                <span className="font-semibold text-navy-700">{athlete.name}</span>
                {athlete.license_no && <span className="text-navy-400">· Licence {athlete.license_no}</span>}
                {athlete.club && <span className="text-navy-400">· {athlete.club}</span>}
                {athlete.belt && <span className="text-navy-400">· {athlete.belt}</span>}
              </p>
            ) : (
              <p className="text-sm text-amber-600 mt-1 flex items-center gap-1.5">
                <AlertCircle size={13} />
                Profil athlète non trouvé — données limitées
              </p>
            )}
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-navy-600 bg-white border border-navy-200 hover:bg-navy-50 transition-colors"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            <AlertCircle size={15} />
            {error}
          </div>
        )}

        {/* ── KPI Bento Grid ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-primary-100 bg-primary-50 p-4 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-primary-600">Compétitions inscrites</span>
              <Trophy size={17} className="text-primary-500" />
            </div>
            <span className="text-3xl font-bold text-navy-900">{totalRegs}</span>
            <span className="text-xs text-primary-600">{approvedRegs} approuvée{approvedRegs !== 1 ? 's' : ''}</span>
          </div>

          <div className={`rounded-2xl border p-4 flex flex-col gap-1.5 ${urgentDeadlines > 0 ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-100'}`}>
            <div className="flex items-center justify-between">
              <span className={`text-xs font-medium ${urgentDeadlines > 0 ? 'text-red-600' : 'text-amber-600'}`}>Délais urgents</span>
              <Clock size={17} className={urgentDeadlines > 0 ? 'text-red-500' : 'text-amber-500'} />
            </div>
            <span className="text-3xl font-bold text-navy-900">{urgentDeadlines}</span>
            <span className={`text-xs ${urgentDeadlines > 0 ? 'text-red-600' : 'text-amber-600'}`}>{deadlines.length} délai{deadlines.length !== 1 ? 's' : ''} total</span>
          </div>

          <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-amber-700">Médailles remportées</span>
              <Medal size={17} className="text-amber-500" />
            </div>
            <span className="text-3xl font-bold text-navy-900">{totalMedals}</span>
            <span className="text-xs text-amber-600">{results.length} résultat{results.length !== 1 ? 's' : ''} enregistré{results.length !== 1 ? 's' : ''}</span>
          </div>

          <div className="rounded-2xl border border-violet-100 bg-violet-50 p-4 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-violet-700">Meilleur classement</span>
              <Star size={17} className="text-violet-500" />
            </div>
            <span className="text-3xl font-bold text-navy-900">{bestRank !== null ? `#${bestRank}` : '—'}</span>
            <span className="text-xs text-violet-600">{totalPoints.toLocaleString('fr-FR')} pts fédéraux</span>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`relative flex items-center gap-2 px-5 py-3.5 text-sm font-semibold whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-600 text-primary-700 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.count !== undefined && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'}`}>
                    {tab.count}
                  </span>
                )}
                {tab.alert && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500" />
                )}
              </button>
            ))}
          </div>

          <div className="p-5">

            {/* ── COMPETITIONS TAB ── */}
            {activeTab === 'competitions' && (
              <div className="space-y-4">
                {/* Discipline filter */}
                {disciplines.length > 2 && (
                  <div className="flex gap-2 flex-wrap">
                    {disciplines.map((d) => {
                      const cfg = d === 'all' ? null : getDisciplineConfig(d);
                      return (
                        <button
                          key={d}
                          onClick={() => setDisciplineFilter(d)}
                          className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                            disciplineFilter === d
                              ? 'bg-primary-600 text-white border-primary-600' :'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'
                          }`}
                        >
                          {cfg?.icon}
                          {d === 'all' ? 'Toutes disciplines' : cfg?.label ?? d}
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredRegs.length === 0 ? (
                  <EmptyState
                    icon={<Trophy size={32} />}
                    title="Aucune inscription"
                    desc="Vous n'êtes inscrit à aucune compétition pour le moment."
                  />
                ) : (
                  <div className="space-y-3">
                    {filteredRegs.map((reg) => {
                      const comp = reg.competitions;
                      const discCfg = getDisciplineConfig(reg.discipline);
                      const regCfg = REG_STATUS_CONFIG[reg.registration_status] ?? REG_STATUS_CONFIG.pending;
                      const isUpcoming = comp?.date_start && new Date(comp.date_start) > new Date();
                      return (
                        <div key={reg.id} className="border border-navy-100 rounded-xl p-4 hover:border-navy-200 hover:bg-navy-50/30 transition-colors">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 ${discCfg.bg}`}>
                                <span className={discCfg.color}>{discCfg.icon}</span>
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-navy-900 text-sm truncate">
                                  {comp?.name ?? 'Compétition'}
                                </p>
                                <div className="flex items-center gap-3 mt-1 flex-wrap">
                                  <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${discCfg.bg} ${discCfg.color}`}>
                                    {discCfg.icon}
                                    {discCfg.label}
                                  </span>
                                  {comp?.date_start && (
                                    <span className="flex items-center gap-1 text-xs text-navy-500">
                                      <Calendar size={11} />
                                      {fmtDate(comp.date_start)}
                                    </span>
                                  )}
                                  {(comp?.city || comp?.location) && (
                                    <span className="flex items-center gap-1 text-xs text-navy-500">
                                      <MapPin size={11} />
                                      {comp.city ?? comp.location}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-2 flex-wrap">
                                  {reg.weight_category && (
                                    <span className="text-xs text-navy-500 bg-navy-50 border border-navy-100 px-2 py-0.5 rounded-full">
                                      {reg.weight_category}
                                    </span>
                                  )}
                                  {reg.age_category && (
                                    <span className="text-xs text-navy-500 bg-navy-50 border border-navy-100 px-2 py-0.5 rounded-full">
                                      {reg.age_category}
                                    </span>
                                  )}
                                  {reg.belt_grade && (
                                    <span className="text-xs text-navy-500 bg-navy-50 border border-navy-100 px-2 py-0.5 rounded-full">
                                      {reg.belt_grade}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-2 flex-shrink-0">
                              <StatusBadge config={regCfg} />
                              {isUpcoming && (
                                <span className="text-xs text-green-600 font-medium flex items-center gap-1">
                                  <ChevronRight size={11} />
                                  À venir
                                </span>
                              )}
                              {comp?.registration_deadline && (
                                <span className="text-xs text-navy-400">
                                  Délai: {fmtDate(comp.registration_deadline)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── DEADLINES TAB ── */}
            {activeTab === 'deadlines' && (
              <div className="space-y-3">
                {deadlines.length === 0 ? (
                  <EmptyState
                    icon={<Clock size={32} />}
                    title="Aucun délai en cours"
                    desc="Tous vos délais de soumission et paiements sont à jour."
                  />
                ) : (
                  deadlines.map((dl) => {
                    const discCfg = getDisciplineConfig(dl.discipline);
                    const days = daysUntil(dl.deadline_date);
                    const isOverdue = dl.status === 'overdue';
                    const isUrgent = dl.status === 'urgent';

                    const deadlineTypeLabel: Record<string, string> = {
                      registration: 'Clôture inscription',
                      submission:   'Soumission documents',
                      payment:      'Paiement requis',
                      document:     'Documents à fournir',
                    };

                    return (
                      <div
                        key={dl.id}
                        className={`border rounded-xl p-4 flex items-start gap-3 ${
                          isOverdue ? 'border-red-200 bg-red-50' : isUrgent  ?'border-amber-200 bg-amber-50': 'border-navy-100 bg-white'
                        }`}
                      >
                        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 ${
                          isOverdue ? 'bg-red-100 border-red-200' : isUrgent  ?'bg-amber-100 border-amber-200': 'bg-navy-50 border-navy-100'
                        }`}>
                          {isOverdue ? <AlertTriangle size={16} className="text-red-600" /> :
                           isUrgent  ? <AlertCircle size={16} className="text-amber-600" /> :
                                       <Clock size={16} className="text-navy-500" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-navy-900 text-sm truncate">{dl.competition_name}</p>
                          <p className={`text-xs mt-0.5 font-medium ${
                            isOverdue ? 'text-red-600' : isUrgent ? 'text-amber-700' : 'text-navy-500'
                          }`}>
                            {deadlineTypeLabel[dl.deadline_type] ?? dl.deadline_type}
                          </p>
                          <div className="flex items-center gap-3 mt-2 flex-wrap">
                            <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${discCfg.bg} ${discCfg.color}`}>
                              {discCfg.icon}
                              {discCfg.label}
                            </span>
                            <span className="flex items-center gap-1 text-xs text-navy-500">
                              <Calendar size={11} />
                              {fmtDate(dl.deadline_date)}
                            </span>
                          </div>
                        </div>
                        <div className="flex-shrink-0 text-right">
                          {isOverdue ? (
                            <span className="text-xs font-bold text-red-600 bg-red-100 border border-red-200 px-2 py-1 rounded-lg">
                              Expiré
                            </span>
                          ) : (
                            <span className={`text-xs font-bold px-2 py-1 rounded-lg border ${
                              isUrgent
                                ? 'text-amber-700 bg-amber-100 border-amber-200' :'text-navy-600 bg-navy-50 border-navy-200'
                            }`}>
                              J-{days}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ── RESULTS TAB ── */}
            {activeTab === 'results' && (
              <div className="space-y-3">
                {results.length === 0 ? (
                  <EmptyState
                    icon={<Award size={32} />}
                    title="Aucun résultat"
                    desc="Vos résultats de compétition apparaîtront ici après publication."
                  />
                ) : (
                  results.map((res) => {
                    const medalCfg = res.medal ? MEDAL_CONFIG[res.medal] : null;
                    const discCfg = getDisciplineConfig(res.event_type ?? 'default');
                    return (
                      <div key={res.id} className={`border rounded-xl p-4 flex items-start gap-3 ${medalCfg ? medalCfg.bg : 'border-navy-100 bg-white'}`}>
                        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 text-lg ${medalCfg ? medalCfg.bg : 'bg-navy-50 border-navy-100'}`}>
                          {medalCfg ? medalCfg.emoji : <Hash size={16} className="text-navy-400" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-navy-900 text-sm truncate">
                            {res.competitions?.name ?? 'Compétition'}
                          </p>
                          <p className="text-xs text-navy-500 mt-0.5">{res.category_name}</p>
                          <div className="flex items-center gap-3 mt-2 flex-wrap">
                            <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${discCfg.bg} ${discCfg.color}`}>
                              {discCfg.icon}
                              {discCfg.label}
                            </span>
                            {res.competitions?.date_start && (
                              <span className="flex items-center gap-1 text-xs text-navy-500">
                                <Calendar size={11} />
                                {fmtDate(res.competitions.date_start)}
                              </span>
                            )}
                            {res.ranking_points_awarded > 0 && (
                              <span className="flex items-center gap-1 text-xs text-violet-600 font-semibold">
                                <Star size={11} />
                                +{res.ranking_points_awarded} pts
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex-shrink-0 text-right space-y-1">
                          {medalCfg ? (
                            <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${medalCfg.bg} ${medalCfg.color}`}>
                              {medalCfg.emoji} {medalCfg.label}
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-navy-600 bg-navy-50 border border-navy-200 px-2.5 py-1 rounded-lg">
                              #{res.final_rank}e
                            </span>
                          )}
                          {res.total_score !== null && (
                            <p className="text-xs text-navy-400">{res.total_score} pts</p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ── RANKINGS TAB ── */}
            {activeTab === 'rankings' && (
              <div className="space-y-3">
                {rankings.length === 0 ? (
                  <EmptyState
                    icon={<BarChart2 size={32} />}
                    title="Aucun classement disponible"
                    desc="Vos positions dans les classements fédéraux apparaîtront ici."
                  />
                ) : (
                  <>
                    {/* Summary strip */}
                    <div className="grid grid-cols-3 gap-3 mb-4">
                      <div className="rounded-xl border border-violet-100 bg-violet-50 p-3 text-center">
                        <p className="text-xs text-violet-600 font-medium">Disciplines classées</p>
                        <p className="text-2xl font-bold text-navy-900 mt-0.5">
                          {new Set(rankings.map((r) => r.discipline)).size}
                        </p>
                      </div>
                      <div className="rounded-xl border border-amber-100 bg-amber-50 p-3 text-center">
                        <p className="text-xs text-amber-600 font-medium">Meilleur rang</p>
                        <p className="text-2xl font-bold text-navy-900 mt-0.5">
                          #{bestRank ?? '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-primary-100 bg-primary-50 p-3 text-center">
                        <p className="text-xs text-primary-600 font-medium">Points totaux</p>
                        <p className="text-2xl font-bold text-navy-900 mt-0.5">
                          {totalPoints.toLocaleString('fr-FR')}
                        </p>
                      </div>
                    </div>

                    {rankings.map((rank) => {
                      const discCfg = getDisciplineConfig(rank.discipline);
                      const trendDiff = rank.previous_rank !== null ? rank.previous_rank - rank.rank_position : null;
                      return (
                        <div key={rank.id} className="border border-navy-100 rounded-xl p-4 bg-white hover:border-navy-200 transition-colors">
                          <div className="flex items-center gap-4">
                            {/* Rank badge */}
                            <div className={`w-12 h-12 rounded-xl border flex flex-col items-center justify-center flex-shrink-0 ${
                              rank.rank_position === 1 ? 'bg-amber-50 border-amber-200' :
                              rank.rank_position === 2 ? 'bg-slate-50 border-slate-200' :
                              rank.rank_position === 3 ? 'bg-orange-50 border-orange-200': 'bg-navy-50 border-navy-100'
                            }`}>
                              <span className={`text-lg font-black ${
                                rank.rank_position === 1 ? 'text-amber-600' :
                                rank.rank_position === 2 ? 'text-slate-500' :
                                rank.rank_position === 3 ? 'text-orange-700': 'text-navy-600'
                              }`}>
                                #{rank.rank_position}
                              </span>
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${discCfg.bg} ${discCfg.color}`}>
                                  {discCfg.icon}
                                  {discCfg.label}
                                </span>
                                {rank.category && (
                                  <span className="text-xs text-navy-500 bg-navy-50 border border-navy-100 px-2 py-0.5 rounded-full">
                                    {rank.category}
                                  </span>
                                )}
                                {rank.season && (
                                  <span className="text-xs text-navy-400">Saison {rank.season}</span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 mt-1.5">
                                <span className="text-sm font-bold text-navy-900">
                                  {rank.total_points.toLocaleString('fr-FR')} pts
                                </span>
                                {trendDiff !== null && trendDiff !== 0 && (
                                  <span className={`flex items-center gap-0.5 text-xs font-semibold ${trendDiff > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                    {trendDiff > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
                                    {Math.abs(trendDiff)} place{Math.abs(trendDiff) > 1 ? 's' : ''}
                                  </span>
                                )}
                                {trendDiff === 0 && (
                                  <span className="flex items-center gap-0.5 text-xs text-navy-400">
                                    <Minus size={11} />
                                    Stable
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex-shrink-0">
                              {rank.rank_position <= 3 && (
                                <TrendingUp size={18} className="text-primary-500" />
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
