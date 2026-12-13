'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Users, Trophy, Award, BookOpen, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useMultiRealtimeSync } from '@/hooks/useRealtimeSync';

interface StatItem {
  id: string;
  label: string;
  value: string;
  change: string;
  trend: 'up' | 'down' | 'neutral';
  icon: React.ElementType;
  color: string;
  sub: string;
}

const colorMap: Record<string, { bg: string; icon: string; border: string }> = {
  orange: { bg: 'from-orange-50 to-orange-100/50', icon: 'bg-primary-500 text-white', border: 'border-primary-200/60' },
  green:  { bg: 'from-green-50 to-green-100/50',   icon: 'bg-secondary-600 text-white', border: 'border-secondary-200/60' },
  blue:   { bg: 'from-blue-50 to-blue-100/50',     icon: 'bg-blue-600 text-white',      border: 'border-blue-200/60' },
  purple: { bg: 'from-purple-50 to-purple-100/50', icon: 'bg-purple-600 text-white',    border: 'border-purple-200/60' },
};

const fallbackStats: StatItem[] = [
  { id: 'stat-athletes',    label: 'Athlètes inscrits',      value: '—',  change: 'Chargement…', trend: 'neutral', icon: Users,    color: 'orange', sub: '— clubs actifs' },
  { id: 'stat-competitions',label: 'Compétitions actives',   value: '—',  change: 'Chargement…', trend: 'neutral', icon: Trophy,   color: 'green',  sub: '— cette saison' },
  { id: 'stat-grades',      label: 'Passages de grade',      value: '—',  change: 'Chargement…', trend: 'neutral', icon: Award,    color: 'blue',   sub: '— de réussite' },
  { id: 'stat-formations',  label: 'Formations certifiées',  value: '—',  change: 'Chargement…', trend: 'neutral', icon: BookOpen, color: 'purple', sub: '— certifiés actifs' },
];

export default function HeroStats() {
  const [stats, setStats] = useState<StatItem[]>(fallbackStats);

  const fetchStats = useCallback(async () => {
    const supabase = createClient();

    const [athletesRes, competitionsRes, gradesRes, formationsRes] = await Promise.all([
      supabase.from('athletes').select('id', { count: 'exact', head: true }),
      supabase.from('competitions').select('id, status', { count: 'exact' }),
      supabase.from('grade_passages').select('id, status:exam_result', { count: 'exact' }),
      supabase.from('formations').select('id', { count: 'exact', head: true }),
    ]);

    const totalAthletes = athletesRes.count ?? 0;

    const allComps = competitionsRes.data ?? [];
    const totalComps = competitionsRes.count ?? 0;
    const activeComps = allComps.filter((c: { status: string }) => c.status === 'en cours').length;

    const allGrades = gradesRes.data ?? [];
    const totalGrades = gradesRes.count ?? 0;
    const passedGrades = allGrades.filter((g: { status: string }) => g.status === 'passed' || g.status === 'validé').length;
    const successRate = totalGrades > 0 ? Math.round((passedGrades / totalGrades) * 100) : 0;

    const totalFormations = formationsRes.count ?? 0;

    setStats([
      {
        id: 'stat-athletes',
        label: 'Athlètes inscrits',
        value: totalAthletes > 0 ? totalAthletes.toLocaleString('fr-FR') : '—',
        change: totalAthletes > 0 ? `Mis à jour` : 'Aucune donnée',
        trend: 'neutral',
        icon: Users,
        color: 'orange',
        sub: `${totalComps} compétitions au total`,
      },
      {
        id: 'stat-competitions',
        label: 'Compétitions actives',
        value: activeComps > 0 ? String(activeComps) : totalComps > 0 ? String(totalComps) : '—',
        change: activeComps > 0 ? `${activeComps} en cours` : `${totalComps} cette saison`,
        trend: activeComps > 0 ? 'up' : 'neutral',
        icon: Trophy,
        color: 'green',
        sub: `${totalComps} cette saison`,
      },
      {
        id: 'stat-grades',
        label: 'Passages de grade',
        value: totalGrades > 0 ? totalGrades.toLocaleString('fr-FR') : '—',
        change: successRate > 0 ? `${successRate}% de réussite` : 'En cours',
        trend: successRate >= 70 ? 'up' : successRate > 0 ? 'neutral' : 'neutral',
        icon: Award,
        color: 'blue',
        sub: successRate > 0 ? `${successRate}% de réussite` : 'Données en cours',
      },
      {
        id: 'stat-formations',
        label: 'Formations certifiées',
        value: totalFormations > 0 ? String(totalFormations) : '—',
        change: totalFormations > 0 ? `${totalFormations} disponibles` : 'Aucune donnée',
        trend: 'neutral',
        icon: BookOpen,
        color: 'purple',
        sub: `${totalFormations} formations actives`,
      },
    ]);
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useMultiRealtimeSync(['athletes', 'competitions', 'grade_passages', 'formations'], () => {
    fetchStats();
  });

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      {stats.map((stat) => {
        const StatIcon = stat.icon;
        const TrendIcon = stat.trend === 'up' ? TrendingUp : stat.trend === 'down' ? TrendingDown : Minus;
        const trendColor = stat.trend === 'up' ? 'text-secondary-600' : stat.trend === 'down' ? 'text-red-500' : 'text-navy-400';
        const c = colorMap[stat.color];
        return (
          <div key={stat.id} className={`relative bg-orange-50 bg-gradient-to-br ${c.bg} rounded-xl border ${c.border} p-3.5 sm:p-5 card-shadow hover:card-shadow-md transition-all duration-200`}>
            <div className="flex items-start justify-between mb-2.5 sm:mb-4">
              <div className={`p-2 sm:p-2.5 rounded-xl ${c.icon}`}>
                <StatIcon size={16} className="sm:w-5 sm:h-5" />
              </div>
              <div className={`flex items-center gap-0.5 text-[10px] sm:text-xs font-500 px-1.5 py-0.5 rounded-full ${trendColor} bg-white/70`}>
                <TrendIcon size={9} />
                <span className="truncate max-w-[70px] sm:max-w-none">{stat.change}</span>
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-800 text-navy-900 font-tabular tracking-tight">{stat.value}</p>
            <p className="text-xs sm:text-sm font-600 text-navy-700 mt-0.5 leading-tight">{stat.label}</p>
            <p className="text-[10px] sm:text-xs text-navy-400 mt-1 hidden sm:block">{stat.sub}</p>
          </div>
        );
      })}
    </div>
  );
}