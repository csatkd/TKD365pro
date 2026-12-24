'use client';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import { User, Shield, Trophy, CreditCard, Star, Calendar, MapPin, ChevronDown, ChevronRight, TrendingUp, Clock, CheckCircle, XCircle, AlertCircle, Medal, Target, BarChart2, Activity,  } from 'lucide-react';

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
  location: string;
  category: string;
  result: string;
  rank_position: number | null;
  notes: string | null;
}

interface ParticipationFee {
  id: string;
  label: string;
  amount_due: number;
  amount_paid: number;
  payment_status: string;
  due_date: string | null;
  paid_date: string | null;
  fee_type: string;
  receipt_number: string | null;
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

type TabKey = 'overview' | 'competitions' | 'payments' | 'belts' | 'scores';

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

const BELT_STYLES: Record<string, { bg: string; text: string; dot: string; bar: string }> = {
  blanche: { bg: 'bg-gray-100', text: 'text-gray-700', dot: 'bg-gray-300', bar: 'bg-gray-300' },
  jaune:   { bg: 'bg-yellow-100', text: 'text-yellow-700', dot: 'bg-yellow-400', bar: 'bg-yellow-400' },
  orange:  { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-400', bar: 'bg-orange-400' },
  verte:   { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500', bar: 'bg-green-500' },
  bleue:   { bg: 'bg-blue-100', text: 'text-blue-700', dot: 'bg-blue-500', bar: 'bg-blue-500' },
  rouge:   { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500', bar: 'bg-red-500' },
  '1dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-700', bar: 'bg-gray-700' },
  '2dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-700', bar: 'bg-gray-700' },
  '3dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-700', bar: 'bg-gray-700' },
  '4dan':  { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-700', bar: 'bg-gray-700' },
  '5dan':  { bg: 'bg-gray-900', text: 'text-yellow-300', dot: 'bg-yellow-400', bar: 'bg-yellow-400' },
  '6dan':  { bg: 'bg-gray-900', text: 'text-yellow-300', dot: 'bg-yellow-400', bar: 'bg-yellow-400' },
};

const PAYMENT_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  en_attente: { label: 'En attente', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: <Clock size={12} /> },
  payé:       { label: 'Payé', color: 'bg-green-50 text-green-700 border-green-200', icon: <CheckCircle size={12} /> },
  exonéré:    { label: 'Exonéré', color: 'bg-blue-50 text-blue-700 border-blue-200', icon: <CheckCircle size={12} /> },
  annulé:     { label: 'Annulé', color: 'bg-red-50 text-red-700 border-red-200', icon: <XCircle size={12} /> },
};

const COMP_TYPE_COLORS: Record<string, string> = {
  Kyorugi: 'bg-primary-50 text-primary-700 border-primary-200',
  Poomsae: 'bg-amber-50 text-amber-700 border-amber-200',
  Casse:   'bg-purple-50 text-purple-700 border-purple-200',
};

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'overview',     label: 'Vue d\'ensemble', icon: <BarChart2 size={15} /> },
  { key: 'competitions', label: 'Compétitions',    icon: <Trophy size={15} /> },
  { key: 'payments',     label: 'Paiements',       icon: <CreditCard size={15} /> },
  { key: 'belts',        label: 'Progression',     icon: <Shield size={15} /> },
  { key: 'scores',       label: 'Scores',          icon: <Star size={15} /> },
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
  try { return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

function getRankMedal(rank: number | null) {
  if (rank === 1) return { emoji: '🥇', color: 'text-amber-500', bg: 'bg-amber-50 border-amber-200' };
  if (rank === 2) return { emoji: '🥈', color: 'text-slate-500', bg: 'bg-slate-50 border-slate-200' };
  if (rank === 3) return { emoji: '🥉', color: 'text-orange-500', bg: 'bg-orange-50 border-orange-200' };
  return null;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AthleteMyProfilePage() {
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'federation', 'ligue']);
  const supabase = createClient();

  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [beltHistory, setBeltHistory] = useState<BeltHistory[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionEntry[]>([]);
  const [fees, setFees] = useState<ParticipationFee[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetric[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [expandedComp, setExpandedComp] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // Resolve athlete record from logged-in user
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

      // Fallback for demo: first athlete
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
        const [beltRes, compRes, feeRes, metricsRes] = await Promise.all([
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
            .from('participation_fees')
            .select('*')
            .eq('athlete_id', athleteData.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('athlete_performance_metrics')
            .select('*')
            .eq('athlete_id', athleteData.id)
            .order('period_year', { ascending: false })
            .order('period_month', { ascending: false })
            .limit(6),
        ]);

        setBeltHistory((beltRes.data as BeltHistory[]) || []);
        setCompetitions((compRes.data as CompetitionEntry[]) || []);
        setFees((feeRes.data as ParticipationFee[]) || []);
        setMetrics((metricsRes.data as PerformanceMetric[]) || []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [profile, supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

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

  const totalFees = fees.reduce((s, f) => s + Number(f.amount_due), 0);
  const paidFees = fees.reduce((s, f) => s + Number(f.amount_paid), 0);
  const pendingFees = fees.filter(f => f.payment_status === 'en_attente').length;

  const latestMetric = metrics[0] ?? null;

  // ─── Render ──────────────────────────────────────────────────────────────────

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

      <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-8">

        {/* ── Profile Header ── */}
        <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden mb-6">
          <div className="h-24 bg-gradient-to-r from-primary-600 via-primary-500 to-blue-500" />
          <div className="px-6 pb-6">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 -mt-10">
              {/* Avatar */}
              <div className="flex items-end gap-4">
                <div className="w-20 h-20 rounded-2xl bg-white border-4 border-white shadow-md flex items-center justify-center shrink-0">
                  <User size={36} className="text-navy-400" />
                </div>
                <div className="pb-1">
                  <h1 className="text-xl font-800 text-navy-900 leading-tight">{athlete.name}</h1>
                  <p className="text-navy-500 text-sm">{athlete.license_no} · {athlete.club}</p>
                </div>
              </div>
              {/* Belt badge */}
              <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-700 ${beltStyle.bg} ${beltStyle.text} self-start sm:self-auto`}>
                <Shield size={16} />
                Ceinture {getBeltLabel(athlete.belt)}
              </div>
            </div>

            {/* Info chips */}
            <div className="flex flex-wrap gap-2 mt-4">
              {athlete.category && (
                <span className="flex items-center gap-1 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-2.5 py-1 rounded-full">
                  <Target size={11} /> {athlete.category}
                </span>
              )}
              {athlete.coach && (
                <span className="flex items-center gap-1 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-2.5 py-1 rounded-full">
                  <User size={11} /> Coach: {athlete.coach}
                </span>
              )}
              {athlete.ligue && (
                <span className="flex items-center gap-1 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-2.5 py-1 rounded-full">
                  <MapPin size={11} /> {athlete.ligue}
                </span>
              )}
              {athlete.join_date && (
                <span className="flex items-center gap-1 text-xs bg-navy-50 text-navy-600 border border-navy-200 px-2.5 py-1 rounded-full">
                  <Calendar size={11} /> Depuis {formatDate(athlete.join_date)}
                </span>
              )}
              <span className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border font-600 ${
                athlete.status === 'actif' ? 'bg-green-50 text-green-700 border-green-200' :
                athlete.status === 'suspendu'? 'bg-red-50 text-red-700 border-red-200' : 'bg-navy-50 text-navy-500 border-navy-200'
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
            <p className="text-xs text-navy-400 font-600 uppercase tracking-wide mb-1">Paiements</p>
            <p className="text-2xl font-800 text-navy-900">{formatCurrencyXOF(paidFees)} <span className="text-sm font-500 text-navy-400">/ {formatCurrencyXOF(totalFees)}</span></p>
            {pendingFees > 0 && (
              <p className="text-xs text-amber-600 mt-0.5 font-600">{pendingFees} en attente</p>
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
          {/* Tab bar */}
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
                {/* Belt progress bar */}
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
                      return (
                        <div
                          key={b}
                          title={getBeltLabel(b)}
                          className={`flex-1 h-3 rounded-full transition-all ${reached ? s.bar : 'bg-navy-100'}`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[10px] text-navy-400">
                    <span>Blanche</span>
                    <span>6e Dan</span>
                  </div>
                </div>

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
                        <div key={item.label} className="bg-navy-50 rounded-xl p-3 text-center">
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
                      {competitions.slice(0, 4).map(comp => {
                        const medal = getRankMedal(comp.rank_position);
                        const typeColor = COMP_TYPE_COLORS[comp.competition_type] ?? 'bg-navy-50 text-navy-600 border-navy-200';
                        return (
                          <div key={comp.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-navy-50 border border-navy-100">
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">{comp.competition_name}</p>
                              <p className="text-xs text-navy-400">{formatDate(comp.competition_date)} {comp.location ? `· ${comp.location}` : ''}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full border ${typeColor}`}>
                                {comp.competition_type}
                              </span>
                              {medal ? (
                                <span className={`text-xs font-700 px-2 py-0.5 rounded-full border ${medal.bg}`}>
                                  {medal.emoji} {comp.rank_position === 1 ? 'Or' : comp.rank_position === 2 ? 'Argent' : 'Bronze'}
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

                {/* Payment summary */}
                {fees.length > 0 && (
                  <div>
                    <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2 mb-3">
                      <CreditCard size={15} className="text-primary-500" /> Résumé des paiements
                    </h3>
                    <div className="bg-navy-50 rounded-xl p-4 border border-navy-100">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm text-navy-600">Total dû</span>
                        <span className="font-700 text-navy-800">{formatCurrencyXOF(totalFees)}</span>
                      </div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-sm text-navy-600">Total payé</span>
                        <span className="font-700 text-green-700">{formatCurrencyXOF(paidFees)}</span>
                      </div>
                      <div className="w-full bg-navy-200 rounded-full h-2">
                        <div
                          className="bg-green-500 h-2 rounded-full transition-all"
                          style={{ width: totalFees > 0 ? `${Math.min(100, (paidFees / totalFees) * 100)}%` : '0%' }}
                        />
                      </div>
                      {pendingFees > 0 && (
                        <p className="text-xs text-amber-600 mt-2 font-600 flex items-center gap-1">
                          <AlertCircle size={11} /> {pendingFees} paiement{pendingFees > 1 ? 's' : ''} en attente
                        </p>
                      )}
                    </div>
                  </div>
                )}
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
                                <span className="text-xl shrink-0">{medal.emoji}</span>
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center shrink-0">
                                  <Trophy size={14} className="text-navy-400" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-700 text-navy-800 truncate">{comp.competition_name}</p>
                                <p className="text-xs text-navy-400">{formatDate(comp.competition_date)}</p>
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
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
                                {comp.category && (
                                  <div>
                                    <p className="text-[10px] text-navy-400 uppercase font-600 mb-0.5">Catégorie</p>
                                    <p className="text-sm font-600 text-navy-700">{comp.category}</p>
                                  </div>
                                )}
                                {comp.location && (
                                  <div>
                                    <p className="text-[10px] text-navy-400 uppercase font-600 mb-0.5">Lieu</p>
                                    <p className="text-sm font-600 text-navy-700">{comp.location}</p>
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

            {/* ── Payments Tab ── */}
            {activeTab === 'payments' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                    <CreditCard size={15} className="text-primary-500" /> Statut des paiements
                    <span className="bg-navy-100 text-navy-600 text-xs px-2 py-0.5 rounded-full">{fees.length}</span>
                  </h3>
                </div>

                {/* Summary bar */}
                {fees.length > 0 && (
                  <div className="grid grid-cols-3 gap-3 mb-5">
                    {[
                      { label: 'Total dû', value: formatCurrencyXOF(totalFees), color: 'text-navy-800' },
                      { label: 'Payé', value: formatCurrencyXOF(paidFees), color: 'text-green-700' },
                      { label: 'Restant', value: formatCurrencyXOF(totalFees - paidFees), color: 'text-amber-700' },
                    ].map(item => (
                      <div key={item.label} className="bg-navy-50 rounded-xl p-3 text-center border border-navy-100">
                        <p className={`text-lg font-800 ${item.color}`}>{item.value}</p>
                        <p className="text-xs text-navy-400 mt-0.5">{item.label}</p>
                      </div>
                    ))}
                  </div>
                )}

                {fees.length === 0 ? (
                  <div className="text-center py-12">
                    <CreditCard size={36} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-400 text-sm">Aucun paiement enregistré</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {fees.map(fee => {
                      const statusCfg = PAYMENT_STATUS_CONFIG[fee.payment_status] ?? PAYMENT_STATUS_CONFIG['en_attente'];
                      return (
                        <div key={fee.id} className="flex items-center justify-between gap-3 p-4 rounded-xl border border-navy-200 bg-white hover:bg-navy-50 transition-colors">
                          <div className="min-w-0">
                            <p className="text-sm font-700 text-navy-800 truncate">{fee.label}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-xs text-navy-400">{fee.fee_type?.replace(/_/g, ' ')}</span>
                              {fee.due_date && (
                                <span className="text-xs text-navy-400">· Échéance: {formatDate(fee.due_date)}</span>
                              )}
                              {fee.receipt_number && (
                                <span className="text-xs text-navy-400">· Reçu: {fee.receipt_number}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span className={`flex items-center gap-1 text-xs font-700 px-2.5 py-1 rounded-full border ${statusCfg.color}`}>
                              {statusCfg.icon}
                              {statusCfg.label}
                            </span>
                            <div className="text-right">
                              <span className="text-sm font-800 text-navy-800">{formatCurrencyXOF(fee.amount_paid)}</span>
                              <span className="text-xs text-navy-400"> / {formatCurrencyXOF(fee.amount_due)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── Belt Progression Tab ── */}
            {activeTab === 'belts' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                    <Shield size={15} className="text-primary-500" /> Historique de progression
                    <span className="bg-navy-100 text-navy-600 text-xs px-2 py-0.5 rounded-full">{beltHistory.length}</span>
                  </h3>
                </div>

                {/* Belt ladder */}
                <div className="flex items-center gap-1 mb-6 flex-wrap">
                  {BELT_ORDER.map((b, i) => {
                    const s = getBeltStyle(b);
                    const reached = i <= currentBeltIdx;
                    const isCurrent = b === athlete.belt;
                    return (
                      <div
                        key={b}
                        title={getBeltLabel(b)}
                        className={`flex-1 min-w-[32px] flex flex-col items-center gap-1 py-2 px-1 rounded-lg transition-all ${
                          isCurrent ? `${s.bg} ring-2 ring-primary-400` :
                          reached ? s.bg : 'bg-navy-100'
                        }`}
                      >
                        <div className={`w-3 h-3 rounded-full ${reached ? s.dot : 'bg-navy-300'}`} />
                        <span className={`text-[9px] font-600 text-center leading-tight ${reached ? s.text : 'text-navy-400'}`}>
                          {getBeltLabel(b).split(' ')[0]}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {beltHistory.length === 0 ? (
                  <div className="text-center py-12">
                    <Shield size={36} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-400 text-sm">Aucun historique de ceinture enregistré</p>
                  </div>
                ) : (
                  <div className="relative">
                    {/* Timeline line */}
                    <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-navy-100" />
                    <div className="space-y-4">
                      {beltHistory.map((entry, idx) => {
                        const s = getBeltStyle(entry.belt);
                        return (
                          <div key={entry.id} className="flex gap-4 relative">
                            {/* Dot */}
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 z-10 border-2 border-white shadow-sm ${s.bg}`}>
                              <Shield size={16} className={s.text} />
                            </div>
                            <div className="flex-1 bg-navy-50 rounded-xl p-3 border border-navy-100">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-sm font-700 px-2.5 py-0.5 rounded-full ${s.bg} ${s.text}`}>
                                  {getBeltLabel(entry.belt)}
                                </span>
                                {entry.exam_date && (
                                  <span className="text-xs text-navy-400">{formatDate(entry.exam_date)}</span>
                                )}
                              </div>
                              {entry.certified_by && (
                                <p className="text-xs text-navy-500 mt-1.5">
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
            )}

            {/* ── Scores Tab ── */}
            {activeTab === 'scores' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                    <Star size={15} className="text-primary-500" /> Scores & Performances
                    <span className="bg-navy-100 text-navy-600 text-xs px-2 py-0.5 rounded-full">{metrics.length} périodes</span>
                  </h3>
                </div>

                {metrics.length === 0 ? (
                  <div className="text-center py-12">
                    <BarChart2 size={36} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-400 text-sm">Aucune donnée de performance disponible</p>
                  </div>
                ) : (
                  <div className="space-y-4">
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

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="text-center">
                            <p className="text-xl font-800 text-green-600">{m.wins}</p>
                            <p className="text-[10px] text-navy-400 uppercase font-600">Victoires</p>
                          </div>
                          <div className="text-center">
                            <p className="text-xl font-800 text-red-500">{m.losses}</p>
                            <p className="text-[10px] text-navy-400 uppercase font-600">Défaites</p>
                          </div>
                          <div className="text-center">
                            <p className="text-xl font-800 text-primary-600">{m.win_rate}%</p>
                            <p className="text-[10px] text-navy-400 uppercase font-600">Taux victoire</p>
                          </div>
                          <div className="text-center">
                            <p className="text-xl font-800 text-amber-600">{m.avg_score?.toFixed(1) ?? '—'}</p>
                            <p className="text-[10px] text-navy-400 uppercase font-600">Score moy.</p>
                          </div>
                        </div>

                        {/* Win rate bar */}
                        <div className="mt-3">
                          <div className="flex justify-between text-[10px] text-navy-400 mb-1">
                            <span>Taux de victoire</span>
                            <span>{m.win_rate}%</span>
                          </div>
                          <div className="w-full bg-navy-200 rounded-full h-1.5">
                            <div
                              className="bg-primary-500 h-1.5 rounded-full transition-all"
                              style={{ width: `${Math.min(100, m.win_rate)}%` }}
                            />
                          </div>
                        </div>

                        {m.poomsae_avg > 0 && (
                          <div className="mt-2 flex items-center gap-2">
                            <span className="text-xs text-navy-500">Poomsae moy.:</span>
                            <span className="text-xs font-700 text-amber-700">{m.poomsae_avg?.toFixed(2)}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Competition scores summary */}
                {competitions.length > 0 && (
                  <div className="mt-6">
                    <h4 className="text-sm font-700 text-navy-700 mb-3 flex items-center gap-2">
                      <Medal size={14} className="text-amber-500" /> Résultats par compétition
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-navy-100">
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Compétition</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Type</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Date</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2 pr-4">Résultat</th>
                            <th className="text-left text-xs font-600 text-navy-400 pb-2">Rang</th>
                          </tr>
                        </thead>
                        <tbody>
                          {competitions.map(comp => {
                            const medal = getRankMedal(comp.rank_position);
                            return (
                              <tr key={comp.id} className="border-b border-navy-50 hover:bg-navy-50 transition-colors">
                                <td className="py-2.5 pr-4 font-600 text-navy-800 max-w-[180px] truncate">{comp.competition_name}</td>
                                <td className="py-2.5 pr-4">
                                  <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full border ${COMP_TYPE_COLORS[comp.competition_type] ?? 'bg-navy-50 text-navy-600 border-navy-200'}`}>
                                    {comp.competition_type}
                                  </span>
                                </td>
                                <td className="py-2.5 pr-4 text-navy-500 text-xs">{formatDate(comp.competition_date)}</td>
                                <td className="py-2.5 pr-4 text-navy-600 text-xs">{comp.result || '—'}</td>
                                <td className="py-2.5">
                                  {medal ? (
                                    <span className={`text-xs font-700 px-2 py-0.5 rounded-full border ${medal.bg}`}>
                                      {medal.emoji} {comp.rank_position}
                                    </span>
                                  ) : comp.rank_position ? (
                                    <span className="text-xs text-navy-500">{comp.rank_position}e</span>
                                  ) : <span className="text-navy-300">—</span>}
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
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
