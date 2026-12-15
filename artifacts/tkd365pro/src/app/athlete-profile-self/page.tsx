'use client';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { User, Shield, Trophy, Star, Calendar, MapPin, ChevronDown, ChevronRight, TrendingUp, AlertCircle, Target, BarChart2, Activity, Edit2, Save, Phone, Mail, Weight, Building2, Award, Layers } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  status: string;
  age: number;
  gender: string;
  coach: string;
  category: string;
  join_date: string;
  date_of_birth?: string | null;
  weight?: string;
  email?: string;
  phone?: string;
  address?: string;
}

interface BeltHistory {
  id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
  notes: string | null;
  created_at: string;
}

interface CompetitionEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  location?: string;
  category: string;
  result: string;
  rank_position: number | null;
  notes: string | null;
}

interface PerformanceMetric {
  id: string;
  period_label: string;
  period_month: number;
  period_year: number;
  wins: number;
  losses: number;
  draws: number;
  total_matches: number;
  win_rate: number;
  avg_score: number;
  poomsae_avg: number;
}

interface FederalRanking {
  id: string;
  discipline: string;
  category: string;
  rank_position: number;
  points: number;
  season: string;
}

interface SeasonRanking {
  id: string;
  season_label: string;
  discipline: string;
  category_name: string;
  rank_position: number;
  total_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
}

type TabKey = 'overview' | 'edit' | 'competitions' | 'ranking' | 'progression';

// ─── Config ───────────────────────────────────────────────────────────────────

const BELT_ORDER = [
  'blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge',
  '1dan', '2dan', '3dan', '4dan', '5dan', '6dan',
];

const BELT_LABELS: Record<string, string> = {
  blanche: 'Blanche', jaune: 'Jaune', orange: 'Orange', verte: 'Verte',
  bleue: 'Bleue', rouge: 'Rouge',
  '1dan': '1er Dan', '2dan': '2e Dan', '3dan': '3e Dan',
  '4dan': '4e Dan', '5dan': '5e Dan', '6dan': '6e Dan',
};

const BELT_STYLES: Record<string, { bg: string; text: string; dot: string; bar: string; ring: string }> = {
  blanche: { bg: 'bg-gray-100', text: 'text-gray-700', dot: 'bg-gray-300', bar: 'bg-gray-300', ring: 'ring-gray-300' },
  jaune:   { bg: 'bg-yellow-100', text: 'text-yellow-700', dot: 'bg-yellow-400', bar: 'bg-yellow-400', ring: 'ring-yellow-400' },
  orange:  { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-400', bar: 'bg-orange-400', ring: 'ring-orange-400' },
  verte:   { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500', bar: 'bg-green-500', ring: 'ring-green-500' },
  bleue:   { bg: 'bg-blue-100', text: 'text-blue-700', dot: 'bg-blue-500', bar: 'bg-blue-500', ring: 'ring-blue-500' },
  rouge:   { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500', bar: 'bg-red-500', ring: 'ring-red-500' },
  '1dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-600', bar: 'bg-gray-700', ring: 'ring-gray-700' },
  '2dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-600', bar: 'bg-gray-700', ring: 'ring-gray-700' },
  '3dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-600', bar: 'bg-gray-700', ring: 'ring-gray-700' },
  '4dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-600', bar: 'bg-gray-700', ring: 'ring-gray-700' },
  '5dan':  { bg: 'bg-gray-900', text: 'text-yellow-300', dot: 'bg-yellow-400', bar: 'bg-yellow-400', ring: 'ring-yellow-400' },
  '6dan':  { bg: 'bg-gray-900', text: 'text-yellow-300', dot: 'bg-yellow-400', bar: 'bg-yellow-400', ring: 'ring-yellow-400' },
};

const COMP_TYPE_COLORS: Record<string, string> = {
  Kyorugi: 'bg-primary-50 text-primary-700 border-primary-200',
  Poomsae: 'bg-amber-50 text-amber-700 border-amber-200',
  Casse:   'bg-purple-50 text-purple-700 border-purple-200',
};

const DISCIPLINE_ICONS: Record<string, string> = {
  Kyorugi: '🥋',
  Poomsae: '🌀',
  Casse:   '💥',
};

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'overview',     label: 'Vue d\'ensemble', icon: <BarChart2 size={15} /> },
  { key: 'edit',         label: 'Mon Profil',      icon: <Edit2 size={15} /> },
  { key: 'competitions', label: 'Compétitions',    icon: <Trophy size={15} /> },
  { key: 'ranking',      label: 'Classements',     icon: <Award size={15} /> },
  { key: 'progression',  label: 'Progression',     icon: <Layers size={15} /> },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getBeltStyle(belt: string) {
  return BELT_STYLES[belt] ?? BELT_STYLES['blanche'];
}

function getBeltLabel(belt: string) {
  return BELT_LABELS[belt] ?? belt;
}

function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  try { return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d)); }
  catch { return d; }
}

function getRankMedal(rank: number | null) {
  if (rank === 1) return { emoji: '🥇', color: 'text-amber-500', bg: 'bg-amber-50 border-amber-200' };
  if (rank === 2) return { emoji: '🥈', color: 'text-slate-500', bg: 'bg-slate-50 border-slate-200' };
  if (rank === 3) return { emoji: '🥉', color: 'text-orange-500', bg: 'bg-orange-50 border-orange-200' };
  return null;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AthleteProfileSelfPage() {
  const { profile } = useAuth();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [beltHistory, setBeltHistory] = useState<BeltHistory[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionEntry[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetric[]>([]);
  const [federalRankings, setFederalRankings] = useState<FederalRanking[]>([]);
  const [seasonRankings, setSeasonRankings] = useState<SeasonRanking[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [expandedComp, setExpandedComp] = useState<string | null>(null);

  // Edit form state
  const [editForm, setEditForm] = useState<Partial<AthleteProfile>>({});

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      let athleteData: AthleteProfile | null = null;

      if (profile?.tkdCode) {
        const { data } = await supabase
          .from('athletes')
          .select('*')
          .eq('license_no', profile.tkdCode)
          .maybeSingle();
        if (data) athleteData = data;
      }

      if (!athleteData && profile?.fullName) {
        const { data } = await supabase
          .from('athletes')
          .select('*')
          .ilike('name', `%${profile.fullName}%`)
          .limit(1)
          .maybeSingle();
        if (data) athleteData = data;
      }

      if (!athleteData) {
        const { data } = await supabase
          .from('athletes')
          .select('*')
          .limit(1)
          .maybeSingle();
        if (data) athleteData = data;
      }

      setAthlete(athleteData);
      if (athleteData) {
        setEditForm({
          name: athleteData.name,
          phone: athleteData.phone ?? '',
          email: athleteData.email ?? '',
          address: athleteData.address ?? '',
          club: athleteData.club,
          category: athleteData.category,
          weight: athleteData.weight ?? '',
          coach: athleteData.coach,
        });

        const [beltRes, compRes, metricsRes, fedRankRes, seasonRankRes] = await Promise.all([
          supabase
            .from('athlete_belt_history')
            .select('*')
            .eq('athlete_id', athleteData.id)
            .order('exam_date', { ascending: false }),
          supabase
            .from('athlete_competition_entries')
            .select('*')
            .eq('athlete_id', athleteData.id)
            .order('competition_date', { ascending: false }),
          supabase
            .from('athlete_performance_metrics')
            .select('*')
            .eq('athlete_id', athleteData.id)
            .order('period_year', { ascending: false })
            .order('period_month', { ascending: false })
            .limit(6),
          supabase
            .from('athlete_federal_rankings')
            .select('*')
            .eq('athlete_name', athleteData.name ?? '')
            .order('rank_position', { ascending: true }),
          supabase
            .from('season_athlete_rankings')
            .select('*')
            .eq('athlete_name', athleteData.name ?? '')
            .order('rank_position', { ascending: true })
            .limit(20),
        ]);

        setBeltHistory((beltRes.data as BeltHistory[]) || []);
        setCompetitions((compRes.data as CompetitionEntry[]) || []);
        setMetrics((metricsRes.data as PerformanceMetric[]) || []);
        setFederalRankings((fedRankRes.data as FederalRanking[]) || []);
        setSeasonRankings((seasonRankRes.data as SeasonRanking[]) || []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [profile, supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const saveProfile = async () => {
    if (!athlete) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('athletes')
        .update({
          name: editForm.name,
          phone: editForm.phone || null,
          email: editForm.email || null,
          address: editForm.address || null,
          club: editForm.club,
          category: editForm.category,
          weight: editForm.weight || null,
          coach: editForm.coach,
        })
        .eq('id', athlete.id);
      if (error) throw error;
      setAthlete(prev => prev ? { ...prev, ...editForm } as AthleteProfile : prev);
      toastSuccess('Profil mis à jour avec succès');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  // ─── Derived stats ───────────────────────────────────────────────────────────

  const currentBeltIdx = athlete ? BELT_ORDER.indexOf(athlete.belt) : -1;
  const nextBelt = currentBeltIdx >= 0 && currentBeltIdx < BELT_ORDER.length - 1
    ? BELT_ORDER[currentBeltIdx + 1] : null;
  const beltProgress = currentBeltIdx >= 0
    ? Math.round(((currentBeltIdx + 1) / BELT_ORDER.length) * 100) : 0;

  const totalComps = competitions.length;
  const podiums = competitions.filter(c => c.rank_position && c.rank_position <= 3).length;
  const gold = competitions.filter(c => c.rank_position === 1).length;
  const silver = competitions.filter(c => c.rank_position === 2).length;
  const bronze = competitions.filter(c => c.rank_position === 3).length;
  const latestMetric = metrics[0] ?? null;

  // Group competitions by discipline
  const compByDiscipline = competitions.reduce<Record<string, CompetitionEntry[]>>((acc, c) => {
    const d = c.competition_type || 'Autre';
    if (!acc[d]) acc[d] = [];
    acc[d].push(c);
    return acc;
  }, {});

  if (loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
            <p className="text-navy-500 text-sm">Chargement du profil…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!athlete) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="text-center">
            <AlertCircle size={40} className="text-navy-300 mx-auto mb-3" />
            <p className="text-navy-600 font-600">Profil athlète introuvable</p>
            <p className="text-navy-400 text-sm mt-1">Aucun profil athlète n'est associé à votre compte.</p>
          </div>
        </div>
      </div>
    );
  }

  const beltStyle = getBeltStyle(athlete.belt);

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-8">

        {/* ── Profile Header ── */}
        <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden mb-6">
          {/* Banner */}
          <div className="h-28 bg-gradient-to-r from-primary-700 via-primary-500 to-blue-400 relative">
            <div className="absolute inset-0 opacity-20"
              style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(255,255,255,0.1) 10px, rgba(255,255,255,0.1) 20px)' }}
            />
          </div>
          <div className="px-6 pb-6">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 -mt-12">
              {/* Avatar + name */}
              <div className="flex items-end gap-4">
                <div className={`w-24 h-24 rounded-2xl border-4 border-white shadow-lg flex items-center justify-center shrink-0 ${beltStyle.bg}`}>
                  <User size={40} className={beltStyle.text} />
                </div>
                <div className="pb-1">
                  <h1 className="text-2xl font-800 text-navy-900 leading-tight">{athlete.name}</h1>
                  <p className="text-navy-500 text-sm mt-0.5">{athlete.license_no} · {athlete.club}</p>
                </div>
              </div>
              {/* Belt badge */}
              <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-700 self-start sm:self-auto ${beltStyle.bg} ${beltStyle.text} ring-2 ${beltStyle.ring}`}>
                <Shield size={16} />
                Ceinture {getBeltLabel(athlete.belt)}
              </div>
            </div>

            {/* Info chips */}
            <div className="flex flex-wrap gap-2 mt-5">
              {athlete.category && (
                <span className="flex items-center gap-1.5 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-3 py-1.5 rounded-full">
                  <Target size={11} /> {athlete.category}
                </span>
              )}
              {athlete.coach && (
                <span className="flex items-center gap-1.5 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-3 py-1.5 rounded-full">
                  <User size={11} /> Coach: {athlete.coach}
                </span>
              )}
              {athlete.ligue && (
                <span className="flex items-center gap-1.5 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-3 py-1.5 rounded-full">
                  <MapPin size={11} /> {athlete.ligue}
                </span>
              )}
              {athlete.join_date && (
                <span className="flex items-center gap-1.5 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-3 py-1.5 rounded-full">
                  <Calendar size={11} /> Depuis {formatDate(athlete.join_date)}
                </span>
              )}
              <span className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border font-600 ${
                athlete.status === 'actif' ? 'bg-green-50 text-green-700 border-green-200' :
                athlete.status === 'suspendu' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-navy-50 text-navy-500 border-navy-200'
              }`}>
                <Activity size={11} />
                {athlete.status === 'actif' ? 'Actif' : athlete.status === 'suspendu' ? 'Suspendu' : 'Inactif'}
              </span>
            </div>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-navy-200 shadow-sm p-4">
            <p className="text-xs text-navy-400 font-600 uppercase tracking-wide mb-1">Compétitions</p>
            <p className="text-2xl font-800 text-navy-900">{totalComps}</p>
            <p className="text-xs text-navy-400 mt-0.5">{podiums} podium{podiums !== 1 ? 's' : ''}</p>
          </div>
          <div className="bg-white rounded-xl border border-navy-200 shadow-sm p-4">
            <p className="text-xs text-navy-400 font-600 uppercase tracking-wide mb-1">Médailles</p>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-lg">🥇</span><span className="font-700 text-navy-800">{gold}</span>
              <span className="text-lg">🥈</span><span className="font-700 text-navy-800">{silver}</span>
              <span className="text-lg">🥉</span><span className="font-700 text-navy-800">{bronze}</span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-navy-200 shadow-sm p-4">
            <p className="text-xs text-navy-400 font-600 uppercase tracking-wide mb-1">Taux victoire</p>
            <p className="text-2xl font-800 text-navy-900">
              {latestMetric ? `${latestMetric.win_rate}%` : '—'}
            </p>
            {latestMetric && (
              <p className="text-xs text-navy-400 mt-0.5">{latestMetric.period_label}</p>
            )}
          </div>
          <div className="bg-white rounded-xl border border-navy-200 shadow-sm p-4">
            <p className="text-xs text-navy-400 font-600 uppercase tracking-wide mb-1">Progression</p>
            <p className="text-2xl font-800 text-navy-900">{beltProgress}%</p>
            {nextBelt && (
              <p className="text-xs text-navy-400 mt-0.5">Prochain: {getBeltLabel(nextBelt)}</p>
            )}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
          <div className="flex overflow-x-auto border-b border-navy-100 px-2 pt-2 gap-1">
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-600 rounded-t-lg whitespace-nowrap transition-colors ${
                  activeTab === tab.key
                    ? 'bg-primary-50 text-primary-700 border-b-2 border-primary-500' :'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-6">

            {/* ── Overview Tab ── */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Belt progress */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                      <Shield size={15} className="text-primary-500" /> Progression de ceinture
                    </h3>
                    <span className="text-xs text-navy-400">{currentBeltIdx + 1} / {BELT_ORDER.length} niveaux</span>
                  </div>
                  <div className="flex items-center gap-1 mb-2">
                    {BELT_ORDER.map((b, i) => {
                      const s = getBeltStyle(b);
                      const reached = i <= currentBeltIdx;
                      const isCurrent = b === athlete.belt;
                      return (
                        <div
                          key={b}
                          title={getBeltLabel(b)}
                          className={`flex-1 h-3 rounded-full transition-all ${
                            isCurrent ? `${s.bar} ring-2 ring-offset-1 ${s.ring}` :
                            reached ? s.bar : 'bg-navy-100'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[10px] text-navy-400">
                    <span>Blanche</span>
                    <span>6e Dan</span>
                  </div>
                </div>

                {/* Discipline breakdown */}
                {Object.keys(compByDiscipline).length > 0 && (
                  <div>
                    <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-3">
                      <Layers size={15} className="text-primary-500" /> Répartition par discipline
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {Object.entries(compByDiscipline).map(([disc, entries]) => {
                        const discGold = entries.filter(e => e.rank_position === 1).length;
                        const discPodium = entries.filter(e => e.rank_position && e.rank_position <= 3).length;
                        const typeColor = COMP_TYPE_COLORS[disc] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                        return (
                          <div key={disc} className={`rounded-xl border p-4 ${typeColor}`}>
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-xl">{DISCIPLINE_ICONS[disc] ?? '🏅'}</span>
                              <span className="font-700 text-sm">{disc}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <div>
                                <p className="text-2xl font-800">{entries.length}</p>
                                <p className="text-[10px] font-600 uppercase opacity-70">compétitions</p>
                              </div>
                              <div className="text-right">
                                <p className="text-lg font-700">{discGold}🥇 {discPodium - discGold}🏅</p>
                                <p className="text-[10px] font-600 uppercase opacity-70">médailles</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Latest performance */}
                {latestMetric && (
                  <div>
                    <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-3">
                      <TrendingUp size={15} className="text-primary-500" /> Dernières performances — {latestMetric.period_label}
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { label: 'Victoires', value: latestMetric.wins, color: 'text-green-600' },
                        { label: 'Défaites', value: latestMetric.losses, color: 'text-red-500' },
                        { label: 'Taux victoire', value: `${latestMetric.win_rate}%`, color: 'text-primary-600' },
                        { label: 'Score moy.', value: latestMetric.avg_score?.toFixed(1) ?? '—', color: 'text-amber-600' },
                      ].map(item => (
                        <div key={item.label} className="bg-navy-50 rounded-xl p-3 text-center border border-navy-100">
                          <p className={`text-xl font-800 ${item.color}`}>{item.value}</p>
                          <p className="text-xs text-navy-400 mt-0.5">{item.label}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recent competitions */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-3">
                    <Trophy size={15} className="text-primary-500" /> Compétitions récentes
                  </h3>
                  {competitions.length === 0 ? (
                    <p className="text-navy-400 text-sm text-center py-6">Aucune compétition enregistrée</p>
                  ) : (
                    <div className="space-y-2">
                      {competitions.slice(0, 5).map(comp => {
                        const medal = getRankMedal(comp.rank_position);
                        const typeColor = COMP_TYPE_COLORS[comp.competition_type] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                        return (
                          <div key={comp.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-navy-50 border border-navy-100">
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">{comp.competition_name}</p>
                              <p className="text-xs text-navy-400">{formatDate(comp.competition_date)}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full border ${typeColor}`}>
                                {comp.competition_type}
                              </span>
                              {medal ? (
                                <span className={`text-xs font-700 px-2 py-0.5 rounded-full border ${medal.bg}`}>
                                  {medal.emoji}
                                </span>
                              ) : comp.result ? (
                                <span className="text-xs text-navy-500">{comp.result}</span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── Edit Profile Tab ── */}
            {activeTab === 'edit' && (
              <div>
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-base font-700 text-navy-800 flex items-center gap-2">
                    <Edit2 size={16} className="text-primary-500" /> Modifier mon profil
                  </h3>
                  <button
                    onClick={saveProfile}
                    disabled={saving}
                    className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors disabled:opacity-60"
                  >
                    {saving ? (
                      <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Save size={14} />
                    )}
                    {saving ? 'Enregistrement…' : 'Enregistrer'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {/* Name */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Nom complet</label>
                    <div className="relative">
                      <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="text"
                        value={editForm.name ?? ''}
                        onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                        placeholder="Nom complet"
                      />
                    </div>
                  </div>

                  {/* Club */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Club</label>
                    <div className="relative">
                      <Building2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="text"
                        value={editForm.club ?? ''}
                        onChange={e => setEditForm(p => ({ ...p, club: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                        placeholder="Nom du club"
                      />
                    </div>
                  </div>

                  {/* Category */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Catégorie</label>
                    <div className="relative">
                      <Target size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="text"
                        value={editForm.category ?? ''}
                        onChange={e => setEditForm(p => ({ ...p, category: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                        placeholder="Ex: Cadet, Junior, Senior…"
                      />
                    </div>
                  </div>

                  {/* Coach */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Coach</label>
                    <div className="relative">
                      <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="text"
                        value={editForm.coach ?? ''}
                        onChange={e => setEditForm(p => ({ ...p, coach: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                        placeholder="Nom du coach"
                      />
                    </div>
                  </div>

                  {/* Phone */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Téléphone</label>
                    <div className="relative">
                      <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="tel"
                        value={editForm.phone ?? ''}
                        onChange={e => setEditForm(p => ({ ...p, phone: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                        placeholder="+225 XX XX XX XX XX"
                      />
                    </div>
                  </div>

                  {/* Email */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Email</label>
                    <div className="relative">
                      <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="email"
                        value={editForm.email ?? ''}
                        onChange={e => setEditForm(p => ({ ...p, email: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                        placeholder="email@exemple.com"
                      />
                    </div>
                  </div>

                  {/* Weight */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Poids (kg)</label>
                    <input
                      type="text"
                      value={editForm.weight ?? ''}
                      onChange={e => setEditForm(p => ({ ...p, weight: e.target.value }))}
                      className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                      placeholder="Ex: 68"
                    />
                  </div>

                  {/* Address */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 uppercase tracking-wide mb-1.5">Adresse</label>
                    <div className="relative">
                      <MapPin size={14} className="absolute left-3 top-3 text-navy-400" />
                      <textarea
                        value={editForm.address ?? ''}
                        onChange={e => setEditForm(p => ({ ...p, address: e.target.value }))}
                        rows={2}
                        className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 resize-none"
                        placeholder="Adresse complète"
                      />
                    </div>
                  </div>
                </div>

                {/* Read-only fields */}
                <div className="mt-6 pt-5 border-t border-navy-100">
                  <p className="text-xs font-600 text-navy-400 uppercase tracking-wide mb-3">Informations non modifiables</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'N° Licence', value: athlete.license_no },
                      { label: 'Ceinture', value: getBeltLabel(athlete.belt) },
                      { label: 'Ligue', value: athlete.ligue || '—' },
                      { label: 'Statut', value: athlete.status === 'actif' ? 'Actif' : athlete.status === 'suspendu' ? 'Suspendu' : 'Inactif' },
                    ].map(item => (
                      <div key={item.label} className="bg-navy-50 rounded-lg p-3 border border-navy-100">
                        <p className="text-[10px] text-navy-400 uppercase font-600 mb-0.5">{item.label}</p>
                        <p className="text-sm font-700 text-navy-700">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── Competitions Tab ── */}
            {activeTab === 'competitions' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                    <Trophy size={15} className="text-primary-500" /> Historique des compétitions
                    <span className="bg-navy-100 text-navy-600 text-xs px-2 py-0.5 rounded-full">{totalComps}</span>
                  </h3>
                </div>

                {/* Discipline filter tabs */}
                {Object.keys(compByDiscipline).length > 1 && (
                  <div className="flex gap-2 mb-4 flex-wrap">
                    {Object.entries(compByDiscipline).map(([disc, entries]) => {
                      const typeColor = COMP_TYPE_COLORS[disc] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                      return (
                        <span key={disc} className={`flex items-center gap-1.5 text-xs font-600 px-3 py-1.5 rounded-full border ${typeColor}`}>
                          {DISCIPLINE_ICONS[disc] ?? '🏅'} {disc} ({entries.length})
                        </span>
                      );
                    })}
                  </div>
                )}

                {competitions.length === 0 ? (
                  <div className="text-center py-12">
                    <Trophy size={36} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-400 text-sm">Aucune compétition enregistrée</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {competitions.map(comp => {
                      const medal = getRankMedal(comp.rank_position);
                      const typeColor = COMP_TYPE_COLORS[comp.competition_type] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                      const isExpanded = expandedComp === comp.id;
                      return (
                        <div key={comp.id} className="border border-navy-200 rounded-xl overflow-hidden">
                          <button
                            onClick={() => setExpandedComp(isExpanded ? null : comp.id)}
                            className="w-full flex items-center justify-between gap-3 p-4 hover:bg-navy-50 transition-colors text-left"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {medal ? (
                                <span className="text-2xl shrink-0">{medal.emoji}</span>
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-navy-100 flex items-center justify-center shrink-0">
                                  <Trophy size={15} className="text-navy-400" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-700 text-navy-800 truncate">{comp.competition_name}</p>
                                <p className="text-xs text-navy-400">{formatDate(comp.competition_date)}{comp.location ? ` · ${comp.location}` : ''}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full border ${typeColor}`}>
                                {comp.competition_type}
                              </span>
                              {isExpanded ? <ChevronDown size={14} className="text-navy-400" /> : <ChevronRight size={14} className="text-navy-400" />}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-0 border-t border-navy-100 bg-navy-50">
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
                                {comp.category && (
                                  <div>
                                    <p className="text-[10px] text-navy-400 uppercase font-600 mb-0.5">Catégorie</p>
                                    <p className="text-sm font-600 text-navy-700">{comp.category}</p>
                                  </div>
                                )}
                                {comp.rank_position && (
                                  <div>
                                    <p className="text-[10px] text-navy-400 uppercase font-600 mb-0.5">Classement</p>
                                    <p className="text-sm font-700 text-navy-700">{comp.rank_position}e place</p>
                                  </div>
                                )}
                                {comp.result && (
                                  <div>
                                    <p className="text-[10px] text-navy-400 uppercase font-600 mb-0.5">Résultat</p>
                                    <p className="text-sm font-600 text-navy-700">{comp.result}</p>
                                  </div>
                                )}
                              </div>
                              {comp.notes && (
                                <p className="text-xs text-navy-500 mt-3 italic">{comp.notes}</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── Ranking Tab ── */}
            {activeTab === 'ranking' && (
              <div className="space-y-6">
                {/* Federal rankings */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-4">
                    <Award size={15} className="text-primary-500" /> Classements Fédéraux
                    <span className="bg-navy-100 text-navy-600 text-xs px-2 py-0.5 rounded-full">{federalRankings.length}</span>
                  </h3>

                  {federalRankings.length === 0 ? (
                    <div className="text-center py-8 bg-navy-50 rounded-xl border border-navy-100">
                      <Award size={32} className="text-navy-200 mx-auto mb-2" />
                      <p className="text-navy-400 text-sm">Aucun classement fédéral disponible</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {federalRankings.map(rank => {
                        const medal = getRankMedal(rank.rank_position);
                        const typeColor = COMP_TYPE_COLORS[rank.discipline] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                        return (
                          <div key={rank.id} className={`rounded-xl border p-4 ${medal ? medal.bg : 'bg-white border-navy-200'}`}>
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xl">{medal?.emoji ?? '🏅'}</span>
                                <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full border ${typeColor}`}>
                                  {rank.discipline}
                                </span>
                              </div>
                              <span className="text-xs text-navy-400 font-600">{rank.season}</span>
                            </div>
                            <div className="flex items-end justify-between">
                              <div>
                                <p className="text-3xl font-800 text-navy-900">#{rank.rank_position}</p>
                                <p className="text-xs text-navy-500 mt-0.5">{rank.category}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-lg font-700 text-primary-600">{rank.points}</p>
                                <p className="text-[10px] text-navy-400 uppercase font-600">points</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Season rankings */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-4">
                    <Star size={15} className="text-primary-500" /> Classements par Saison
                    <span className="bg-navy-100 text-navy-600 text-xs px-2 py-0.5 rounded-full">{seasonRankings.length}</span>
                  </h3>

                  {seasonRankings.length === 0 ? (
                    <div className="text-center py-8 bg-navy-50 rounded-xl border border-navy-100">
                      <Star size={32} className="text-navy-200 mx-auto mb-2" />
                      <p className="text-navy-400 text-sm">Aucun classement saisonnier disponible</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-navy-100">
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Saison</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Discipline</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Catégorie</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Rang</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Points</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2">Médailles</th>
                          </tr>
                        </thead>
                        <tbody>
                          {seasonRankings.map(rank => {
                            const medal = getRankMedal(rank.rank_position);
                            const typeColor = COMP_TYPE_COLORS[rank.discipline] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                            return (
                              <tr key={rank.id} className="border-b border-navy-50 hover:bg-navy-50 transition-colors">
                                <td className="py-2.5 pr-4 text-navy-600 text-xs font-600">{rank.season_label}</td>
                                <td className="py-2.5 pr-4">
                                  <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full border ${typeColor}`}>
                                    {rank.discipline}
                                  </span>
                                </td>
                                <td className="py-2.5 pr-4 text-navy-600 text-xs">{rank.category_name}</td>
                                <td className="py-2.5 pr-4">
                                  {medal ? (
                                    <span className={`text-xs font-700 px-2 py-0.5 rounded-full border ${medal.bg}`}>
                                      {medal.emoji} #{rank.rank_position}
                                    </span>
                                  ) : (
                                    <span className="text-sm font-700 text-navy-700">#{rank.rank_position}</span>
                                  )}
                                </td>
                                <td className="py-2.5 pr-4 font-700 text-primary-600">{rank.total_points}</td>
                                <td className="py-2.5">
                                  <span className="text-sm">
                                    {rank.gold_medals > 0 && `🥇${rank.gold_medals} `}
                                    {rank.silver_medals > 0 && `🥈${rank.silver_medals} `}
                                    {rank.bronze_medals > 0 && `🥉${rank.bronze_medals}`}
                                    {!rank.gold_medals && !rank.silver_medals && !rank.bronze_medals && '—'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Performance metrics by period */}
                {metrics.length > 0 && (
                  <div>
                    <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-4">
                      <BarChart2 size={15} className="text-primary-500" /> Performances par période
                    </h3>
                    <div className="space-y-3">
                      {metrics.map((m, idx) => (
                        <div key={m.id} className={`rounded-xl border p-4 ${idx === 0 ? 'border-primary-200 bg-primary-50' : 'border-navy-200 bg-white'}`}>
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-700 text-navy-800">{m.period_label}</span>
                              {idx === 0 && (
                                <span className="text-[10px] font-700 bg-primary-100 text-primary-700 px-2 py-0.5 rounded-full">Récent</span>
                              )}
                            </div>
                            <span className="text-xs text-navy-400">{m.total_matches} matchs</span>
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {[
                              { label: 'V', value: m.wins, color: 'text-green-600' },
                              { label: 'D', value: m.losses, color: 'text-red-500' },
                              { label: '%V', value: `${m.win_rate}%`, color: 'text-primary-600' },
                              { label: 'Moy', value: m.avg_score?.toFixed(1) ?? '—', color: 'text-amber-600' },
                            ].map(item => (
                              <div key={item.label} className="text-center">
                                <p className={`text-lg font-800 ${item.color}`}>{item.value}</p>
                                <p className="text-[10px] text-navy-400 uppercase font-600">{item.label}</p>
                              </div>
                            ))}
                          </div>
                          <div className="mt-3">
                            <div className="w-full bg-navy-200 rounded-full h-1.5">
                              <div
                                className="bg-primary-500 h-1.5 rounded-full"
                                style={{ width: `${Math.min(100, m.win_rate)}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Progression Tab ── */}
            {activeTab === 'progression' && (
              <div className="space-y-6">
                {/* Belt ladder visual */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-4">
                    <Shield size={15} className="text-primary-500" /> Échelle des ceintures
                  </h3>
                  <div className="flex items-stretch gap-1 flex-wrap">
                    {BELT_ORDER.map((b, i) => {
                      const s = getBeltStyle(b);
                      const reached = i <= currentBeltIdx;
                      const isCurrent = b === athlete.belt;
                      return (
                        <div
                          key={b}
                          className={`flex-1 min-w-[48px] flex flex-col items-center gap-1.5 py-3 px-1 rounded-xl transition-all border ${
                            isCurrent
                              ? `${s.bg} border-primary-400 ring-2 ring-primary-400 shadow-md`
                              : reached
                              ? `${s.bg} border-transparent`
                              : 'bg-navy-50 border-navy-100'
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-full ${reached ? s.dot : 'bg-navy-200'}`} />
                          <span className={`text-[9px] font-700 text-center leading-tight ${reached ? s.text : 'text-navy-300'}`}>
                            {getBeltLabel(b).split(' ')[0]}
                          </span>
                          {isCurrent && (
                            <span className="text-[8px] font-700 text-primary-600 bg-primary-100 px-1 rounded">Actuel</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Belt history timeline */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-4">
                    <TrendingUp size={15} className="text-primary-500" /> Historique de progression
                    <span className="bg-navy-100 text-navy-600 text-xs px-2 py-0.5 rounded-full">{beltHistory.length}</span>
                  </h3>

                  {beltHistory.length === 0 ? (
                    <div className="text-center py-10 bg-navy-50 rounded-xl border border-navy-100">
                      <Shield size={32} className="text-navy-200 mx-auto mb-2" />
                      <p className="text-navy-400 text-sm">Aucun historique de ceinture enregistré</p>
                    </div>
                  ) : (
                    <div className="relative pl-6">
                      {/* Timeline line */}
                      <div className="absolute left-4 top-2 bottom-2 w-0.5 bg-gradient-to-b from-primary-300 to-navy-100" />
                      <div className="space-y-4">
                        {beltHistory.map((entry, idx) => {
                          const s = getBeltStyle(entry.belt);
                          return (
                            <div key={entry.id} className="flex gap-4 relative">
                              {/* Dot on timeline */}
                              <div className={`absolute -left-2 w-4 h-4 rounded-full border-2 border-white shadow-sm z-10 ${s.dot}`} />
                              <div className="flex-1 bg-white rounded-xl p-4 border border-navy-200 shadow-sm ml-2">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span className={`text-sm font-700 px-3 py-1 rounded-full ${s.bg} ${s.text}`}>
                                    {getBeltLabel(entry.belt)}
                                  </span>
                                  {entry.exam_date && (
                                    <span className="flex items-center gap-1 text-xs text-navy-400">
                                      <Calendar size={11} />
                                      {formatDate(entry.exam_date)}
                                    </span>
                                  )}
                                </div>
                                {entry.certified_by && (
                                  <p className="text-xs text-navy-500 mt-2">
                                    <span className="font-600">Certifié par:</span> {entry.certified_by}
                                  </p>
                                )}
                                {entry.notes && (
                                  <p className="text-xs text-navy-400 mt-1 italic">{entry.notes}</p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Progression timeline across disciplines */}
                {competitions.length > 0 && (
                  <div>
                    <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-4">
                      <Activity size={15} className="text-primary-500" /> Chronologie des compétitions par discipline
                    </h3>
                    <div className="space-y-4">
                      {Object.entries(compByDiscipline).map(([disc, entries]) => {
                        const typeColor = COMP_TYPE_COLORS[disc] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                        const discGold = entries.filter(e => e.rank_position === 1).length;
                        const discPodium = entries.filter(e => e.rank_position && e.rank_position <= 3).length;
                        return (
                          <div key={disc} className="border border-navy-200 rounded-xl overflow-hidden">
                            <div className={`flex items-center justify-between px-4 py-3 ${typeColor}`}>
                              <div className="flex items-center gap-2">
                                <span className="text-lg">{DISCIPLINE_ICONS[disc] ?? '🏅'}</span>
                                <span className="font-700 text-sm">{disc}</span>
                                <span className="text-xs opacity-70">({entries.length} compétitions)</span>
                              </div>
                              <div className="flex items-center gap-3 text-xs font-600">
                                <span>🥇 {discGold}</span>
                                <span>🏅 {discPodium}</span>
                              </div>
                            </div>
                            <div className="p-3 space-y-2">
                              {entries.slice(0, 5).map(comp => {
                                const medal = getRankMedal(comp.rank_position);
                                return (
                                  <div key={comp.id} className="flex items-center gap-3 text-xs">
                                    <span className="text-navy-400 shrink-0 w-20">{formatDate(comp.competition_date)}</span>
                                    <span className="flex-1 text-navy-700 font-600 truncate">{comp.competition_name}</span>
                                    {medal ? (
                                      <span className={`shrink-0 font-700 px-2 py-0.5 rounded-full border text-[10px] ${medal.bg}`}>
                                        {medal.emoji} {comp.rank_position}e
                                      </span>
                                    ) : comp.rank_position ? (
                                      <span className="shrink-0 text-navy-500">{comp.rank_position}e</span>
                                    ) : (
                                      <span className="shrink-0 text-navy-300">—</span>
                                    )}
                                  </div>
                                );
                              })}
                              {entries.length > 5 && (
                                <p className="text-xs text-navy-400 text-center pt-1">+{entries.length - 5} autres</p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
