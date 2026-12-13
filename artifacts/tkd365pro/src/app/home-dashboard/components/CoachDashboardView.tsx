'use client';
import React, { useEffect, useState } from 'react';
import { Users, Trophy, Star, Calendar, ChevronRight, Dumbbell, Award, BarChart2, UserCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import Link from '@/lib/next-compat/link';

interface AthleteRow {
  id: string;
  full_name: string;
  belt_level: string | null;
  category: string | null;
  club_name: string | null;
  status: string | null;
  wins: number;
  losses: number;
  draws: number;
}

const beltColors: Record<string, string> = {
  'Blanche': 'bg-gray-100 text-gray-700',
  'Jaune': 'bg-yellow-100 text-yellow-700',
  'Verte': 'bg-green-100 text-green-700',
  'Bleue': 'bg-blue-100 text-blue-700',
  'Rouge': 'bg-red-100 text-red-700',
  'Noire': 'bg-navy-800 text-white',
};

function getBeltColor(belt: string | null): string {
  if (!belt) return 'bg-gray-100 text-gray-500';
  for (const key of Object.keys(beltColors)) {
    if (belt.toLowerCase().includes(key.toLowerCase())) return beltColors[key];
  }
  return 'bg-gray-100 text-gray-600';
}

export default function CoachDashboardView() {
  const { profile } = useAuth();
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!profile) return;
    const supabase = createClient();

    async function load() {
      setLoading(true);
      try {
        // Fetch athletes linked to this coach
        const { data, error } = await supabase
          .from('athletes')
          .select(`
            id,
            full_name:name,
            belt_level:belt,
            category,
            status,
            clubs:club_id (name)`)
          .eq('coach', profile!.fullName ?? '')
          .order('name');

        if (error) throw error;

        // Fetch performance metrics for each athlete
        const athleteIds = (data || []).map((a: any) => a.id);
        let metricsMap: Record<string, { wins: number; losses: number; draws: number }> = {};

        if (athleteIds.length > 0) {
          const { data: metrics } = await supabase
            .from('athlete_performance_metrics')
            .select('athlete_id, wins, losses, draws')
            .in('athlete_id', athleteIds);

          (metrics || []).forEach((m: any) => {
            metricsMap[m.athlete_id] = { wins: m.wins ?? 0, losses: m.losses ?? 0, draws: m.draws ?? 0 };
          });
        }

        const rows: AthleteRow[] = (data || []).map((a: any) => ({
          id: a.id,
          full_name: a.full_name,
          belt_level: a.belt_level,
          category: a.category,
          club_name: a.clubs?.name ?? null,
          status: a.status,
          wins: metricsMap[a.id]?.wins ?? 0,
          losses: metricsMap[a.id]?.losses ?? 0,
          draws: metricsMap[a.id]?.draws ?? 0,
        }));

        setAthletes(rows);
      } catch {
        setAthletes([]);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [profile]);

  const filtered = athletes.filter(a =>
    a.full_name.toLowerCase().includes(search.toLowerCase()) ||
    (a.category ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (a.belt_level ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const totalAthletes = athletes.length;
  const activeAthletes = athletes.filter(a => a.status === 'active').length;
  const totalWins = athletes.reduce((s, a) => s + a.wins, 0);
  const avgWinRate = totalAthletes > 0
    ? Math.round(athletes.reduce((s, a) => {
        const total = a.wins + a.losses + a.draws;
        return s + (total > 0 ? (a.wins / total) * 100 : 0);
      }, 0) / totalAthletes)
    : 0;

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Athlètes encadrés', value: String(totalAthletes), sub: `${activeAthletes} actifs`, icon: Users, color: 'purple' },
          { label: 'Victoires totales', value: String(totalWins), sub: 'Saison en cours', icon: Trophy, color: 'orange' },
          { label: 'Taux de victoire moy.', value: `${avgWinRate}%`, sub: 'Moyenne équipe', icon: Star, color: 'green' },
          { label: 'Compétitions à venir', value: '—', sub: 'Voir calendrier', icon: Calendar, color: 'blue' },
        ].map((kpi) => {
          const KpiIcon = kpi.icon;
          const colorMap: Record<string, { bg: string; icon: string; border: string }> = {
            orange: { bg: 'from-orange-50 to-orange-100/50', icon: 'bg-primary-500 text-white', border: 'border-primary-200/60' },
            green: { bg: 'from-green-50 to-green-100/50', icon: 'bg-secondary-600 text-white', border: 'border-secondary-200/60' },
            blue: { bg: 'from-blue-50 to-blue-100/50', icon: 'bg-blue-600 text-white', border: 'border-blue-200/60' },
            purple: { bg: 'from-purple-50 to-purple-100/50', icon: 'bg-purple-600 text-white', border: 'border-purple-200/60' },
          };
          const c = colorMap[kpi.color];
          return (
            <div key={kpi.label} className={`bg-gradient-to-br ${c.bg} rounded-xl border ${c.border} p-3.5 sm:p-5 card-shadow`}>
              <div className="flex items-start justify-between mb-2.5 sm:mb-4">
                <div className={`p-2 sm:p-2.5 rounded-xl ${c.icon}`}>
                  <KpiIcon size={16} className="sm:w-5 sm:h-5" />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-800 text-navy-900 font-tabular tracking-tight">{kpi.value}</p>
              <p className="text-xs sm:text-sm font-600 text-navy-700 mt-0.5 leading-tight">{kpi.label}</p>
              <p className="text-[10px] sm:text-xs text-navy-400 mt-1 hidden sm:block">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Athletes Table */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
        <div className="p-5 border-b border-navy-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-700 text-navy-800 flex items-center gap-2">
              <Dumbbell size={16} className="text-purple-500" />
              Mes Athlètes
            </h3>
            <p className="text-xs text-navy-400 mt-0.5">{totalAthletes} athlète{totalAthletes !== 1 ? 's' : ''} sous votre encadrement</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Rechercher un athlète…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-300 w-48"
            />
            <Link
              href="/athlete-management"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 text-xs font-600 transition-colors"
            >
              <UserCheck size={13} />
              Gérer
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="p-8 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Users size={40} className="mx-auto text-navy-200 mb-3" />
            <p className="text-sm font-600 text-navy-500">
              {search ? 'Aucun athlète ne correspond à votre recherche' : 'Aucun athlète assigné à votre profil'}
            </p>
            <p className="text-xs text-navy-400 mt-1">
              {!search && 'Les athlètes vous seront assignés par le gestionnaire du club'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
            <table className="w-full text-sm min-w-[520px]">
              <thead>
                <tr className="bg-navy-50 border-b border-navy-100">
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Ceinture</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Catégorie</th>
                  <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">V / D / N</th>
                  <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Taux</th>
                  <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {filtered.map((athlete) => {
                  const total = athlete.wins + athlete.losses + athlete.draws;
                  const winRate = total > 0 ? Math.round((athlete.wins / total) * 100) : 0;
                  return (
                    <tr key={athlete.id} className="hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center shrink-0">
                            <span className="text-xs font-700 text-purple-700">
                              {athlete.full_name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <p className="font-600 text-navy-800 text-sm leading-tight truncate max-w-[120px] sm:max-w-none">{athlete.full_name}</p>
                            {athlete.club_name && (
                              <p className="text-[11px] text-navy-400 truncate max-w-[120px] sm:max-w-none">{athlete.club_name}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 hidden sm:table-cell">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-600 ${getBeltColor(athlete.belt_level)}`}>
                          {athlete.belt_level ?? '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 hidden md:table-cell">
                        <span className="text-xs text-navy-600">{athlete.category ?? '—'}</span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span className="text-xs font-600 text-secondary-600">{athlete.wins}</span>
                        <span className="text-xs text-navy-300 mx-0.5">/</span>
                        <span className="text-xs font-600 text-red-500">{athlete.losses}</span>
                        <span className="text-xs text-navy-300 mx-0.5">/</span>
                        <span className="text-xs font-600 text-navy-400">{athlete.draws}</span>
                      </td>
                      <td className="px-4 py-3.5 text-center hidden sm:table-cell">
                        <div className="flex items-center justify-center gap-1.5">
                          <div className="w-16 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-secondary-500 rounded-full"
                              style={{ width: `${winRate}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-600 text-navy-600 w-8 text-right">{winRate}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-600 ${
                          athlete.status === 'active' ? 'bg-secondary-100 text-secondary-700' :
                          athlete.status === 'inactive'? 'bg-red-100 text-red-600' : 'bg-navy-100 text-navy-500'
                        }`}>
                          {athlete.status === 'active' ? 'Actif' : athlete.status === 'inactive' ? 'Inactif' : athlete.status ?? '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link href={`/athlete-management`} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors inline-flex">
                          <ChevronRight size={14} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow p-4 sm:p-5">
        <h3 className="text-sm font-700 text-navy-800 mb-4">Actions rapides</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
          {[
            { label: 'Planifier séance', icon: Calendar, color: 'text-purple-600', bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200', href: '/coach-screen' },
            { label: 'Fiche athlète', icon: UserCheck, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200', href: '/athlete-management' },
            { label: 'Inscrire compétition', icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200', href: '/competition-registration-hub' },
            { label: 'Suivi des grades', icon: Award, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200', href: '/passage-grades' },
            { label: 'Performance', icon: BarChart2, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200', href: '/athlete-analytics' },
            { label: 'Mes formations', icon: Dumbbell, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200', href: '/formations' },
          ].map((action) => {
            const ActionIcon = action.icon;
            return (
              <Link
                key={action.label}
                href={action.href}
                className={`flex flex-col items-center gap-2 p-3 rounded-xl border text-center transition-all duration-150 min-h-[76px] ${action.bg}`}
              >
                <ActionIcon size={18} className={action.color} />
                <span className={`text-xs font-600 leading-tight ${action.color}`}>{action.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
