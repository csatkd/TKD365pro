'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import TopBar from '@/components/TopBar';
import { Award, Users, Trophy, Building2, UserCheck, TrendingUp, RefreshCw, Activity, CheckCircle, BarChart2, AlertCircle, Zap } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie } from 'recharts';
import Icon from '@/components/ui/AppIcon';



// ─── Types ────────────────────────────────────────────────────────────────────

interface ExamPassRate {
  grade: string;
  total_candidates: number;
  passed: number;
  failed: number;
  absent: number;
  pass_rate: number;
}

interface CompetitionParticipant {
  competition_id: string;
  competition_name: string;
  discipline: string;
  status: string;
  start_date: string;
  total_participants: number;
  capacity: number;
}

interface BeltFunnelItem {
  belt: string;
  belt_rank: number;
  athlete_count: number;
}

interface ClubActivity {
  club_id: string;
  club_name: string;
  ligue: string;
  status: string;
  athlete_count: number;
  audit_actions_30d: number;
  exam_candidates_90d: number;
  competition_entries_90d: number;
}

interface StaffWorkload {
  user_id: string;
  user_name: string;
  user_role: string;
  total_actions: number;
  actions_7d: number;
  actions_30d: number;
  approvals: number;
  creations: number;
  updates: number;
  rejections: number;
  last_action_at: string;
  error_count: number;
}

interface FederationSummary {
  total_athletes: number;
  active_clubs: number;
  upcoming_competitions: number;
  exams_passed_30d: number;
  exams_total_30d: number;
  audit_actions_24h: number;
  active_staff_24h: number;
}

// ─── Colour helpers ───────────────────────────────────────────────────────────

const BELT_COLORS: Record<string, string> = {
  'blanche': '#f8fafc',
  'jaune': '#fef08a',
  'orange': '#fed7aa',
  'verte': '#86efac',
  'bleue': '#60a5fa',
  'rouge': '#f87171',
  '1dan': '#1e293b',
  '2dan': '#0f172a',
  '3dan': '#020617',
  '4dan': '#000000',
  '5dan': '#000000',
  '6dan': '#000000',
};

const BELT_LABELS: Record<string, string> = {
  'blanche': 'Blanche',
  'jaune': 'Jaune',
  'orange': 'Orange',
  'verte': 'Verte',
  'bleue': 'Bleue',
  'rouge': 'Rouge',
  '1dan': '1er Dan',
  '2dan': '2ème Dan',
  '3dan': '3ème Dan',
  '4dan': '4ème Dan',
  '5dan': '5ème Dan',
  '6dan': '6ème Dan',
};

const DISCIPLINE_COLORS: Record<string, string> = {
  Kyorugi: '#ef4444',
  Poomsae: '#3b82f6',
  Cassé: '#8b5cf6',
};

const ROLE_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

// ─── KPI Card ─────────────────────────────────────────────────────────────────

interface KpiCardProps {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  color: string;
  bg: string;
}

function KpiCard({ icon: Icon, label, value, sub, color, bg }: KpiCardProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`${bg} p-3 rounded-lg flex-shrink-0`}>
        <Icon className={`w-5 h-5 ${color}`} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-500 font-medium uppercase tracking-wide truncate">{label}</p>
        <p className="text-2xl font-bold text-gray-900 mt-0.5">{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Section Header ───────────────────────────────────────────────────────────

function SectionHeader({ icon: Icon, title, color }: { icon: React.ElementType; title: string; color: string }) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <Icon className={`w-5 h-5 ${color}`} />
      <h2 className="text-base font-semibold text-gray-800">{title}</h2>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationMetricsDashboard() {
  const { profile } = useAuth();

  const [summary, setSummary] = useState<FederationSummary | null>(null);
  const [examRates, setExamRates] = useState<ExamPassRate[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionParticipant[]>([]);
  const [beltFunnel, setBeltFunnel] = useState<BeltFunnelItem[]>([]);
  const [clubActivity, setClubActivity] = useState<ClubActivity[]>([]);
  const [staffWorkload, setStaffWorkload] = useState<StaffWorkload[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const fetchAll = useCallback(async () => {
    const supabase = createClient();
    setRefreshing(true);
    try {
      const [summaryRes, examRes, compRes, beltRes, clubRes, staffRes] = await Promise.all([
        supabase.from('v_federation_metrics_summary').select('*').single(),
        supabase.from('v_exam_pass_rates_by_grade').select('*').limit(15),
        supabase.from('v_competition_participant_counts').select('*').limit(20),
        supabase.from('v_belt_progression_funnel').select('*'),
        supabase.from('v_club_activity_metrics').select('*').limit(10),
        supabase.from('v_staff_workload_audit').select('*').limit(12),
      ]);

      if (summaryRes.data) setSummary(summaryRes.data);
      if (examRes.data) setExamRates(examRes.data);
      if (compRes.data) setCompetitions(compRes.data);
      if (beltRes.data) setBeltFunnel(beltRes.data.filter((b) => b.athlete_count > 0));
      if (clubRes.data) setClubActivity(clubRes.data);
      if (staffRes.data) setStaffWorkload(staffRes.data);
      setLastRefresh(new Date());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    // Auto-refresh every 60 seconds
    const interval = setInterval(fetchAll, 60_000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  // ─── Derived data ──────────────────────────────────────────────────────────

  const globalPassRate = summary
    ? summary.exams_total_30d > 0
      ? Math.round((summary.exams_passed_30d / summary.exams_total_30d) * 100)
      : 0
    : null;

  const totalParticipants = competitions.reduce((s, c) => s + (c.total_participants || 0), 0);

  const disciplineBreakdown = competitions.reduce<Record<string, number>>((acc, c) => {
    acc[c.discipline] = (acc[c.discipline] || 0) + c.total_participants;
    return acc;
  }, {});
  const disciplinePieData = Object.entries(disciplineBreakdown).map(([name, value]) => ({ name, value }));

  const topExamGrades = [...examRates].sort((a, b) => b.total_candidates - a.total_candidates).slice(0, 8);

  const topClubs = [...clubActivity].sort((a, b) => b.athlete_count - a.athlete_count).slice(0, 8);

  const topStaff = [...staffWorkload].sort((a, b) => b.actions_30d - a.actions_30d).slice(0, 8);

  // ─── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-gray-500">Chargement des métriques…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <BarChart2 className="w-6 h-6 text-indigo-600" />
              Métriques Fédération — Temps Réel
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Alimenté par les audit trails · Dernière mise à jour :{' '}
              {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
          </div>
          <button
            onClick={fetchAll}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Summary Row ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
          <KpiCard icon={Users} label="Athlètes" value={summary?.total_athletes ?? '—'} color="text-blue-600" bg="bg-blue-50" />
          <KpiCard icon={Building2} label="Clubs actifs" value={summary?.active_clubs ?? '—'} color="text-emerald-600" bg="bg-emerald-50" />
          <KpiCard icon={Trophy} label="Compétitions" value={summary?.upcoming_competitions ?? '—'} sub="à venir / en cours" color="text-amber-600" bg="bg-amber-50" />
          <KpiCard icon={Award} label="Taux réussite" value={globalPassRate !== null ? `${globalPassRate}%` : '—'} sub="examens 30j" color="text-indigo-600" bg="bg-indigo-50" />
          <KpiCard icon={CheckCircle} label="Reçus 30j" value={summary?.exams_passed_30d ?? '—'} color="text-green-600" bg="bg-green-50" />
          <KpiCard icon={Activity} label="Actions 24h" value={summary?.audit_actions_24h ?? '—'} sub="audit trail" color="text-rose-600" bg="bg-rose-50" />
          <KpiCard icon={UserCheck} label="Staff actif" value={summary?.active_staff_24h ?? '—'} sub="dernières 24h" color="text-violet-600" bg="bg-violet-50" />
        </div>

        {/* ── Row 1: Exam Pass Rates + Competition Participants ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Exam pass rates by grade */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
            <SectionHeader icon={Award} title="Taux de réussite aux examens par grade" color="text-indigo-600" />
            {topExamGrades.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                <AlertCircle className="w-8 h-8" />
                <p className="text-sm">Aucune donnée d'examen disponible</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={topExamGrades} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                  <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="grade" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value: number, name: string) => {
                      if (name === 'pass_rate') return [`${value}%`, 'Taux réussite'];
                      return [value, name];
                    }}
                    contentStyle={{ fontSize: 12 }}
                  />
                  <Bar dataKey="pass_rate" name="pass_rate" radius={[0, 4, 4, 0]}>
                    {topExamGrades.map((entry, i) => (
                      <Cell
                        key={i}
                        fill={entry.pass_rate >= 75 ? '#22c55e' : entry.pass_rate >= 50 ? '#f59e0b' : '#ef4444'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            {/* Legend */}
            <div className="flex items-center gap-4 mt-3 text-xs text-gray-500">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-green-500 inline-block" />≥ 75%</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-500 inline-block" />50–74%</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block" />&lt; 50%</span>
            </div>
          </div>

          {/* Competition participants */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
            <SectionHeader icon={Trophy} title="Participants aux compétitions" color="text-amber-600" />
            <div className="flex items-center gap-6 mb-4">
              <div>
                <p className="text-3xl font-bold text-gray-900">{totalParticipants.toLocaleString('fr-FR')}</p>
                <p className="text-xs text-gray-400">total participants (6 mois)</p>
              </div>
              {disciplinePieData.length > 0 && (
                <ResponsiveContainer width={120} height={100}>
                  <PieChart>
                    <Pie data={disciplinePieData} dataKey="value" cx="50%" cy="50%" outerRadius={40} innerRadius={20}>
                      {disciplinePieData.map((entry, i) => (
                        <Cell key={i} fill={DISCIPLINE_COLORS[entry.name] || '#94a3b8'} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
              <div className="flex flex-col gap-1 text-xs">
                {disciplinePieData.map((d, i) => (
                  <span key={i} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: DISCIPLINE_COLORS[d.name] || '#94a3b8' }} />
                    <span className="text-gray-600">{d.name === 'Cassé' ? 'Casse' : d.name}: <strong>{d.value}</strong></span>
                  </span>
                ))}
              </div>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {competitions.slice(0, 8).map((c) => (
                <div key={c.competition_id} className="flex items-center justify-between text-sm py-1.5 border-b border-gray-50 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-800 truncate">{c.competition_name}</p>
                    <p className="text-xs text-gray-400">{c.discipline} · {c.status}</p>
                  </div>
                  <div className="text-right ml-3 flex-shrink-0">
                    <p className="font-bold text-gray-900">{c.total_participants}</p>
                    {c.capacity > 0 && (
                      <p className="text-xs text-gray-400">/ {c.capacity}</p>
                    )}
                  </div>
                </div>
              ))}
              {competitions.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-6">Aucune compétition récente</p>
              )}
            </div>
          </div>
        </div>

        {/* ── Row 2: Belt Funnel + Club Activity ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Belt progression funnel */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
            <SectionHeader icon={TrendingUp} title="Entonnoir de progression de ceinture" color="text-blue-600" />
            {beltFunnel.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                <AlertCircle className="w-8 h-8" />
                <p className="text-sm">Aucune donnée de ceinture disponible</p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {beltFunnel.map((b) => {
                  const maxCount = Math.max(...beltFunnel.map((x) => x.athlete_count), 1);
                  const pct = Math.round((b.athlete_count / maxCount) * 100);
                  const bg = BELT_COLORS[b.belt] || '#e2e8f0';
                  const isDark = b.belt.includes('dan');
                  return (
                    <div key={b.belt} className="flex items-center gap-3">
                      <div
                        className="w-4 h-4 rounded-full flex-shrink-0 border border-gray-200"
                        style={{ background: bg }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-xs font-medium text-gray-700 truncate">{BELT_LABELS[b.belt] || b.belt}</span>
                          <span className="text-xs font-bold text-gray-900 ml-2">{b.athlete_count}</span>
                        </div>
                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${pct}%`,
                              background: isDark ? '#1e293b' : bg,
                              border: isDark ? 'none' : '1px solid rgba(0,0,0,0.08)',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Club activity */}
          <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
            <SectionHeader icon={Building2} title="Activité des clubs (top 8)" color="text-emerald-600" />
            {topClubs.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                <AlertCircle className="w-8 h-8" />
                <p className="text-sm">Aucune donnée de club disponible</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {topClubs.map((club, i) => (
                  <div key={club.club_id} className="flex items-center gap-3 py-2 border-b border-gray-50 last:border-0">
                    <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{club.club_name}</p>
                      <p className="text-xs text-gray-400">{club.ligue || 'Ligue non définie'}</p>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-500 flex-shrink-0">
                      <span className="flex items-center gap-1" title="Athlètes">
                        <Users className="w-3 h-3" />{club.athlete_count}
                      </span>
                      <span className="flex items-center gap-1" title="Actions audit 30j">
                        <Activity className="w-3 h-3" />{club.audit_actions_30d}
                      </span>
                      <span className="flex items-center gap-1" title="Candidats examens 90j">
                        <Award className="w-3 h-3" />{club.exam_candidates_90d}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Row 3: Staff Workload ── */}
        <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
          <SectionHeader icon={Zap} title="Charge de travail du personnel — Audit Trail (90 jours)" color="text-rose-600" />
          {topStaff.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-gray-400 gap-2">
              <AlertCircle className="w-8 h-8" />
              <p className="text-sm">Aucune activité staff enregistrée</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                    <th className="pb-2 pr-4 font-medium">Agent</th>
                    <th className="pb-2 pr-4 font-medium">Rôle</th>
                    <th className="pb-2 pr-4 font-medium text-right">7j</th>
                    <th className="pb-2 pr-4 font-medium text-right">30j</th>
                    <th className="pb-2 pr-4 font-medium text-right">Approbations</th>
                    <th className="pb-2 pr-4 font-medium text-right">Créations</th>
                    <th className="pb-2 pr-4 font-medium text-right">Mises à jour</th>
                    <th className="pb-2 pr-4 font-medium text-right">Rejets</th>
                    <th className="pb-2 font-medium text-right">Erreurs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {topStaff.map((s, i) => (
                    <tr key={s.user_id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2">
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                            style={{ background: ROLE_COLORS[i % ROLE_COLORS.length] }}
                          >
                            {(s.user_name || '?')[0].toUpperCase()}
                          </div>
                          <span className="font-medium text-gray-800 truncate max-w-[120px]">{s.user_name || 'Inconnu'}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-full text-xs font-medium capitalize">
                          {s.user_role}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-right font-medium text-gray-700">{s.actions_7d}</td>
                      <td className="py-2.5 pr-4 text-right font-bold text-gray-900">{s.actions_30d}</td>
                      <td className="py-2.5 pr-4 text-right text-green-600 font-medium">{s.approvals}</td>
                      <td className="py-2.5 pr-4 text-right text-blue-600 font-medium">{s.creations}</td>
                      <td className="py-2.5 pr-4 text-right text-amber-600 font-medium">{s.updates}</td>
                      <td className="py-2.5 pr-4 text-right text-red-500 font-medium">{s.rejections}</td>
                      <td className="py-2.5 text-right">
                        {s.error_count > 0 ? (
                          <span className="flex items-center justify-end gap-1 text-red-500 font-medium">
                            <AlertCircle className="w-3 h-3" />{s.error_count}
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
