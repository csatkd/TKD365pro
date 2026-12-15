'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Award, Users, Search, Trophy, Calendar, CheckCircle2, XCircle, Clock, AlertCircle, Star, TrendingUp, ChevronDown, Target, Dumbbell, ArrowUp, ArrowDown, User, MapPin, Shield, Loader2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface Athlete {
  id: string;
  name: string;
  license_no: string | null;
  club: string | null;
  ligue: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
}

interface BeltHistoryEntry {
  id: string;
  athlete_id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
  notes: string | null;
  created_at: string;
}

interface ExamCandidate {
  id: string;
  full_name: string;
  current_belt: string | null;
  exam_score: number | null;
  exam_grade: string | null;
  exam_decision: 'reçu' | 'ajourné' | 'absent' | null;
  result_notes: string | null;
  belt_promoted: boolean;
  result_published: boolean;
  session: {
    title: string;
    exam_date: string;
    target_belt_id: string;
    location: string | null;
  } | null;
}

interface AttendanceRecord {
  id: string;
  attended: boolean;
  performance: 'excellent' | 'bien' | 'moyen' | 'insuffisant' | null;
  coach_notes: string | null;
  created_at: string;
  session: {
    title: string;
    session_type: string;
    session_status: string;
    created_at: string;
  } | null;
}

interface LeaderboardEntry {
  id: string;
  athlete_name: string;
  competition_type: string;
  category_name: string;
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

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELT_ORDER = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];

const BELT_STYLES: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  'Blanche':  { bg: 'bg-slate-100',  text: 'text-slate-700',  border: 'border-slate-300',  dot: 'bg-slate-400' },
  'Jaune':    { bg: 'bg-yellow-100', text: 'text-yellow-700', border: 'border-yellow-300', dot: 'bg-yellow-400' },
  'Orange':   { bg: 'bg-orange-100', text: 'text-orange-700', border: 'border-orange-300', dot: 'bg-orange-500' },
  'Verte':    { bg: 'bg-green-100',  text: 'text-green-700',  border: 'border-green-300',  dot: 'bg-green-500' },
  'Bleue':    { bg: 'bg-blue-100',   text: 'text-blue-700',   border: 'border-blue-300',   dot: 'bg-blue-500' },
  'Rouge':    { bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-300',    dot: 'bg-red-500' },
  '1er Dan':  { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900' },
  '2e Dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900' },
  '3e Dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900' },
  '4e Dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900' },
  '5e Dan':   { bg: 'bg-slate-900',  text: 'text-yellow-300', border: 'border-yellow-500', dot: 'bg-yellow-400' },
  '6e Dan':   { bg: 'bg-slate-900',  text: 'text-yellow-300', border: 'border-yellow-500', dot: 'bg-yellow-400' },
};

const getBeltStyle = (belt: string) => BELT_STYLES[belt] ?? { bg: 'bg-navy-100', text: 'text-navy-700', border: 'border-navy-300', dot: 'bg-navy-400' };

function BeltBadge({ belt, size = 'sm' }: { belt: string; size?: 'xs' | 'sm' | 'md' }) {
  const s = getBeltStyle(belt);
  const px = size === 'xs' ? 'px-1.5 py-0.5 text-xs' : size === 'md' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-600 border ${px} ${s.bg} ${s.text} ${s.border}`}>
      <span className={`w-2 h-2 rounded-full ${s.dot}`} />
      {belt}
    </span>
  );
}

const DECISION_CONFIG = {
  reçu:    { label: 'Reçu',    bg: 'bg-green-50',  text: 'text-green-700',  border: 'border-green-200',  icon: CheckCircle2 },
  ajourné: { label: 'Ajourné', bg: 'bg-amber-50',  text: 'text-amber-700',  border: 'border-amber-200',  icon: AlertCircle },
  absent:  { label: 'Absent',  bg: 'bg-slate-50',  text: 'text-slate-600',  border: 'border-slate-200',  icon: XCircle },
};

const PERF_CONFIG = {
  excellent:   { label: 'Excellent',   color: 'text-green-600',  bg: 'bg-green-50',  bar: '#22c55e' },
  bien:        { label: 'Bien',        color: 'text-blue-600',   bg: 'bg-blue-50',   bar: '#3b82f6' },
  moyen:       { label: 'Moyen',       color: 'text-amber-600',  bg: 'bg-amber-50',  bar: '#f59e0b' },
  insuffisant: { label: 'Insuffisant', color: 'text-red-600',    bg: 'bg-red-50',    bar: '#ef4444' },
};

const COMP_TYPE_COLORS: Record<string, string> = {
  Kyorugi: '#f97316',
  Poomsae: '#8b5cf6',
  Casse:   '#06b6d4',
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteComprehensiveProfilePage() {
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['staff', 'federation', 'ligue', 'coach', 'admin']);
  const supabase = createClient();

  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [selectedAthlete, setSelectedAthlete] = useState<Athlete | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingAthletes, setLoadingAthletes] = useState(true);

  const [beltHistory, setBeltHistory] = useState<BeltHistoryEntry[]>([]);
  const [examResults, setExamResults] = useState<ExamCandidate[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [rankings, setRankings] = useState<LeaderboardEntry[]>([]);

  // Load athletes list
  useEffect(() => {
    async function loadAthletes() {
      setLoadingAthletes(true);
      const { data } = await supabase
        .from('athletes')
        .select('id, name, license_no, club, ligue, belt, status, age, gender, category')
        .order('name');
      setAthletes(data || []);
      setLoadingAthletes(false);
    }
    loadAthletes();
  }, []);

  const filteredAthletes = athletes.filter(a =>
    a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (a.license_no || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (a.club || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const loadAthleteData = useCallback(async (athlete: Athlete) => {
    setLoading(true);
    try {
      const [beltRes, examRes, attendRes, rankRes] = await Promise.all([
        // Belt history
        supabase
          .from('athlete_belt_history')
          .select('*')
          .eq('athlete_id', athlete.id)
          .order('exam_date', { ascending: true }),

        // Exam results via belt_exam_candidates (match by name since no direct athlete_id link in all cases)
        supabase
          .from('belt_exam_candidates')
          .select(`
            id, full_name, current_belt, exam_score, exam_grade, exam_decision,
            result_notes, belt_promoted, result_published,
            session:belt_exam_sessions(title, exam_date, target_belt_id, location)`)
          .or(`athlete_id.eq.${athlete.id},full_name.ilike.%${athlete.name}%`)
          .order('created_at', { ascending: false }),

        // Training attendance
        supabase
          .from('session_attendances')
          .select(`
            id, attended, performance, coach_notes, created_at,
            session:training_sessions(title, session_type, session_status, created_at)`)
          .eq('athlete_id', athlete.id)
          .order('created_at', { ascending: false })
          .limit(50),

        // Competition rankings
        supabase
          .from('historical_leaderboard')
          .select('*')
          .or(`athlete_id.eq.${athlete.id},athlete_name.ilike.%${athlete.name}%`)
          .order('rank_position', { ascending: true }),
      ]);

      setBeltHistory(beltRes.data || []);
      setExamResults((examRes.data || []) as unknown as ExamCandidate[]);
      setAttendance((attendRes.data || []) as unknown as AttendanceRecord[]);
      setRankings(rankRes.data || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  function selectAthlete(athlete: Athlete) {
    setSelectedAthlete(athlete);
    setSearchQuery(athlete.name);
    setShowDropdown(false);
    loadAthleteData(athlete);
  }

  // ── Computed stats ──────────────────────────────────────────────────────────

  const attendedCount = attendance.filter(a => a.attended).length;
  const totalSessions = attendance.length;
  const attendanceRate = totalSessions > 0 ? Math.round((attendedCount / totalSessions) * 100) : 0;

  const perfCounts = attendance.reduce<Record<string, number>>((acc, a) => {
    if (a.attended && a.performance) acc[a.performance] = (acc[a.performance] || 0) + 1;
    return acc;
  }, {});

  const examPassed = examResults.filter(e => e.exam_decision === 'reçu').length;
  const examTotal = examResults.filter(e => e.exam_decision !== null).length;

  const totalGold = rankings.reduce((s, r) => s + r.gold_medals, 0);
  const totalSilver = rankings.reduce((s, r) => s + r.silver_medals, 0);
  const totalBronze = rankings.reduce((s, r) => s + r.bronze_medals, 0);
  const totalPoints = rankings.reduce((s, r) => s + r.total_points, 0);

  const currentBeltIdx = selectedAthlete?.belt ? BELT_ORDER.indexOf(selectedAthlete.belt) : -1;

  // Attendance chart data (last 12 months)
  const attendanceChartData = (() => {
    const months: Record<string, { present: number; absent: number }> = {};
    attendance.forEach(a => {
      const d = new Date(a.created_at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!months[key]) months[key] = { present: 0, absent: 0 };
      if (a.attended) months[key].present++;
      else months[key].absent++;
    });
    return Object.entries(months)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([key, val]) => ({
        month: key.slice(5),
        ...val,
        rate: val.present + val.absent > 0 ? Math.round((val.present / (val.present + val.absent)) * 100) : 0,
      }));
  })();

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-96">
          <Loader2 className="animate-spin text-primary-500" size={32} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* ── Header ── */}
      <div className="bg-white border-b border-slate-200 px-6 py-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-xl font-700 text-navy-900 flex items-center gap-2">
                <div className="p-2 rounded-xl bg-primary-100">
                  <User size={18} className="text-primary-600" />
                </div>
                Profil Complet Athlète
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Historique ceintures · Timeline examens · Assiduité · Classements compétition
              </p>
            </div>

            {/* Athlete Selector */}
            <div className="relative w-full sm:w-96">
              <div className="flex items-center gap-2 px-3 py-2.5 bg-white border border-slate-200 rounded-xl shadow-sm">
                <Search size={15} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Rechercher un athlète (nom, licence, club)…"
                  value={searchQuery}
                  onChange={e => { setSearchQuery(e.target.value); setShowDropdown(true); }}
                  onFocus={() => setShowDropdown(true)}
                  className="flex-1 text-sm text-navy-800 placeholder-slate-400 bg-transparent outline-none"
                />
                <ChevronDown size={14} className="text-slate-400 shrink-0" />
              </div>
              {showDropdown && searchQuery.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 max-h-64 overflow-y-auto">
                  {loadingAthletes ? (
                    <div className="px-4 py-3 text-sm text-slate-500 flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" /> Chargement…
                    </div>
                  ) : filteredAthletes.length === 0 ? (
                    <div className="px-4 py-3 text-sm text-slate-500">Aucun athlète trouvé</div>
                  ) : (
                    filteredAthletes.slice(0, 20).map(a => (
                      <button
                        key={a.id}
                        onClick={() => selectAthlete(a)}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-600 text-navy-800">{a.name}</p>
                            <p className="text-xs text-slate-500">{a.license_no ?? '—'} · {a.club ?? '—'}</p>
                          </div>
                          {a.belt && <BeltBadge belt={a.belt} size="xs" />}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {!selectedAthlete ? (
          /* Empty state */
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="p-5 rounded-2xl bg-slate-100 mb-4">
              <Users size={36} className="text-slate-400" />
            </div>
            <h2 className="text-lg font-600 text-navy-800 mb-1">Sélectionnez un athlète</h2>
            <p className="text-sm text-slate-500 max-w-xs">
              Utilisez la barre de recherche ci-dessus pour afficher le profil complet d'un athlète.
            </p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="animate-spin text-primary-500" size={32} />
          </div>
        ) : (
          <div className="space-y-6">

            {/* ── Athlete Identity Card ── */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center text-white text-xl font-700 shrink-0">
                  {selectedAthlete.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h2 className="text-lg font-700 text-navy-900">{selectedAthlete.name}</h2>
                    {selectedAthlete.belt && <BeltBadge belt={selectedAthlete.belt} size="sm" />}
                    {selectedAthlete.status && (
                      <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${selectedAthlete.status === 'active' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>
                        {selectedAthlete.status === 'active' ? 'Actif' : selectedAthlete.status}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    {selectedAthlete.license_no && <span className="flex items-center gap-1"><Shield size={11} />{selectedAthlete.license_no}</span>}
                    {selectedAthlete.club && <span className="flex items-center gap-1"><MapPin size={11} />{selectedAthlete.club}</span>}
                    {selectedAthlete.ligue && <span>{selectedAthlete.ligue}</span>}
                    {selectedAthlete.age && <span>{selectedAthlete.age} ans</span>}
                    {selectedAthlete.category && <span>{selectedAthlete.category}</span>}
                  </div>
                </div>
                {/* KPI pills */}
                <div className="flex flex-wrap gap-3 shrink-0">
                  <div className="text-center px-4 py-2 bg-slate-50 rounded-xl border border-slate-200">
                    <p className="text-lg font-700 text-navy-800">{attendanceRate}%</p>
                    <p className="text-xs text-slate-500">Assiduité</p>
                  </div>
                  <div className="text-center px-4 py-2 bg-slate-50 rounded-xl border border-slate-200">
                    <p className="text-lg font-700 text-navy-800">{examPassed}/{examTotal}</p>
                    <p className="text-xs text-slate-500">Examens</p>
                  </div>
                  <div className="text-center px-4 py-2 bg-slate-50 rounded-xl border border-slate-200">
                    <p className="text-lg font-700 text-navy-800">{totalGold + totalSilver + totalBronze}</p>
                    <p className="text-xs text-slate-500">Médailles</p>
                  </div>
                </div>
              </div>
            </div>

            {/* ── 4-section grid ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* ── 1. Belt History ── */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-amber-100"><Award size={15} className="text-amber-600" /></div>
                    <h3 className="text-sm font-700 text-navy-800">Historique des Ceintures</h3>
                  </div>
                  <span className="text-xs text-slate-500">{beltHistory.length} passage{beltHistory.length !== 1 ? 's' : ''}</span>
                </div>

                <div className="p-5">
                  {/* Belt progression bar */}
                  <div className="mb-5">
                    <div className="flex items-center gap-1 flex-wrap">
                      {BELT_ORDER.map((belt, idx) => {
                        const achieved = currentBeltIdx >= idx;
                        const isCurrent = currentBeltIdx === idx;
                        const s = getBeltStyle(belt);
                        return (
                          <React.Fragment key={belt}>
                            <div className={`relative flex flex-col items-center gap-1 ${isCurrent ? 'scale-110' : ''} transition-transform`}>
                              <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${achieved ? `${s.dot} border-transparent` : 'bg-slate-100 border-slate-200'}`}>
                                {isCurrent && <Star size={10} className="text-white fill-white" />}
                              </div>
                              <span className={`text-[9px] font-500 ${achieved ? 'text-navy-700' : 'text-slate-400'} whitespace-nowrap`}>
                                {belt.replace('er ', '').replace('e ', '')}
                              </span>
                            </div>
                            {idx < BELT_ORDER.length - 1 && (
                              <div className={`flex-1 h-0.5 mb-4 min-w-[4px] ${idx < currentBeltIdx ? 'bg-primary-400' : 'bg-slate-200'}`} />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>

                  {/* History list */}
                  {beltHistory.length === 0 ? (
                    <div className="text-center py-6 text-sm text-slate-400">Aucun historique de ceinture enregistré</div>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {beltHistory.map((entry, idx) => {
                        const s = getBeltStyle(entry.belt);
                        return (
                          <div key={entry.id} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                            <div className={`w-3 h-3 rounded-full mt-1 shrink-0 ${s.dot}`} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <BeltBadge belt={entry.belt} size="xs" />
                                {entry.exam_date && (
                                  <span className="text-xs text-slate-500 flex items-center gap-1">
                                    <Calendar size={10} />
                                    {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(entry.exam_date))}
                                  </span>
                                )}
                              </div>
                              {entry.certified_by && (
                                <p className="text-xs text-slate-500 mt-0.5">Certifié par : {entry.certified_by}</p>
                              )}
                              {entry.notes && (
                                <p className="text-xs text-slate-400 mt-0.5 italic">{entry.notes}</p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* ── 2. Exam Results Timeline ── */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-blue-100"><Target size={15} className="text-blue-600" /></div>
                    <h3 className="text-sm font-700 text-navy-800">Timeline des Examens</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200 font-600">{examPassed} reçu{examPassed !== 1 ? 's' : ''}</span>
                    <span className="text-xs text-slate-500">{examTotal} total</span>
                  </div>
                </div>

                <div className="p-5">
                  {examResults.length === 0 ? (
                    <div className="text-center py-6 text-sm text-slate-400">Aucun résultat d'examen enregistré</div>
                  ) : (
                    <div className="relative space-y-3 max-h-72 overflow-y-auto pr-1">
                      {/* Vertical line */}
                      <div className="absolute left-[18px] top-0 bottom-0 w-px bg-slate-200" />
                      {examResults.map((exam) => {
                        const decision = exam.exam_decision;
                        const cfg = decision ? DECISION_CONFIG[decision] : null;
                        const Icon = cfg?.icon ?? Clock;
                        const sessionData = Array.isArray(exam.session) ? exam.session[0] : exam.session;
                        return (
                          <div key={exam.id} className="flex items-start gap-3 relative">
                            <div className={`w-9 h-9 rounded-full border-2 flex items-center justify-center shrink-0 z-10 ${cfg ? `${cfg.bg} ${cfg.border}` : 'bg-slate-50 border-slate-200'}`}>
                              <Icon size={14} className={cfg?.text ?? 'text-slate-400'} />
                            </div>
                            <div className={`flex-1 p-3 rounded-xl border ${cfg ? `${cfg.bg} ${cfg.border}` : 'bg-slate-50 border-slate-200'}`}>
                              <div className="flex items-start justify-between gap-2 flex-wrap">
                                <div>
                                  <p className="text-xs font-600 text-navy-800">{sessionData?.title ?? 'Examen'}</p>
                                  {sessionData?.exam_date && (
                                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                      <Calendar size={10} />
                                      {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(sessionData.exam_date))}
                                    </p>
                                  )}
                                  {sessionData?.location && (
                                    <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                                      <MapPin size={10} />{sessionData.location}
                                    </p>
                                  )}
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                  {cfg && (
                                    <span className={`text-xs font-600 px-2 py-0.5 rounded-full border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
                                      {cfg.label}
                                    </span>
                                  )}
                                  {exam.exam_score !== null && (
                                    <span className="text-xs font-700 text-navy-700">{exam.exam_score}/20</span>
                                  )}
                                  {exam.exam_grade && (
                                    <span className="text-xs text-slate-500">{exam.exam_grade}</span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                {exam.current_belt && <BeltBadge belt={exam.current_belt} size="xs" />}
                                {sessionData?.target_belt_id && (
                                  <>
                                    <span className="text-slate-300 text-xs">→</span>
                                    <BeltBadge belt={sessionData.target_belt_id} size="xs" />
                                  </>
                                )}
                                {exam.belt_promoted && (
                                  <span className="text-xs font-600 text-green-700 flex items-center gap-1">
                                    <TrendingUp size={10} /> Promu
                                  </span>
                                )}
                              </div>
                              {exam.result_notes && (
                                <p className="text-xs text-slate-500 mt-1.5 italic">{exam.result_notes}</p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* ── 3. Training Attendance ── */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-green-100"><Dumbbell size={15} className="text-green-600" /></div>
                    <h3 className="text-sm font-700 text-navy-800">Assiduité aux Entraînements</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-700 px-2 py-0.5 rounded-full border ${attendanceRate >= 80 ? 'bg-green-50 text-green-700 border-green-200' : attendanceRate >= 60 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                      {attendanceRate}%
                    </span>
                    <span className="text-xs text-slate-500">{attendedCount}/{totalSessions}</span>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  {/* Performance breakdown */}
                  {Object.keys(perfCounts).length > 0 && (
                    <div className="grid grid-cols-4 gap-2">
                      {(['excellent', 'bien', 'moyen', 'insuffisant'] as const).map(p => {
                        const cfg = PERF_CONFIG[p];
                        const count = perfCounts[p] || 0;
                        return (
                          <div key={p} className={`text-center p-2 rounded-xl border ${cfg.bg} border-slate-200`}>
                            <p className={`text-base font-700 ${cfg.color}`}>{count}</p>
                            <p className="text-[10px] text-slate-500">{cfg.label}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Monthly chart */}
                  {attendanceChartData.length > 0 ? (
                    <div className="h-32">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={attendanceChartData} barSize={12} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                          <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }}
                            formatter={(v: number, name: string) => [v, name === 'present' ? 'Présent' : 'Absent']}
                          />
                          <Bar dataKey="present" fill="#22c55e" radius={[3, 3, 0, 0]} name="present" />
                          <Bar dataKey="absent" fill="#fca5a5" radius={[3, 3, 0, 0]} name="absent" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : null}

                  {/* Recent sessions */}
                  {attendance.length === 0 ? (
                    <div className="text-center py-4 text-sm text-slate-400">Aucune donnée d'assiduité enregistrée</div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {attendance.slice(0, 15).map(a => {
                        const sessionData = Array.isArray(a.session) ? a.session[0] : a.session;
                        const perfCfg = a.performance ? PERF_CONFIG[a.performance] : null;
                        return (
                          <div key={a.id} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100">
                            <div className={`w-2 h-2 rounded-full shrink-0 ${a.attended ? 'bg-green-500' : 'bg-red-400'}`} />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-500 text-navy-700 truncate">{sessionData?.title ?? 'Séance'}</p>
                              <p className="text-[10px] text-slate-400">{sessionData?.session_type ?? ''} · {new Date(a.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}</p>
                            </div>
                            {a.attended && perfCfg && (
                              <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded-full ${perfCfg.bg} ${perfCfg.color}`}>
                                {perfCfg.label}
                              </span>
                            )}
                            {!a.attended && (
                              <span className="text-[10px] font-600 px-1.5 py-0.5 rounded-full bg-red-50 text-red-600">Absent</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* ── 4. Competition Rankings ── */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-yellow-100"><Trophy size={15} className="text-yellow-600" /></div>
                    <h3 className="text-sm font-700 text-navy-800">Classements Compétition</h3>
                  </div>
                  {rankings.length > 0 && (
                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1">🥇 {totalGold}</span>
                      <span className="flex items-center gap-1">🥈 {totalSilver}</span>
                      <span className="flex items-center gap-1">🥉 {totalBronze}</span>
                    </div>
                  )}
                </div>

                <div className="p-5">
                  {rankings.length === 0 ? (
                    <div className="text-center py-6 text-sm text-slate-400">Aucun classement enregistré</div>
                  ) : (
                    <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                      {rankings.map(r => {
                        const typeColor = COMP_TYPE_COLORS[r.competition_type] ?? '#64748b';
                        const rankDelta = r.rank_delta;
                        return (
                          <div key={r.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white transition-colors">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                {/* Rank badge */}
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-700 text-sm shrink-0 ${r.rank_position === 1 ? 'bg-yellow-100 text-yellow-700' : r.rank_position === 2 ? 'bg-slate-200 text-slate-700' : r.rank_position === 3 ? 'bg-orange-100 text-orange-700' : 'bg-navy-100 text-navy-700'}`}>
                                  #{r.rank_position}
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-700 text-navy-800">{r.category_name}</span>
                                    <span className="text-xs px-1.5 py-0.5 rounded-full font-600" style={{ backgroundColor: `${typeColor}15`, color: typeColor }}>
                                      {r.competition_type}
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-slate-500 mt-0.5">{r.age_group} · {r.weight_class ?? 'Toutes catégories'} · {r.season}</p>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span className="text-sm font-700 text-navy-800">{r.total_points} pts</span>
                                {rankDelta !== 0 && (
                                  <span className={`text-[10px] font-600 flex items-center gap-0.5 ${rankDelta < 0 ? 'text-green-600' : 'text-red-500'}`}>
                                    {rankDelta < 0 ? <ArrowUp size={9} /> : <ArrowDown size={9} />}
                                    {Math.abs(rankDelta)}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Stats row */}
                            <div className="flex items-center gap-3 mt-2.5 pt-2.5 border-t border-slate-200 flex-wrap">
                              <div className="flex items-center gap-1 text-[10px] text-slate-500">
                                <span className="font-600 text-navy-700">{r.total_competitions}</span> compét.
                              </div>
                              <div className="flex items-center gap-1 text-[10px] text-slate-500">
                                <span className="font-600 text-green-600">{r.wins}V</span>
                                <span className="text-slate-300">/</span>
                                <span className="font-600 text-red-500">{r.losses}D</span>
                              </div>
                              <div className="flex items-center gap-1 text-[10px] text-slate-500">
                                <span className="font-600 text-navy-700">{Number(r.win_rate).toFixed(0)}%</span> victoires
                              </div>
                              {(r.gold_medals > 0 || r.silver_medals > 0 || r.bronze_medals > 0) && (
                                <div className="flex items-center gap-1 text-[10px]">
                                  {r.gold_medals > 0 && <span>🥇{r.gold_medals}</span>}
                                  {r.silver_medals > 0 && <span>🥈{r.silver_medals}</span>}
                                  {r.bronze_medals > 0 && <span>🥉{r.bronze_medals}</span>}
                                </div>
                              )}
                              {r.last_competition_date && (
                                <div className="flex items-center gap-1 text-[10px] text-slate-400 ml-auto">
                                  <Calendar size={9} />
                                  {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(r.last_competition_date))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Summary totals */}
                  {rankings.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3">
                      <div className="text-center p-2 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-base font-700 text-navy-800">{totalPoints}</p>
                        <p className="text-[10px] text-slate-500">Points totaux</p>
                      </div>
                      <div className="text-center p-2 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-base font-700 text-navy-800">{rankings.reduce((s, r) => s + r.total_competitions, 0)}</p>
                        <p className="text-[10px] text-slate-500">Compétitions</p>
                      </div>
                      <div className="text-center p-2 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-base font-700 text-navy-800">{rankings.length > 0 ? `${Math.round(rankings.reduce((s, r) => s + Number(r.win_rate), 0) / rankings.length)}%` : '—'}</p>
                        <p className="text-[10px] text-slate-500">Moy. victoires</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Click outside to close dropdown */}
      {showDropdown && (
        <div className="fixed inset-0 z-40" onClick={() => setShowDropdown(false)} />
      )}
    </div>
  );
}
