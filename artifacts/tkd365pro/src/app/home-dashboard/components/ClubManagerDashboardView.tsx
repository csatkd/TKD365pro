'use client';
import React, { useEffect, useState } from 'react';
import { Trophy, Calendar, MapPin, Users, ChevronRight, CheckCircle, Play, Clock, AlertCircle, Building2, Award, BarChart2, Shield } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import Link from '@/lib/next-compat/link';

interface ClubEvent {
  id: string;
  title: string;
  event_type: string | null;
  status: string | null;
  start_date: string | null;
  end_date: string | null;
  location: string | null;
  max_participants: number | null;
  current_participants: number | null;
  level: string | null;
}

const statusConfig: Record<string, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  ongoing: { label: 'En cours', icon: Play, color: 'text-secondary-600', bg: 'bg-secondary-100' },
  upcoming: { label: 'À venir', icon: Clock, color: 'text-blue-600', bg: 'bg-blue-100' },
  completed: { label: 'Terminé', icon: CheckCircle, color: 'text-navy-500', bg: 'bg-navy-100' },
  cancelled: { label: 'Annulé', icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-100' },
};

const typeColors: Record<string, string> = {
  Kyorugi: 'bg-primary-100 text-primary-700',
  Poomsae: 'bg-blue-100 text-blue-700',
  Casse: 'bg-amber-100 text-amber-700',
  'Multi-disciplines': 'bg-purple-100 text-purple-700',
};

function formatDate(d: string | null): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return d;
  }
}

export default function ClubManagerDashboardView() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'ongoing' | 'upcoming' | 'completed'>('all');

  useEffect(() => {
    if (!profile?.clubId) {
      setLoading(false);
      return;
    }
    const supabase = createClient();

    async function load() {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('tkd_events')
          .select('id, title, event_type, status, start_date:date_start, end_date:date_end, location:city, max_participants, current_participants:participants_count')
          .eq('created_by', profile!.id)
          .order('date_start', { ascending: false });

        if (error) throw error;
        setEvents((data ?? []) as unknown as ClubEvent[]);
      } catch {
        setEvents([]);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [profile]);

  const filtered = events.filter(e => filter === 'all' || e.status === filter);

  const ongoing = events.filter(e => e.status === 'ongoing').length;
  const upcoming = events.filter(e => e.status === 'upcoming').length;
  const completed = events.filter(e => e.status === 'completed').length;
  const totalParticipants = events.reduce((s, e) => s + (e.current_participants ?? 0), 0);

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Événements en cours', value: String(ongoing), sub: 'Actifs maintenant', icon: Play, color: 'green' },
          { label: 'Événements à venir', value: String(upcoming), sub: 'Prochainement', icon: Calendar, color: 'blue' },
          { label: 'Événements terminés', value: String(completed), sub: 'Cette saison', icon: CheckCircle, color: 'orange' },
          { label: 'Total participants', value: String(totalParticipants), sub: 'Tous événements', icon: Users, color: 'purple' },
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

      {/* Events Table */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
        <div className="p-5 border-b border-navy-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-700 text-navy-800 flex items-center gap-2">
              <Building2 size={16} className="text-secondary-500" />
              Événements de mon club
            </h3>
            <p className="text-xs text-navy-400 mt-0.5">{events.length} événement{events.length !== 1 ? 's' : ''} au total</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {(['all', 'ongoing', 'upcoming', 'completed'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-colors ${
                  filter === f
                    ? 'bg-secondary-500 text-white border-secondary-500' :'bg-white text-navy-500 border-navy-200 hover:bg-navy-50'
                }`}
              >
                {f === 'all' ? 'Tous' : f === 'ongoing' ? 'En cours' : f === 'upcoming' ? 'À venir' : 'Terminés'}
              </button>
            ))}
            <Link
              href="/events"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary-50 hover:bg-secondary-100 border border-secondary-200 text-secondary-700 text-xs font-600 transition-colors"
            >
              <Trophy size={13} />
              Gérer
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="p-8 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-secondary-400 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Trophy size={40} className="mx-auto text-navy-200 mb-3" />
            <p className="text-sm font-600 text-navy-500">
              {filter !== 'all' ? 'Aucun événement dans cette catégorie' : 'Aucun événement pour votre club'}
            </p>
            <p className="text-xs text-navy-400 mt-1">Les événements créés pour votre club apparaîtront ici</p>
          </div>
        ) : (
          <div className="divide-y divide-navy-50">
            {filtered.map((event) => {
              const sc = statusConfig[event.status ?? ''] ?? statusConfig['upcoming'];
              const StatusIcon = sc.icon;
              const fillPct = event.max_participants && event.current_participants
                ? Math.min(100, Math.round((event.current_participants / event.max_participants) * 100))
                : 0;
              return (
                <div key={event.id} className="p-4 sm:p-5 hover:bg-navy-50/40 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className={`p-2 rounded-lg ${sc.bg} shrink-0 mt-0.5`}>
                      <StatusIcon size={14} className={sc.color} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <p className="font-700 text-navy-800 text-sm leading-tight truncate">{event.title}</p>
                        {event.event_type && (
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-600 ${typeColors[event.event_type] ?? 'bg-navy-100 text-navy-600'}`}>
                            {event.event_type}
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-600 ${sc.bg} ${sc.color}`}>
                          {sc.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-navy-400 mt-1">
                        {event.start_date && (
                          <span className="flex items-center gap-1">
                            <Calendar size={11} />
                            {formatDate(event.start_date)}
                            {event.end_date && event.end_date !== event.start_date && ` — ${formatDate(event.end_date)}`}
                          </span>
                        )}
                        {event.location && (
                          <span className="flex items-center gap-1">
                            <MapPin size={11} />
                            {event.location}
                          </span>
                        )}
                        {event.level && (
                          <span className="flex items-center gap-1">
                            <Shield size={11} />
                            {event.level}
                          </span>
                        )}
                      </div>
                      {event.max_participants != null && (
                        <div className="flex items-center gap-2 mt-2">
                          <div className="flex-1 max-w-[120px] h-1.5 bg-navy-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${fillPct >= 90 ? 'bg-red-400' : fillPct >= 70 ? 'bg-amber-400' : 'bg-secondary-400'}`}
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-navy-500">
                            <Users size={10} className="inline mr-0.5" />
                            {event.current_participants ?? 0} / {event.max_participants}
                          </span>
                        </div>
                      )}
                    </div>
                    <Link href="/events" className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors shrink-0">
                      <ChevronRight size={14} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow p-4 sm:p-5">
        <h3 className="text-sm font-700 text-navy-800 mb-4">Actions rapides</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
          {[
            { label: 'Inscrire un athlète', icon: Users, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200', href: '/athlete-registration' },
            { label: 'Demander grade', icon: Award, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200', href: '/passage-grades' },
            { label: 'Inscrire compétition', icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200', href: '/competition-registration-hub' },
            { label: 'Gérer licences', icon: Shield, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200', href: '/club-manager' },
            { label: 'Planning', icon: Calendar, color: 'text-purple-600', bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200', href: '/events' },
            { label: 'Rapport du club', icon: BarChart2, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200', href: '/club-dashboard' },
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
