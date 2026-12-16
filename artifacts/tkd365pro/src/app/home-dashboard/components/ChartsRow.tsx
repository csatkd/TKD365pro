'use client';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { Zap } from 'lucide-react';

interface MonthlyDataPoint {
  mois: string;
  competitions: number;
  grades: number;
  formations: number;
  athletes: number;
  matchs: number;
}

type MonthlyMetricField = Exclude<keyof MonthlyDataPoint, 'mois'>;

interface BeltDataPoint {
  belt: string;
  total: number;
  passed: number;
  rate: number;
  fill: string;
  stroke: string;
}

const BELT_COLORS: Record<string, { fill: string; stroke: string }> = {
  'Blanche': { fill: '#f8fafc', stroke: '#94a3b8' },
  'Jaune':   { fill: '#fef9c3', stroke: '#ca8a04' },
  'Verte':   { fill: '#dcfce7', stroke: '#16a34a' },
  'Bleue':   { fill: '#dbeafe', stroke: '#2563eb' },
  'Rouge':   { fill: '#fee2e2', stroke: '#dc2626' },
  'Noire':   { fill: '#1e293b', stroke: '#0f172a' },
};

const CustomAreaTooltip = ({ active, payload, label }: { active?: boolean; payload?: Array<{ dataKey: string; color: string; name: string; value: number }>; label?: string }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-navy-100 rounded-xl p-3 card-shadow-md text-xs">
      <p className="font-700 text-navy-800 mb-2">{label}</p>
      {payload.map((p) => (
        <div key={`tt-${p.dataKey}`} className="flex items-center gap-2 mb-1">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
          <span className="text-navy-500">{p.name}:</span>
          <span className="font-600 text-navy-700">{p.value}</span>
        </div>
      ))}
    </div>
  );
};

function ChartSkeleton() {
  return (
    <div className="w-full h-48 sm:h-64 bg-gradient-to-r from-slate-100 to-slate-50 rounded-xl animate-pulse flex items-center justify-center">
      <div className="text-slate-400 text-sm font-500">Chargement...</div>
    </div>
  );
}

function useInView(rootMargin = '100px'): [React.RefObject<HTMLDivElement>, boolean] {
  const ref = useRef<HTMLDivElement>(null!);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin]);

  return [ref, inView];
}

export default function ChartsRow() {
  const [activeMetric, setActiveMetric] = useState<'competitions' | 'grades' | 'formations' | 'athletes' | 'matchs'>('grades');
  const [monthlyData, setMonthlyData] = useState<MonthlyDataPoint[]>([]);
  const [beltData, setBeltData] = useState<BeltDataPoint[]>([]);
  const [liveMatchFlash, setLiveMatchFlash] = useState(false);
  const [lastMatchUpdate, setLastMatchUpdate] = useState<Date | null>(null);
  const [areaRef, areaInView] = useInView();
  const [beltRef, beltInView] = useInView();

  const buildMonthlyData = useCallback(async () => {
    const supabase = createClient();

    const [compRes, gradeRes, formationRes, athleteRes, matchRes] = await Promise.all([
      supabase.from('competitions').select('id, created_at').order('created_at', { ascending: true }),
      supabase.from('grade_passages').select('id, created_at').order('created_at', { ascending: true }),
      supabase.from('formations').select('id, created_at').order('created_at', { ascending: true }),
      supabase.from('athletes').select('id, created_at').order('created_at', { ascending: true }),
      supabase.from('referee_bouts')
        .select('id, created_at')
        .in('bout_status', ['completed', 'in_progress'])
        .order('created_at', { ascending: true }),
    ]);

    const monthMap: Record<string, MonthlyDataPoint> = {};
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
      monthMap[key] = { mois: key, competitions: 0, grades: 0, formations: 0, athletes: 0, matchs: 0 };
    }

    const addToMonth = (items: Array<{ created_at: string }> | null, field: MonthlyMetricField) => {
      (items ?? []).forEach((item) => {
        const d = new Date(item.created_at);
        const key = d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
        if (monthMap[key]) monthMap[key][field] += 1;
      });
    };

    addToMonth(compRes.data, 'competitions');
    addToMonth(gradeRes.data, 'grades');
    addToMonth(formationRes.data, 'formations');
    addToMonth(athleteRes.data, 'athletes');
    addToMonth(matchRes.data, 'matchs');

    setMonthlyData(Object.values(monthMap));
  }, []);

  const buildBeltData = useCallback(async () => {
    const supabase = createClient();
    const { data: beltPassData } = await supabase
      .from('grade_passages')
      .select('belt_level:target_belt, status:exam_result');

    if (beltPassData && beltPassData.length > 0) {
      const beltMap: Record<string, { total: number; passed: number }> = {};
      beltPassData.forEach((g: { belt_level: string | null; status: string | null }) => {
        const belt = g.belt_level ?? 'Autre';
        if (!beltMap[belt]) beltMap[belt] = { total: 0, passed: 0 };
        beltMap[belt].total++;
        if (g.status === 'passed' || g.status === 'validé' || g.status === 'reçu') {
          beltMap[belt].passed++;
        }
      });

      const beltArr: BeltDataPoint[] = Object.entries(beltMap).map(([belt, v]) => {
        const colors = BELT_COLORS[belt] ?? { fill: '#f1f5f9', stroke: '#64748b' };
        return {
          belt,
          total: v.total,
          passed: v.passed,
          rate: v.total > 0 ? Math.round((v.passed / v.total) * 100) : 0,
          fill: colors.fill,
          stroke: colors.stroke,
        };
      });
      setBeltData(beltArr);
    } else {
      setBeltData([]);
    }
  }, []);

  useEffect(() => {
    buildMonthlyData();
    buildBeltData();
  }, [buildMonthlyData, buildBeltData]);

  // Subscribe to referee_bouts changes for live auto-refresh
  useEffect(() => {
    const supabase = createClient();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const channel = supabase
      .channel('chartsrow:referee_bouts')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'referee_bouts' },
        () => {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(async () => {
            await buildMonthlyData();
            setLiveMatchFlash(true);
            setLastMatchUpdate(new Date());
            setTimeout(() => setLiveMatchFlash(false), 3000);
          }, 600);
        }
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [buildMonthlyData]);

  const metricConfig = {
    competitions: { label: 'Compétitions', color: '#F97316', gradId: 'gradComp' },
    grades:       { label: 'Grades',        color: '#16A34A', gradId: 'gradGrades' },
    formations:   { label: 'Formations',    color: '#3B82F6', gradId: 'gradForm' },
    athletes:     { label: 'Athlètes',      color: '#8B5CF6', gradId: 'gradAth' },
    matchs:       { label: 'Matchs live',   color: '#EF4444', gradId: 'gradMatchs' },
  };

  const mc = metricConfig[activeMetric];
  const avgRate = beltData.length > 0
    ? (beltData.reduce((s, b) => s + b.rate, 0) / beltData.length).toFixed(1)
    : '—';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 sm:gap-6">
      {/* Monthly Activity Chart */}
      <div className="xl:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow p-4 sm:p-6">
        <div className="flex flex-col gap-3 mb-4 sm:mb-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-700 text-navy-800">Activité mensuelle</h3>
              <p className="text-xs text-navy-400 mt-0.5">7 derniers mois</p>
            </div>
            {liveMatchFlash && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-emerald-100 text-emerald-700 border border-emerald-200 animate-pulse">
                <Zap size={10} /> Matchs mis à jour
                {lastMatchUpdate && (
                  <span className="ml-1 text-emerald-600">
                    {lastMatchUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </span>
            )}
          </div>
          <div className="flex gap-2 flex-wrap">
            {(Object.keys(metricConfig) as Array<keyof typeof metricConfig>).map((key) => (
              <button
                key={`metric-${key}`}
                onClick={() => setActiveMetric(key)}
                className={`px-3 py-2 rounded-lg text-xs font-600 border transition-all duration-150 min-h-[36px] whitespace-nowrap ${
                  activeMetric === key ? 'text-white border-transparent' : 'bg-white text-navy-500 border-navy-200 hover:border-navy-300'
                }`}
                style={activeMetric === key ? { backgroundColor: metricConfig[key].color, borderColor: metricConfig[key].color } : {}}
              >
                {metricConfig[key].label}
                {key === 'matchs' && (
                  <span className="ml-1 inline-flex items-center justify-center w-3 h-3 rounded-full bg-red-500/20 border border-red-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div ref={areaRef} className="min-h-[200px] sm:min-h-[240px]">
          {areaInView ? (
            monthlyData.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-navy-400 text-sm">Aucune donnée disponible</div>
            ) : (
              <ResponsiveContainer width="100%" height={200} className="sm:!h-[240px]">
                <AreaChart data={monthlyData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id={mc.gradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={mc.color} stopOpacity={0.25} />
                      <stop offset="95%" stopColor={mc.color} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="mois" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomAreaTooltip />} />
                  <Area
                    type="monotone"
                    dataKey={activeMetric}
                    name={mc.label}
                    stroke={mc.color}
                    strokeWidth={2.5}
                    fill={`url(#${mc.gradId})`}
                    dot={{ r: 3, fill: mc.color, strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: mc.color, strokeWidth: 2, stroke: '#fff' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )
          ) : (
            <ChartSkeleton />
          )}
        </div>
      </div>

      {/* Belt Pass Rate */}
      <div className="xl:col-span-2 bg-white rounded-xl border border-navy-100 card-shadow p-4 sm:p-6">
        <div className="mb-4 sm:mb-5">
          <h3 className="text-sm sm:text-base font-700 text-navy-800">Taux de réussite par ceinture</h3>
          <p className="text-xs text-navy-400 mt-0.5">Données réelles</p>
        </div>

        <div ref={beltRef} className="space-y-3 min-h-[200px]">
          {beltInView ? (
            beltData.length === 0 ? (
              <div className="flex items-center justify-center h-40 text-navy-400 text-sm">Aucune donnée disponible</div>
            ) : (
              <>
                {beltData.map((b) => (
                  <div key={`belt-${b.belt}`} className="flex items-center gap-3">
                    <div className="w-16 shrink-0">
                      <span
                        className="px-1.5 py-0.5 rounded-md text-xs font-600 block text-center"
                        style={{ background: b.fill, border: `1.5px solid ${b.stroke}`, color: b.stroke === '#0f172a' ? '#94a3b8' : b.stroke }}
                      >
                        {b.belt}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-navy-400">{b.passed}/{b.total}</span>
                        <span className="font-700 text-navy-700">{b.rate}%</span>
                      </div>
                      <div className="h-2 bg-navy-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{ width: `${b.rate}%`, backgroundColor: b.stroke === '#0f172a' ? '#475569' : b.stroke }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
                <div className="mt-4 pt-4 border-t border-navy-50 flex items-center justify-between text-xs">
                  <span className="text-navy-400">Taux moyen global</span>
                  <span className="font-800 text-lg text-gradient-orange font-tabular">{avgRate}%</span>
                </div>
              </>
            )
          ) : (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-8 bg-gradient-to-r from-slate-100 to-slate-50 rounded-lg animate-pulse" />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}