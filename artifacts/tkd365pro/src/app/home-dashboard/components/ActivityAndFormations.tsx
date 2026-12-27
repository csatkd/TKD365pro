'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Clock, MapPin, Users, ChevronRight, ChevronLeft, AlertTriangle } from 'lucide-react';
import { Award, UserCheck, Trophy, Shield, BookOpen, Bell } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import Link from '@/lib/next-compat/link';
import LiveCompetitionFeed from './LiveCompetitionFeed';

interface ActivityItem {
  id: string;
  type: string;
  icon: React.ElementType;
  color: string;
  message: string;
  club: string;
  time: string;
  status: string;
}

interface Formation {
  id: string;
  title: string;
  type: string;
  date: string;
  location: string;
  places: number;
  maxPlaces: number;
  organizer: string;
  level: string;
}

const typeColors: Record<string, string> = {
  Arbitrage: 'bg-primary-100 text-primary-700',
  Entraîneur: 'bg-secondary-100 text-secondary-700',
  Maître: 'bg-blue-100 text-blue-700',
  Instructeur: 'bg-purple-100 text-purple-700',
  Formateur: 'bg-amber-100 text-amber-700',
};

const notifTypeMap: Record<string, { icon: React.ElementType; color: string }> = {
  grade:        { icon: Award,     color: 'bg-amber-100 text-amber-600' },
  inscription:  { icon: UserCheck, color: 'bg-secondary-100 text-secondary-600' },
  competition:  { icon: Trophy,    color: 'bg-primary-100 text-primary-600' },
  licence:      { icon: Shield,    color: 'bg-blue-100 text-blue-600' },
  formation:    { icon: BookOpen,  color: 'bg-purple-100 text-purple-600' },
  default:      { icon: Bell,      color: 'bg-navy-100 text-navy-600' },
};

function timeAgo(ts: string): string {
  const timestamp = new Date(ts).getTime();
  if (!Number.isFinite(timestamp)) return 'Date indisponible';
  const diff = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diff < 60) return `Il y a ${diff}s`;
  if (diff < 3600) return `Il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `Il y a ${Math.floor(diff / 3600)}h`;
  return `Il y a ${Math.floor(diff / 86400)}j`;
}

const FORMATIONS_PER_PAGE = 3;

// No static fallback — show empty state when DB has no notifications

export default function ActivityAndFormations() {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [formations, setFormations] = useState<Formation[]>([]);
  const [formationPage, setFormationPage] = useState(0);
  const [loadingFormations, setLoadingFormations] = useState(true);

  // Fetch notifications from Supabase
  const fetchActivities = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('notifications')
      .select('id, type, message, created_at, metadata')
      .order('created_at', { ascending: false })
      .limit(12);

    if (data && data.length > 0) {
      const mapped: ActivityItem[] = data.map((n: {
        id: string;
        type: string | null;
        message: string | null;
        created_at: string;
        metadata: Record<string, string> | null;
      }) => {
        const typeKey = (n.type ?? 'default').toLowerCase();
        const cfg = notifTypeMap[typeKey] ?? notifTypeMap.default;
        return {
          id: n.id,
          type: typeKey,
          icon: cfg.icon,
          color: cfg.color,
          message: n.message ?? 'Notification',
          club: n.metadata?.club ?? n.metadata?.source ?? 'FITKD',
          time: timeAgo(n.created_at),
          status: n.metadata?.priority === 'high' ? 'warning' : 'normal',
        };
      });
      setActivities(mapped);
    }
    // If no notifications, keep empty array
  }, []);

  // Fetch formations from Supabase
  const fetchFormations = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('formations')
      .select('id, title, type:formation_type, date_start:start_date, date_end:end_date, location, organizer, level')
      .order('start_date', { ascending: true })
      .limit(9);

    if (data && data.length > 0) {
      const mapped: Formation[] = data.map((f: {
        id: string;
        title: string;
        type: string | null;
        date_start: string | null;
        date_end: string | null;
        location: string | null;
        current_participants: number | null;
        max_participants: number | null;
        organizer: string | null;
        level: string | null;
      }) => ({
        id: f.id,
        title: f.title,
        type: f.type ?? 'Formation',
        date: f.date_start && f.date_end && f.date_start !== f.date_end
          ? `${f.date_start} – ${f.date_end}`
          : (f.date_start ?? ''),
        location: f.location ?? '',
        places: f.current_participants ?? 0,
        maxPlaces: f.max_participants ?? 30,
        organizer: f.organizer ?? 'FITKD',
        level: f.level ?? 'National',
      }));
      setFormations(mapped);
    } else {
      setFormations([]);
    }
    setLoadingFormations(false);
  }, []);

  useEffect(() => {
    fetchActivities();
    fetchFormations();
  }, [fetchActivities, fetchFormations]);

  // Real-time sync for notifications
  useRealtimeSync('notifications', fetchActivities);

  const totalFormationPages = Math.ceil(formations.length / FORMATIONS_PER_PAGE);
  const pagedFormations = formations.slice(
    formationPage * FORMATIONS_PER_PAGE,
    (formationPage + 1) * FORMATIONS_PER_PAGE
  );

  return (
    <div className="space-y-6">
      {/* Live Competition Feed — full width above activity/formations */}
      <LiveCompetitionFeed />

      {/* Activity Feed + Formations row */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Activity Feed */}
        <div className="xl:col-span-2 bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-navy-50 flex items-center justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-700 text-navy-800">Activité récente</h3>
              <p className="text-xs text-navy-400 mt-0.5">Mises à jour en temps réel</p>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-secondary-600 font-600">
              <span className="w-2 h-2 bg-secondary-500 rounded-full animate-pulse" />
              En direct
            </span>
          </div>

          <div
            className="divide-y divide-navy-50 overflow-y-auto"
            style={{ maxHeight: 340, contain: 'strict' }}
          >
            {activities.length === 0 ? (
              <div className="flex items-center justify-center py-10 text-navy-400 text-sm">
                Aucune activité récente
              </div>
            ) : activities.map((act) => {
              const ActIcon = act.icon;
              return (
                <div
                  key={act.id}
                  className="flex items-start gap-3 px-4 py-3.5 hover:bg-navy-50/50 transition-colors duration-150 cursor-pointer"
                >
                  <div className={`p-2 rounded-lg shrink-0 mt-0.5 ${act.color}`}>
                    <ActIcon size={14} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-500 text-navy-700 leading-snug">{act.message}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-xs text-navy-400 truncate max-w-[140px] sm:max-w-none">{act.club}</span>
                      <span className="text-navy-200">·</span>
                      <span className="text-xs text-navy-400">{act.time}</span>
                    </div>
                  </div>
                  {act.status === 'warning' && (
                    <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" />
                  )}
                </div>
              );
            })}
          </div>

          <div className="p-4 border-t border-navy-50">
            <Link href="/activity-log" className="w-full text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors flex items-center justify-center gap-1 min-h-[36px]">
              Voir tout l&apos;historique <ChevronRight size={14} />
            </Link>
          </div>
        </div>

        {/* Upcoming Formations */}
        <div className="xl:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-navy-50 flex items-center justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-700 text-navy-800">Formations à venir</h3>
              <p className="text-xs text-navy-400 mt-0.5">Coaches, arbitres, instructeurs, maîtres</p>
            </div>
            <Link href="/formations" className="text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors flex items-center gap-1 min-h-[36px]">
              Tout voir <ChevronRight size={14} />
            </Link>
          </div>

          {loadingFormations ? (
            <div className="flex flex-col gap-2 p-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 bg-navy-50 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : pagedFormations.length === 0 ? (
            <div className="flex items-center justify-center py-10 text-navy-400 text-sm">
              Aucune formation disponible
            </div>
          ) : (
            <div className="divide-y divide-navy-50">
              {pagedFormations.map((f) => {
                const spotsLeft = f.maxPlaces - f.places;
                const fillPct = Math.round((f.places / f.maxPlaces) * 100);
                const isFull = f.places >= f.maxPlaces;

                return (
                  <div
                    key={f.id}
                    className="px-4 sm:px-5 py-4 hover:bg-navy-50/50 transition-colors duration-150 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <span className={`px-2 py-0.5 rounded-md text-xs font-600 ${typeColors[f.type] || 'bg-navy-100 text-navy-600'}`}>
                            {f.type}
                          </span>
                          <span className="text-xs text-navy-400">{f.level}</span>
                        </div>
                        <p className="text-sm font-700 text-navy-800 leading-snug">{f.title}</p>
                        <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-2">
                          <span className="flex items-center gap-1 text-xs text-navy-500">
                            <Clock size={11} className="text-navy-400" />
                            {f.date}
                          </span>
                          {f.location && (
                            <span className="flex items-center gap-1 text-xs text-navy-500 truncate max-w-[160px] sm:max-w-none">
                              <MapPin size={11} className="text-navy-400 shrink-0" />
                              {f.location}
                            </span>
                          )}
                          <span className="flex items-center gap-1 text-xs text-navy-500">
                            <Users size={11} className="text-navy-400" />
                            {f.places}/{f.maxPlaces}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs text-navy-400 mb-1 hidden sm:block">{f.organizer}</p>
                        {isFull ? (
                          <span className="px-2.5 py-1 bg-red-50 text-red-600 text-xs font-600 rounded-lg border border-red-100">
                            Complet
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-secondary-50 text-secondary-700 text-xs font-600 rounded-lg border border-secondary-100">
                            {spotsLeft} pl.
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${isFull ? 'bg-red-400' : fillPct >= 70 ? 'gradient-orange' : 'gradient-green'}`}
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalFormationPages > 1 && (
            <div className="px-4 sm:px-5 py-3 border-t border-navy-50 flex items-center justify-between bg-navy-50/30">
              <button
                onClick={() => setFormationPage((p) => Math.max(0, p - 1))}
                disabled={formationPage === 0}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-600 border border-navy-200 text-navy-600 bg-white hover:border-primary-300 hover:text-primary-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all min-h-[36px]"
              >
                <ChevronLeft size={14} /> Préc.
              </button>
              <span className="text-xs text-navy-400">
                {formationPage + 1} / {totalFormationPages}
                <span className="ml-1 text-navy-300 hidden sm:inline">· {formations.length} formations</span>
              </span>
              <button
                onClick={() => setFormationPage((p) => Math.min(totalFormationPages - 1, p + 1))}
                disabled={formationPage === totalFormationPages - 1}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-600 border border-navy-200 text-navy-600 bg-white hover:border-primary-300 hover:text-primary-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all min-h-[36px]"
              >
                Suiv. <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
