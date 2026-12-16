'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Calendar, MapPin, Users, ChevronRight, ChevronLeft, Clock, CheckCircle, Play, UserPlus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import AthleteRegistrationModal from '@/components/AthleteRegistrationModal';

type EventStatus = 'upcoming' | 'ongoing' | 'completed';
type EventType = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Multi-disciplines' | string;

interface TKDEvent {
  id: string;
  title: string;
  type: EventType;
  status: EventStatus;
  date: string;
  location: string;
  participants: number;
  maxParticipants: number;
  categories: string[];
  organizer: string;
  level: string;
}

const tabs: { key: EventStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'Tous' },
  { key: 'ongoing', label: 'En cours' },
  { key: 'upcoming', label: 'À venir' },
  { key: 'completed', label: 'Terminés' },
];

const typeColors: Record<string, string> = {
  Kyorugi: 'bg-red-100 text-red-700 border-red-200',
  Poomsae: 'bg-blue-100 text-blue-700 border-blue-200',
  Casse: 'bg-amber-100 text-amber-700 border-amber-200',
  'Multi-disciplines': 'bg-purple-100 text-purple-700 border-purple-200',
  Formation: 'bg-green-100 text-green-700 border-green-200',
  'Démonstration': 'bg-pink-100 text-pink-700 border-pink-200',
  'Passage de Grade': 'bg-indigo-100 text-indigo-700 border-indigo-200',
};

const statusConfig: Record<EventStatus, { label: string; icon: React.ElementType; color: string }> = {
  ongoing: { label: 'En cours', icon: Play, color: 'text-secondary-600 bg-secondary-50 border-secondary-200' },
  upcoming: { label: 'À venir', icon: Clock, color: 'text-primary-600 bg-primary-50 border-primary-200' },
  completed: { label: 'Terminé', icon: CheckCircle, color: 'text-navy-500 bg-navy-50 border-navy-200' },
};

const EVENTS_PER_PAGE = 6;

// Map tkd_event_status enum values → internal EventStatus
function mapStatus(raw: string): EventStatus {
  const s = raw.toLowerCase();
  if (s === 'en cours') return 'ongoing';
  if (s === 'terminé' || s === 'annulé') return 'completed';
  // 'brouillon' and 'publié' are treated as upcoming
  return 'upcoming';
}

function mapRow(row: Record<string, unknown>): TKDEvent {
  const start = row.date_start
    ? new Date(String(row.date_start)).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '';
  const end = row.date_end
    ? new Date(String(row.date_end)).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '';
  const dateStr = start && end && start !== end ? `${start} – ${end}` : start;

  const location = [row.venue, row.city].filter(Boolean).join(', ') || String(row.address ?? '');

  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    type: String(row.event_type ?? 'Kyorugi'),
    status: mapStatus(String(row.event_status ?? 'publié')),
    date: dateStr,
    location,
    participants: Number(row.participants_count ?? 0),
    maxParticipants: Number(row.participant_limit ?? 0),
    categories: Array.isArray(row.categories) ? (row.categories as string[]) : [],
    organizer: String(row.organizer ?? ''),
    level: String(row.event_level ?? ''),
  };
}

function EventCard({ event, onRegisterAthlete }: { event: TKDEvent; onRegisterAthlete?: (event: TKDEvent) => void }) {
  const sc = statusConfig[event.status];
  const StatusIcon = sc.icon;
  const fillPct = event.maxParticipants > 0 ? Math.round((event.participants / event.maxParticipants) * 100) : 0;

  return (
    <div className="bg-white rounded-xl border border-navy-100 card-shadow hover:card-shadow-md transition-all duration-200 hover:-translate-y-0.5 overflow-hidden group cursor-pointer animate-fade-in">
      <div className={`h-1.5 w-full ${event.status === 'ongoing' ? 'gradient-green' : event.status === 'upcoming' ? 'gradient-orange' : 'bg-navy-200'}`} />
      <div className="p-5">
        <div className="flex items-center justify-between mb-3">
          <span className={`px-2.5 py-1 rounded-lg text-xs font-600 border ${typeColors[event.type] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
            {event.type}
          </span>
          <span className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${sc.color}`}>
            <StatusIcon size={11} />
            {sc.label}
          </span>
        </div>
        <h3 className="text-sm font-700 text-navy-800 leading-snug mb-3 group-hover:text-primary-600 transition-colors line-clamp-2">
          {event.title}
        </h3>
        <div className="space-y-1.5 mb-4">
          <div className="flex items-center gap-1.5 text-xs text-navy-500">
            <Calendar size={12} className="text-navy-400 shrink-0" />
            <span>{event.date}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-navy-500">
            <MapPin size={12} className="text-navy-400 shrink-0" />
            <span className="truncate">{event.location}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-navy-500">
            <Users size={12} className="text-navy-400 shrink-0" />
            <span>{event.participants} / {event.maxParticipants} participants</span>
          </div>
        </div>
        {event.maxParticipants > 0 && (
          <div className="mb-4">
            <div className="flex justify-between text-xs text-navy-400 mb-1">
              <span>Inscriptions</span>
              <span className="font-600 text-navy-600">{fillPct}%</span>
            </div>
            <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${fillPct >= 90 ? 'bg-red-400' : fillPct >= 70 ? 'gradient-orange' : 'gradient-green'}`}
                style={{ width: `${fillPct}%` }}
              />
            </div>
          </div>
        )}
        {event.categories.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-4">
            {event.categories.slice(0, 3).map((cat) => (
              <span key={`cat-${event.id}-${cat}`} className="px-2 py-0.5 bg-navy-50 text-navy-500 text-xs rounded-md border border-navy-100">
                {cat}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between pt-3 border-t border-navy-50">
          <div>
            <p className="text-xs text-navy-400">{event.organizer}</p>
            <p className="text-xs font-600 text-navy-600">{event.level}</p>
          </div>
          <div className="flex items-center gap-2">
            {onRegisterAthlete && event.status !== 'completed' && (
              <button
                onClick={(e) => { e.stopPropagation(); onRegisterAthlete(event); }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-50 hover:bg-primary-100 border border-primary-200 text-primary-600 text-xs font-600 transition-colors"
                title="Inscrire un athlète"
              >
                <UserPlus size={12} />
                <span className="hidden sm:inline">Inscrire</span>
              </button>
            )}
            <button className="flex items-center gap-1 text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors">
              Détails <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function EventsSection() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<TKDEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<EventStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [page, setPage] = useState(0);
  const [registrationEvent, setRegistrationEvent] = useState<TKDEvent | null>(null);

  // Show "Inscrire" button only for coaches and club managers
  const canRegisterAthletes = profile?.role === 'coach' || profile?.role === 'club';

  const fetchEvents = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('tkd_events')
      .select('id, title, event_type, event_status, event_level, date_start, date_end, venue, city, address, organizer, participant_limit, participants_count, categories')
      .in('event_status', ['publié', 'en cours', 'terminé'])
      .order('date_start', { ascending: true })
      .limit(60);

    if (data && data.length > 0) {
      setEvents(data.map((row) => mapRow(row as Record<string, unknown>)));
    } else {
      setEvents([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchEvents();

    // Real-time subscription: auto-refresh on INSERT or UPDATE in tkd_events
    const supabase = createClient();
    const channel = supabase
      .channel('home-dashboard-tkd-events')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'tkd_events' },
        () => { fetchEvents(); }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tkd_events' },
        () => { fetchEvents(); }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'tkd_events' },
        () => { fetchEvents(); }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchEvents]);

  const filtered = events.filter((e) => {
    const matchStatus = activeTab === 'all' || e.status === activeTab;
    const matchType = typeFilter === 'all' || e.type === typeFilter;
    return matchStatus && matchType;
  });

  const totalPages = Math.ceil(filtered.length / EVENTS_PER_PAGE);
  const paginated = filtered.slice(page * EVENTS_PER_PAGE, (page + 1) * EVENTS_PER_PAGE);

  const handleTabChange = (key: EventStatus | 'all') => {
    setActiveTab(key);
    setPage(0);
  };

  const handleTypeChange = (t: string) => {
    setTypeFilter(t);
    setPage(0);
  };

  const ongoingCount = events.filter((e) => e.status === 'ongoing').length;
  const upcomingCount = events.filter((e) => e.status === 'upcoming').length;

  return (
    <section>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 sm:mb-6">
        <div>
          <h2 className="text-lg sm:text-xl font-700 text-navy-900">Événements</h2>
          <p className="text-sm text-navy-400 mt-0.5">
            <span className="text-secondary-600 font-600">{ongoingCount} en cours</span>
            {' · '}
            <span className="text-primary-600 font-600">{upcomingCount} à venir</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {['all', 'Kyorugi', 'Poomsae', 'Casse'].map((t) => (
            <button
              key={`type-${t}`}
              onClick={() => handleTypeChange(t)}
              className={`px-3 py-2 rounded-lg text-xs font-600 border transition-all duration-150 min-h-[36px] ${
                typeFilter === t ? 'gradient-orange text-white border-primary-500' : 'bg-white text-navy-500 border-navy-200 hover:border-navy-300'
              }`}
            >
              {t === 'all' ? 'Tous types' : t}
            </button>
          ))}
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex gap-2 mb-5 overflow-x-auto pb-1">
        {tabs.map((tab) => (
          <button
            key={`tab-${tab.key}`}
            onClick={() => handleTabChange(tab.key)}
            className={`px-4 py-2 rounded-lg text-xs font-600 border whitespace-nowrap transition-all duration-150 min-h-[36px] ${
              activeTab === tab.key ? 'gradient-orange text-white border-primary-500' : 'bg-white text-navy-500 border-navy-200 hover:border-navy-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 bg-navy-50 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-navy-400 text-sm">
          Aucun événement disponible
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {paginated.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onRegisterAthlete={canRegisterAthletes ? setRegistrationEvent : undefined}
            />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-6">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="p-2 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-sm text-navy-500 font-500">{page + 1} / {totalPages}</span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page === totalPages - 1}
            className="p-2 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* Athlete Registration Modal */}
      {registrationEvent && (
        <AthleteRegistrationModal
          event={registrationEvent}
          onClose={() => setRegistrationEvent(null)}
        />
      )}
    </section>
  );
}