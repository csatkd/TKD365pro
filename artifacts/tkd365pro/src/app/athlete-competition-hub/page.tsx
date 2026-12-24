'use client';
import React, { useEffect, useState, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import {
  Trophy, Calendar, CreditCard, Swords, Clock, MapPin, CheckCircle2,
  AlertCircle, XCircle, Medal, RefreshCw, ChevronDown, ChevronUp,
  User, Hash, Scale, Award, Star, Shield, Loader2, Info, Target,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string | null;
  club: string | null;
  belt: string | null;
  gender: string | null;
}

interface KyorugiRegistration {
  id: string;
  competition_id: string;
  competition_name?: string;
  athlete_name: string;
  athlete_license: string | null;
  weight_category: string | null;
  age_category: string | null;
  belt_grade: string | null;
  registration_status: 'pending' | 'approved' | 'rejected' | 'waitlisted';
  payment_status: 'en_attente' | 'payé' | 'exonéré';
  created_at: string;
  competitions?: { name: string; date_start: string | null; date_end: string | null; location: string | null; city: string | null; status: string | null } | null;
}

interface MatchSchedule {
  id: string;
  competition_id: string;
  round_name: string;
  match_number: number;
  tatami: number | null;
  scheduled_time: string | null;
  red_name: string | null;
  red_club: string | null;
  red_score: number;
  red_penalties: number;
  blue_name: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  win_method: string | null;
  match_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  competitions?: { name: string } | null;
  mySide?: 'red' | 'blue';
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

interface ParticipationFee {
  id: string;
  label: string;
  amount_due: number;
  amount_paid: number;
  payment_status: 'en_attente' | 'payé' | 'exonéré' | 'annulé';
  due_date: string | null;
  paid_date: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  fee_type: string;
}

type TabKey = 'registrations' | 'schedule' | 'results' | 'payments';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return d;
  }
}

function fmtDateTime(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return d;
  }
}

function fmtAmount(n: number): string {
  return formatCurrencyXOF(n);
}

const REG_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  pending:    { label: 'En attente',  color: 'text-amber-700 bg-amber-50 border-amber-200',  icon: <Clock size={12} /> },
  approved:   { label: 'Approuvée',   color: 'text-green-700 bg-green-50 border-green-200',  icon: <CheckCircle2 size={12} /> },
  rejected:   { label: 'Rejetée',     color: 'text-red-700 bg-red-50 border-red-200',        icon: <XCircle size={12} /> },
  waitlisted: { label: 'Liste d\'attente', color: 'text-blue-700 bg-blue-50 border-blue-200', icon: <Info size={12} /> },
};

const PAY_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700 bg-amber-50 border-amber-200',  icon: <AlertCircle size={12} /> },
  'payé':     { label: 'Payé',       color: 'text-green-700 bg-green-50 border-green-200',  icon: <CheckCircle2 size={12} /> },
  exonéré:    { label: 'Exonéré',    color: 'text-violet-700 bg-violet-50 border-violet-200', icon: <Shield size={12} /> },
  annulé:     { label: 'Annulé',     color: 'text-slate-600 bg-slate-50 border-slate-200',  icon: <XCircle size={12} /> },
};

const MATCH_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  scheduled:   { label: 'Programmé',   color: 'text-blue-700 bg-blue-50 border-blue-200' },
  in_progress: { label: 'En cours',    color: 'text-orange-700 bg-orange-50 border-orange-200' },
  completed:   { label: 'Terminé',     color: 'text-green-700 bg-green-50 border-green-200' },
  cancelled:   { label: 'Annulé',      color: 'text-slate-600 bg-slate-50 border-slate-200' },
};

const MEDAL_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  gold:   { label: 'Or',     color: 'text-amber-600',  bg: 'bg-amber-50 border-amber-200' },
  silver: { label: 'Argent', color: 'text-slate-500',  bg: 'bg-slate-50 border-slate-200' },
  bronze: { label: 'Bronze', color: 'text-amber-700',  bg: 'bg-orange-50 border-orange-200' },
};

function StatusBadge({ config }: { config: { label: string; color: string; icon?: React.ReactNode } }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${config.color}`}>
      {config.icon}
      {config.label}
    </span>
  );
}

function RankBadge({ rank, medal }: { rank: number; medal: string | null }) {
  if (medal && MEDAL_CONFIG[medal]) {
    const m = MEDAL_CONFIG[medal];
    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${m.bg} ${m.color}`}>
        <Medal size={12} />
        {m.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-navy-50 text-navy-600 border border-navy-200">
      <Hash size={11} />
      {rank}e place
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteCompetitionHubPage() {
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'federation', 'ligue']);
  const { profile } = useAuth();
  const supabase = createClient();

  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [registrations, setRegistrations] = useState<KyorugiRegistration[]>([]);
  const [matches, setMatches] = useState<MatchSchedule[]>([]);
  const [results, setResults] = useState<CompetitionResult[]>([]);
  const [fees, setFees] = useState<ParticipationFee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('registrations');
  const [expandedReg, setExpandedReg] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Resolve athlete profile
      let athleteData: AthleteProfile | null = null;
      if (profile?.tkdCode) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,gender').eq('license_no', profile.tkdCode).maybeSingle();
        if (data) athleteData = data;
      }
      if (!athleteData && profile?.fullName) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,gender').ilike('name', `%${profile.fullName}%`).limit(1).maybeSingle();
        if (data) athleteData = data;
      }
      setAthlete(athleteData);

      if (!athleteData) {
        setLoading(false);
        return;
      }

      // Fetch registrations with competition info
      const { data: regsData } = await supabase
        .from('kyorugi_registrations')
        .select('id,competition_id,athlete_name,athlete_license,weight_category,age_category,belt_grade,registration_status,payment_status,created_at,competitions(name,date_start,date_end,location,city,status)')
        .eq('athlete_id', athleteData.id)
        .order('created_at', { ascending: false });
      setRegistrations((regsData as unknown as KyorugiRegistration[]) ?? []);

      // Fetch matches where athlete is red or blue
      const [redMatchesResult, blueMatchesResult] = await Promise.all([
        supabase.from('kyorugi_matches').select('id,competition_id,round_name,match_number,tatami,scheduled_time,red_name,red_club,red_score,red_penalties,blue_name,blue_club,blue_score,blue_penalties,winner_side,win_method,match_status,competitions!kyorugi_matches_competition_id_fkey(name)').eq('red_athlete_id', athleteData.id).order('scheduled_time', { ascending: true }),
        supabase.from('kyorugi_matches').select('id,competition_id,round_name,match_number,tatami,scheduled_time,red_name,red_club,red_score,red_penalties,blue_name,blue_club,blue_score,blue_penalties,winner_side,win_method,match_status,competitions!kyorugi_matches_competition_id_fkey(name)').eq('blue_athlete_id', athleteData.id).order('scheduled_time', { ascending: true }),
      ]);
      const redMatches = redMatchesResult.data;
      const blueMatches = blueMatchesResult.data;
      const allMatches: MatchSchedule[] = [
        ...((redMatches ?? []) as unknown as MatchSchedule[]).map((m) => ({ ...m, mySide: 'red' as const })),
        ...((blueMatches ?? []) as unknown as MatchSchedule[]).map((m) => ({ ...m, mySide: 'blue' as const })),
      ].sort((a, b) => {
        if (!a.scheduled_time) return 1;
        if (!b.scheduled_time) return -1;
        return new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime();
      });
      setMatches(allMatches);

      // Fetch competition final results
      const { data: resultsData } = await supabase
        .from('competition_final_results')
        .select('id,competition_id,category_name,event_type,athlete_name,athlete_club,final_rank,medal,total_score,ranking_points_awarded,created_at,competitions(name,date_start)')
        .eq('athlete_id', profile?.id ?? '')
        .order('created_at', { ascending: false });
      setResults((resultsData as unknown as CompetitionResult[]) ?? []);

      // Fetch participation fees
      const { data: feesData } = await supabase
        .from('participation_fees')
        .select('id,label,amount_due,amount_paid,payment_status,due_date,paid_date,payment_method,receipt_number,fee_type')
        .eq('athlete_id', athleteData.id)
        .order('created_at', { ascending: false });
      setFees((feesData as ParticipationFee[]) ?? []);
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
            <span className="text-sm font-medium">Chargement de votre espace compétition…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // KPIs
  const totalRegs = registrations.length;
  const approvedRegs = registrations.filter((r) => r.registration_status === 'approved').length;
  const pendingPayments = fees.filter((f) => f.payment_status === 'en_attente').length;
  const totalAmountDue = fees.reduce((s, f) => s + (f.amount_due - f.amount_paid), 0);
  const upcomingMatches = matches.filter((m) => m.match_status === 'scheduled' || m.match_status === 'in_progress').length;
  const totalMedals = results.filter((r) => r.medal).length;

  const tabs: { key: TabKey; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'registrations', label: 'Inscriptions', icon: <Trophy size={15} />, count: totalRegs },
    { key: 'schedule',      label: 'Programme',    icon: <Calendar size={15} />, count: matches.length },
    { key: 'results',       label: 'Résultats',    icon: <Award size={15} />, count: results.length },
    { key: 'payments',      label: 'Paiements',    icon: <CreditCard size={15} />, count: fees.length },
  ];

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <div className="flex-1 max-w-5xl mx-auto w-full px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Swords className="w-6 h-6 text-primary-600" />
              Mon Espace Compétition
            </h1>
            {athlete ? (
              <p className="text-sm text-navy-500 mt-1 flex items-center gap-2">
                <User size={13} />
                <span className="font-medium text-navy-700">{athlete.name}</span>
                {athlete.license_no && <span className="text-navy-400">· Licence {athlete.license_no}</span>}
                {athlete.club && <span className="text-navy-400">· {athlete.club}</span>}
              </p>
            ) : (
              <p className="text-sm text-amber-600 mt-1 flex items-center gap-1.5">
                <AlertCircle size={13} />
                Profil athlète non trouvé — certaines données peuvent être limitées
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

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Inscriptions', value: totalRegs, sub: `${approvedRegs} approuvée${approvedRegs !== 1 ? 's' : ''}`, icon: <Trophy size={18} className="text-primary-500" />, bg: 'bg-primary-50', border: 'border-primary-100' },
            { label: 'Matchs à venir', value: upcomingMatches, sub: `${matches.length} total`, icon: <Swords size={18} className="text-orange-500" />, bg: 'bg-orange-50', border: 'border-orange-100' },
            { label: 'Médailles', value: totalMedals, sub: `${results.length} résultat${results.length !== 1 ? 's' : ''}`, icon: <Medal size={18} className="text-amber-500" />, bg: 'bg-amber-50', border: 'border-amber-100' },
            { label: 'Paiements en attente', value: pendingPayments, sub: totalAmountDue > 0 ? fmtAmount(totalAmountDue) : 'À jour', icon: <CreditCard size={18} className={pendingPayments > 0 ? 'text-red-500' : 'text-green-500'} />, bg: pendingPayments > 0 ? 'bg-red-50' : 'bg-green-50', border: pendingPayments > 0 ? 'border-red-100' : 'border-green-100' },
          ].map((kpi) => (
            <div key={kpi.label} className={`rounded-xl border p-4 ${kpi.bg} ${kpi.border} flex flex-col gap-1`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-navy-500">{kpi.label}</span>
                {kpi.icon}
              </div>
              <span className="text-2xl font-bold text-navy-900">{kpi.value}</span>
              <span className="text-xs text-navy-400">{kpi.sub}</span>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-semibold whitespace-nowrap transition-colors border-b-2 ${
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
              </button>
            ))}
          </div>

          <div className="p-5">
            {/* ── REGISTRATIONS TAB ── */}
            {activeTab === 'registrations' && (
              <div className="space-y-3">
                {registrations.length === 0 ? (
                  <EmptyState icon={<Trophy size={32} />} title="Aucune inscription" desc="Vous n'êtes inscrit à aucune compétition pour le moment." />
                ) : (
                  registrations.map((reg) => {
                    const comp = reg.competitions;
                    const regCfg = REG_STATUS_CONFIG[reg.registration_status] ?? REG_STATUS_CONFIG.pending;
                    const payCfg = PAY_STATUS_CONFIG[reg.payment_status] ?? PAY_STATUS_CONFIG.en_attente;
                    const isOpen = expandedReg === reg.id;
                    return (
                      <div key={reg.id} className="border border-navy-100 rounded-xl overflow-hidden">
                        <button
                          className="w-full flex items-center justify-between gap-3 p-4 hover:bg-navy-50 transition-colors text-left"
                          onClick={() => setExpandedReg(isOpen ? null : reg.id)}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-primary-50 border border-primary-100 flex items-center justify-center flex-shrink-0">
                              <Swords size={16} className="text-primary-600" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-navy-900 text-sm truncate">
                                {comp?.name ?? 'Compétition'}
                              </p>
                              <p className="text-xs text-navy-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                {comp?.date_start && <span className="flex items-center gap-1"><Calendar size={11} />{fmtDate(comp.date_start)}</span>}
                                {(comp?.city || comp?.location) && <span className="flex items-center gap-1"><MapPin size={11} />{comp?.city ?? comp?.location}</span>}
                                {reg.weight_category && <span className="flex items-center gap-1"><Scale size={11} />{reg.weight_category}</span>}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <StatusBadge config={regCfg} />
                            <StatusBadge config={payCfg} />
                            {isOpen ? <ChevronUp size={15} className="text-navy-400" /> : <ChevronDown size={15} className="text-navy-400" />}
                          </div>
                        </button>
                        {isOpen && (
                          <div className="border-t border-navy-100 bg-navy-50/50 px-4 py-3 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                            <InfoCell label="Athlète" value={reg.athlete_name} />
                            <InfoCell label="Licence" value={reg.athlete_license ?? '—'} />
                            <InfoCell label="Catégorie poids" value={reg.weight_category ?? '—'} />
                            <InfoCell label="Catégorie âge" value={reg.age_category ?? '—'} />
                            <InfoCell label="Grade ceinture" value={reg.belt_grade ?? '—'} />
                            <InfoCell label="Inscrit le" value={fmtDate(reg.created_at)} />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ── SCHEDULE TAB ── */}
            {activeTab === 'schedule' && (
              <div className="space-y-3">
                {matches.length === 0 ? (
                  <EmptyState icon={<Calendar size={32} />} title="Aucun match programmé" desc="Vos matchs apparaîtront ici une fois les tableaux générés." />
                ) : (
                  matches.map((match) => {
                    const isMine = (side: 'red' | 'blue') => match.mySide === side;
                    const statusCfg = MATCH_STATUS_CONFIG[match.match_status] ?? MATCH_STATUS_CONFIG.scheduled;
                    const isWinner = match.winner_side === match.mySide;
                    const isLoser = match.winner_side && match.winner_side !== match.mySide && match.winner_side !== 'draw';
                    const isDraw = match.winner_side === 'draw';

                    return (
                      <div key={match.id} className={`border rounded-xl p-4 ${
                        match.match_status === 'in_progress' ? 'border-orange-300 bg-orange-50/40' : isWinner ?'border-green-200 bg-green-50/30': isLoser ?'border-red-100 bg-red-50/20': 'border-navy-100 bg-white'
                      }`}>
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-2">
                              <span className="text-xs font-bold text-navy-600 bg-navy-100 px-2 py-0.5 rounded">
                                {match.competitions?.name ?? 'Compétition'}
                              </span>
                              <span className="text-xs text-navy-500">{match.round_name} · Match #{match.match_number}</span>
                              {match.tatami && <span className="text-xs text-navy-400">Tatami {match.tatami}</span>}
                            </div>

                            {/* VS Row */}
                            <div className="flex items-center gap-3">
                              {/* Red side */}
                              <div className={`flex-1 rounded-lg px-3 py-2 text-center ${isMine('red') ? 'bg-red-100 border border-red-200' : 'bg-navy-50 border border-navy-100'}`}>
                                <p className={`text-xs font-bold truncate ${isMine('red') ? 'text-red-700' : 'text-navy-700'}`}>
                                  {match.red_name ?? '—'}
                                  {isMine('red') && <span className="ml-1 text-red-500">(Moi)</span>}
                                </p>
                                <p className="text-[10px] text-navy-400 truncate">{match.red_club ?? ''}</p>
                                {match.match_status === 'completed' && (
                                  <p className="text-lg font-bold text-navy-900 mt-1">{match.red_score}</p>
                                )}
                              </div>

                              <div className="flex flex-col items-center gap-0.5">
                                <span className="text-xs font-black text-navy-400">VS</span>
                                {match.match_status === 'completed' && match.winner_side && (
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    isWinner ? 'bg-green-100 text-green-700' : isLoser ?'bg-red-100 text-red-700': 'bg-navy-100 text-navy-600'
                                  }`}>
                                    {isWinner ? 'Victoire' : isLoser ? 'Défaite' : isDraw ? 'Nul' : ''}
                                  </span>
                                )}
                              </div>

                              {/* Blue side */}
                              <div className={`flex-1 rounded-lg px-3 py-2 text-center ${isMine('blue') ? 'bg-blue-100 border border-blue-200' : 'bg-navy-50 border border-navy-100'}`}>
                                <p className={`text-xs font-bold truncate ${isMine('blue') ? 'text-blue-700' : 'text-navy-700'}`}>
                                  {match.blue_name ?? '—'}
                                  {isMine('blue') && <span className="ml-1 text-blue-500">(Moi)</span>}
                                </p>
                                <p className="text-[10px] text-navy-400 truncate">{match.blue_club ?? ''}</p>
                                {match.match_status === 'completed' && (
                                  <p className="text-lg font-bold text-navy-900 mt-1">{match.blue_score}</p>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                            <StatusBadge config={statusCfg} />
                            {match.scheduled_time && (
                              <span className="text-xs text-navy-400 flex items-center gap-1">
                                <Clock size={11} />
                                {fmtDateTime(match.scheduled_time)}
                              </span>
                            )}
                            {match.win_method && match.win_method !== '' && (
                              <span className="text-[10px] text-navy-400 bg-navy-50 px-1.5 py-0.5 rounded border border-navy-100">
                                {match.win_method.toUpperCase()}
                              </span>
                            )}
                          </div>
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
                  <EmptyState icon={<Award size={32} />} title="Aucun résultat" desc="Vos résultats de compétition apparaîtront ici après publication." />
                ) : (
                  results.map((res) => (
                    <div key={res.id} className={`border rounded-xl p-4 flex items-center gap-4 ${
                      res.medal === 'gold' ? 'border-amber-200 bg-amber-50/40' :
                      res.medal === 'silver' ? 'border-slate-200 bg-slate-50/40' :
                      res.medal === 'bronze'? 'border-orange-200 bg-orange-50/30' : 'border-navy-100 bg-white'
                    }`}>
                      <div className="flex-shrink-0">
                        <RankBadge rank={res.final_rank} medal={res.medal} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-navy-900 text-sm truncate">
                          {res.competitions?.name ?? 'Compétition'}
                        </p>
                        <p className="text-xs text-navy-500 mt-0.5 flex items-center gap-2 flex-wrap">
                          <span className="flex items-center gap-1"><Target size={11} />{res.category_name}</span>
                          <span className="text-navy-300">·</span>
                          <span>{res.event_type}</span>
                          {res.competitions?.date_start && (
                            <>
                              <span className="text-navy-300">·</span>
                              <span className="flex items-center gap-1"><Calendar size={11} />{fmtDate(res.competitions.date_start)}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        {res.total_score !== null && (
                          <span className="text-sm font-bold text-navy-700">{res.total_score} pts</span>
                        )}
                        {res.ranking_points_awarded > 0 && (
                          <span className="text-xs text-primary-600 font-semibold flex items-center gap-1">
                            <Star size={11} />
                            +{res.ranking_points_awarded} pts classement
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── PAYMENTS TAB ── */}
            {activeTab === 'payments' && (
              <div className="space-y-3">
                {fees.length === 0 ? (
                  <EmptyState icon={<CreditCard size={32} />} title="Aucun frais enregistré" desc="Vos frais de participation apparaîtront ici." />
                ) : (
                  <>
                    {/* Summary */}
                    <div className="grid grid-cols-3 gap-3 mb-4">
                      {[
                        { label: 'Total dû', value: fmtAmount(fees.reduce((s, f) => s + f.amount_due, 0)), color: 'text-navy-900' },
                        { label: 'Total payé', value: fmtAmount(fees.reduce((s, f) => s + f.amount_paid, 0)), color: 'text-green-700' },
                        { label: 'Solde restant', value: fmtAmount(fees.reduce((s, f) => s + (f.amount_due - f.amount_paid), 0)), color: fees.some((f) => f.payment_status === 'en_attente') ? 'text-red-700' : 'text-green-700' },
                      ].map((s) => (
                        <div key={s.label} className="bg-navy-50 border border-navy-100 rounded-xl p-3 text-center">
                          <p className="text-xs text-navy-500 mb-1">{s.label}</p>
                          <p className={`text-sm font-bold ${s.color}`}>{s.value}</p>
                        </div>
                      ))}
                    </div>

                    {fees.map((fee) => {
                      const payCfg = PAY_STATUS_CONFIG[fee.payment_status] ?? PAY_STATUS_CONFIG.en_attente;
                      return (
                        <div key={fee.id} className="border border-navy-100 rounded-xl p-4 flex items-center gap-4 bg-white">
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            fee.payment_status === 'payé' ? 'bg-green-50 border border-green-100' :
                            fee.payment_status === 'en_attente'? 'bg-amber-50 border border-amber-100' : 'bg-navy-50 border border-navy-100'
                          }`}>
                            <CreditCard size={16} className={
                              fee.payment_status === 'payé' ? 'text-green-600' :
                              fee.payment_status === 'en_attente'? 'text-amber-600' : 'text-navy-400'
                            } />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-navy-900 text-sm truncate">{fee.label}</p>
                            <p className="text-xs text-navy-400 mt-0.5 flex items-center gap-2 flex-wrap">
                              {fee.due_date && <span className="flex items-center gap-1"><Calendar size={11} />Échéance {fmtDate(fee.due_date)}</span>}
                              {fee.paid_date && <span className="flex items-center gap-1"><CheckCircle2 size={11} className="text-green-500" />Payé le {fmtDate(fee.paid_date)}</span>}
                              {fee.payment_method && <span>{fee.payment_method}</span>}
                              {fee.receipt_number && <span>Reçu #{fee.receipt_number}</span>}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                            <StatusBadge config={payCfg} />
                            <span className="text-sm font-bold text-navy-900">{fmtAmount(fee.amount_due)}</span>
                            {fee.amount_paid > 0 && fee.amount_paid < fee.amount_due && (
                              <span className="text-xs text-green-600">Payé: {fmtAmount(fee.amount_paid)}</span>
                            )}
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

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
      <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center text-navy-300">
        {icon}
      </div>
      <p className="font-semibold text-navy-700">{title}</p>
      <p className="text-sm text-navy-400 max-w-xs">{desc}</p>
    </div>
  );
}

// ─── Info Cell ────────────────────────────────────────────────────────────────

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-navy-400 font-medium mb-0.5">{label}</p>
      <p className="text-navy-800 font-semibold">{value}</p>
    </div>
  );
}
