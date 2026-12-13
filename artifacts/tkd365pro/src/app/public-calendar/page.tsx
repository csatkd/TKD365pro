'use client';
import React, { useState, useMemo } from 'react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { ChevronLeft, ChevronRight, Calendar, Clock, MapPin, Trophy, Grid3X3, List, CalendarDays, Swords, Star, Layers, AlertCircle, CheckCircle2, ArrowRight, X } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Tous' | 'Kyorugi' | 'Poomsae' | 'Casse';
type EventType = 'competition' | 'deadline' | 'grade' | 'formation';
type ViewMode = 'month' | 'week' | 'day';

interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  endDate?: string;
  time?: string;
  type: EventType;
  discipline?: Discipline;
  location?: string;
  description?: string;
  registrationDeadline?: string;
  status: 'upcoming' | 'ongoing' | 'closed' | 'urgent';
  href?: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const calendarEvents: CalendarEvent[] = [
  {
    id: 'e1', title: 'Championnat National Kyorugi U18', date: '2026-04-12', endDate: '2026-04-14',
    type: 'competition', discipline: 'Kyorugi', location: 'Tunis — Salle El Menzah',
    description: 'Championnat national réunissant les meilleurs athlètes U18.',
    registrationDeadline: '2026-04-05', status: 'ongoing', href: '/competitions-publiques'
  },
  {
    id: 'e2', title: 'Clôture inscriptions — Open Poomsae Nord', date: '2026-04-13',
    type: 'deadline', discipline: 'Poomsae', location: 'Bizerte',
    description: 'Date limite d\'inscription pour l\'Open Poomsae Ligue Nord.',
    status: 'urgent', href: '/competition-entry'
  },
  {
    id: 'e3', title: 'Open Poomsae Ligue Nord', date: '2026-04-20',
    type: 'competition', discipline: 'Poomsae', location: 'Bizerte — Complexe Sportif',
    description: 'Compétition régionale de Poomsae ouverte à tous les clubs de la ligue nord.',
    registrationDeadline: '2026-04-13', status: 'upcoming', href: '/competitions-publiques'
  },
  {
    id: 'e4', title: 'Clôture inscriptions — Coupe de Casse', date: '2026-04-20',
    type: 'deadline', discipline: 'Casse', location: 'Sfax',
    description: 'Date limite d\'inscription pour la Coupe de Casse Interclubs.',
    status: 'urgent', href: '/competition-entry'
  },
  {
    id: 'e5', title: 'Coupe de Casse Interclubs', date: '2026-04-27',
    type: 'competition', discipline: 'Casse', location: 'Sfax — Dojo Central',
    description: 'Tournoi interclubs de Cassé mettant en valeur la puissance et la technique.',
    registrationDeadline: '2026-04-20', status: 'upcoming', href: '/competitions-publiques'
  },
  {
    id: 'e6', title: 'Passage de Grade — Ceintures Colorées', date: '2026-04-25',
    time: '09:00', type: 'grade', discipline: 'Tous',
    location: 'Tunis — Siège Fédéral',
    description: 'Session de passage de grade pour les ceintures colorées (jaune à rouge).',
    status: 'upcoming', href: '/passage-grades'
  },
  {
    id: 'e7', title: 'Clôture inscriptions — Grand Prix Senior', date: '2026-04-25',
    type: 'deadline', discipline: 'Kyorugi', location: 'Sousse',
    description: 'Date limite d\'inscription pour le Grand Prix Kyorugi Senior.',
    status: 'urgent', href: '/competition-entry'
  },
  {
    id: 'e8', title: 'Grand Prix Kyorugi Senior', date: '2026-05-03', endDate: '2026-05-04',
    type: 'competition', discipline: 'Kyorugi', location: 'Sousse — Palais des Sports',
    description: 'Grand Prix national senior — compétition de référence pour le classement national.',
    registrationDeadline: '2026-04-25', status: 'upcoming', href: '/competitions-publiques'
  },
  {
    id: 'e9', title: 'Formation Arbitres Niveau 1', date: '2026-05-06',
    time: '08:30', type: 'formation', discipline: 'Tous',
    location: 'Tunis — Centre Technique',
    description: 'Formation officielle pour les arbitres souhaitant obtenir la certification niveau 1.',
    status: 'upcoming', href: '/formations'
  },
  {
    id: 'e10', title: 'Clôture inscriptions — Tournoi Club Étoile', date: '2026-05-03',
    type: 'deadline', discipline: 'Kyorugi', location: 'Tunis',
    description: 'Date limite d\'inscription pour le Tournoi Club Étoile Kyorugi.',
    status: 'upcoming', href: '/competition-entry'
  },
  {
    id: 'e11', title: 'Tournoi Club Étoile Kyorugi', date: '2026-05-10',
    type: 'competition', discipline: 'Kyorugi', location: 'Tunis — Dojo Club Étoile',
    description: 'Tournoi local organisé par le Club Étoile de Tunis — ouvert aux jeunes compétiteurs.',
    registrationDeadline: '2026-05-03', status: 'upcoming', href: '/competitions-publiques'
  },
  {
    id: 'e12', title: 'Clôture inscriptions — Coupe Poomsae Sfax', date: '2026-05-10',
    type: 'deadline', discipline: 'Poomsae', location: 'Sfax',
    description: 'Date limite d\'inscription pour la Coupe Poomsae Jeunes Sfax.',
    status: 'upcoming', href: '/competition-entry'
  },
  {
    id: 'e13', title: 'Coupe Poomsae Jeunes Sfax', date: '2026-05-17',
    type: 'competition', discipline: 'Poomsae', location: 'Sfax — Salle Club Avenir',
    description: 'Coupe locale de Poomsae pour les jeunes pratiquants de la région de Sfax.',
    registrationDeadline: '2026-05-10', status: 'upcoming', href: '/competitions-publiques'
  },
  {
    id: 'e14', title: 'Passage de Grade — Ceintures Noires', date: '2026-05-22',
    time: '10:00', type: 'grade', discipline: 'Tous',
    location: 'Tunis — Siège Fédéral',
    description: 'Session de passage de grade pour les ceintures noires (1er à 3ème dan).',
    status: 'upcoming', href: '/passage-grades'
  },
  {
    id: 'e15', title: 'Formation Coaches Niveau 2', date: '2026-05-28',
    time: '09:00', type: 'formation', discipline: 'Tous',
    location: 'Sfax — Centre Régional',
    description: 'Formation officielle pour les coaches souhaitant obtenir la certification niveau 2.',
    status: 'upcoming', href: '/formations'
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DAYS_FR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

function toYMD(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getWeekDates(date: Date): Date[] {
  const day = date.getDay();
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((day + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

const typeConfig: Record<EventType, { label: string; color: string; bg: string; border: string; dot: string }> = {
  competition: { label: 'Compétition', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', dot: 'bg-blue-500' },
  deadline: { label: 'Échéance', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-500' },
  grade: { label: 'Passage de Grade', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500' },
  formation: { label: 'Formation', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
};

const disciplineConfig: Record<string, { icon: React.ReactNode; color: string }> = {
  Kyorugi: { icon: <Swords className="w-3 h-3" />, color: 'text-blue-600' },
  Poomsae: { icon: <Star className="w-3 h-3" />, color: 'text-purple-600' },
  Casse: { icon: <Layers className="w-3 h-3" />, color: 'text-orange-600' },
  Tous: { icon: <Trophy className="w-3 h-3" />, color: 'text-gray-600' },
};

// ─── Event Pill ───────────────────────────────────────────────────────────────

function EventPill({ event, onClick }: { event: CalendarEvent; onClick: () => void }) {
  const cfg = typeConfig[event.type];
  return (
    <button
      onClick={onClick}
      className={`w-full text-left text-xs px-1.5 py-0.5 rounded truncate border ${cfg.bg} ${cfg.color} ${cfg.border} hover:opacity-80 transition-opacity`}
    >
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${cfg.dot} mr-1 align-middle`} />
      {event.title}
    </button>
  );
}

// ─── Event Detail Modal ───────────────────────────────────────────────────────

function EventModal({ event, onClose }: { event: CalendarEvent; onClose: () => void }) {
  const cfg = typeConfig[event.type];
  const disc = event.discipline ? disciplineConfig[event.discipline] : null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
          <X className="w-5 h-5" />
        </button>
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color} ${cfg.border} mb-3`}>
          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
          {cfg.label}
        </div>
        <h3 className="text-lg font-bold text-gray-900 mb-3">{event.title}</h3>
        <div className="space-y-2 text-sm text-gray-600 mb-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
            <span>
              {new Date(event.date + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              {event.endDate && event.endDate !== event.date && (
                <> — {new Date(event.endDate + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</>
              )}
            </span>
          </div>
          {event.time && (
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-gray-400 shrink-0" />
              <span>{event.time}</span>
            </div>
          )}
          {event.location && (
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-gray-400 shrink-0" />
              <span>{event.location}</span>
            </div>
          )}
          {event.discipline && event.discipline !== 'Tous' && (
            <div className={`flex items-center gap-2 ${disc?.color}`}>
              {disc?.icon}
              <span>{event.discipline}</span>
            </div>
          )}
          {event.registrationDeadline && (
            <div className="flex items-center gap-2 text-red-600">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Inscriptions avant le {new Date(event.registrationDeadline + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span>
            </div>
          )}
        </div>
        {event.description && (
          <p className="text-sm text-gray-500 mb-4 leading-relaxed">{event.description}</p>
        )}
        {event.href && (
          <Link
            href={event.href}
            className="flex items-center justify-center gap-2 w-full py-2.5 bg-[#1a3a5c] text-white rounded-xl text-sm font-medium hover:bg-[#15304d] transition-colors"
          >
            Voir les détails <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PublicCalendarPage() {
  const today = new Date();
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [currentDate, setCurrentDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<Date>(today);
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('Tous');
  const [typeFilter, setTypeFilter] = useState<EventType | 'Tous'>('Tous');
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  // Filtered events
  const filteredEvents = useMemo(() => {
    return calendarEvents.filter((e) => {
      const discMatch = disciplineFilter === 'Tous' || e.discipline === disciplineFilter || e.discipline === 'Tous';
      const typeMatch = typeFilter === 'Tous' || e.type === typeFilter;
      return discMatch && typeMatch;
    });
  }, [disciplineFilter, typeFilter]);

  // Events by date key
  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    filteredEvents.forEach((e) => {
      if (!map[e.date]) map[e.date] = [];
      map[e.date].push(e);
      // Span multi-day events
      if (e.endDate && e.endDate !== e.date) {
        const start = new Date(e.date + 'T00:00:00');
        const end = new Date(e.endDate + 'T00:00:00');
        const cur = new Date(start);
        cur.setDate(cur.getDate() + 1);
        while (cur <= end) {
          const key = toYMD(cur);
          if (!map[key]) map[key] = [];
          map[key].push(e);
          cur.setDate(cur.getDate() + 1);
        }
      }
    });
    return map;
  }, [filteredEvents]);

  // Navigation
  function navigate(dir: -1 | 1) {
    if (viewMode === 'month') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + dir, 1));
    } else if (viewMode === 'week') {
      const d = new Date(selectedDay);
      d.setDate(d.getDate() + dir * 7);
      setSelectedDay(d);
    } else {
      const d = new Date(selectedDay);
      d.setDate(d.getDate() + dir);
      setSelectedDay(d);
    }
  }

  function goToday() {
    setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDay(today);
  }

  // Header label
  const headerLabel = useMemo(() => {
    if (viewMode === 'month') {
      return `${MONTHS_FR[currentDate.getMonth()]} ${currentDate.getFullYear()}`;
    } else if (viewMode === 'week') {
      const week = getWeekDates(selectedDay);
      const first = week[0];
      const last = week[6];
      if (first.getMonth() === last.getMonth()) {
        return `${first.getDate()} – ${last.getDate()} ${MONTHS_FR[first.getMonth()]} ${first.getFullYear()}`;
      }
      return `${first.getDate()} ${MONTHS_FR[first.getMonth()]} – ${last.getDate()} ${MONTHS_FR[last.getMonth()]} ${last.getFullYear()}`;
    } else {
      return selectedDay.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }
  }, [viewMode, currentDate, selectedDay]);

  // ── Month View ──────────────────────────────────────────────────────────────

  function MonthView() {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    // Adjust for Monday-first week
    const offset = (firstDay + 6) % 7;
    const cells: (number | null)[] = [
      ...Array(offset).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    // Pad to complete last row
    while (cells.length % 7 !== 0) cells.push(null);

    return (
      <div className="flex-1 overflow-auto">
        {/* Day headers */}
        <div className="grid grid-cols-7 border-b border-gray-200">
          {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => (
            <div key={d} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">
              {d}
            </div>
          ))}
        </div>
        {/* Cells */}
        <div className="grid grid-cols-7 flex-1">
          {cells.map((day, idx) => {
            if (!day) return <div key={idx} className="min-h-[90px] border-b border-r border-gray-100 bg-gray-50/50" />;
            const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const dayEvents = eventsByDate[dateKey] || [];
            const isToday = toYMD(today) === dateKey;
            const isSelected = toYMD(selectedDay) === dateKey;
            return (
              <div
                key={idx}
                className={`min-h-[90px] border-b border-r border-gray-100 p-1.5 cursor-pointer hover:bg-blue-50/30 transition-colors ${isSelected ? 'bg-blue-50/50' : ''}`}
                onClick={() => { setSelectedDay(new Date(year, month, day)); setViewMode('day'); }}
              >
                <div className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-semibold mb-1 ${isToday ? 'bg-[#1a3a5c] text-white' : 'text-gray-700'}`}>
                  {day}
                </div>
                <div className="space-y-0.5">
                  {dayEvents.slice(0, 3).map((e) => (
                    <EventPill key={e.id + dateKey} event={e} onClick={(ev) => { ev.stopPropagation(); setSelectedEvent(e); }} />
                  ))}
                  {dayEvents.length > 3 && (
                    <div className="text-xs text-gray-400 pl-1">+{dayEvents.length - 3} autres</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ── Week View ───────────────────────────────────────────────────────────────

  function WeekView() {
    const weekDates = getWeekDates(selectedDay);
    return (
      <div className="flex-1 overflow-auto">
        <div className="grid grid-cols-7 border-b border-gray-200">
          {weekDates.map((d) => {
            const isToday = toYMD(d) === toYMD(today);
            return (
              <div key={d.toISOString()} className="py-3 text-center border-r border-gray-100 last:border-r-0">
                <div className="text-xs text-gray-500 uppercase tracking-wide">{DAYS_FR[d.getDay()]}</div>
                <div className={`mx-auto mt-1 w-8 h-8 flex items-center justify-center rounded-full text-sm font-bold ${isToday ? 'bg-[#1a3a5c] text-white' : 'text-gray-800'}`}>
                  {d.getDate()}
                </div>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-7">
          {weekDates.map((d) => {
            const key = toYMD(d);
            const dayEvents = eventsByDate[key] || [];
            return (
              <div key={key} className="min-h-[300px] border-r border-gray-100 last:border-r-0 p-2 space-y-1.5">
                {dayEvents.length === 0 && (
                  <div className="text-xs text-gray-300 text-center mt-8">—</div>
                )}
                {dayEvents.map((e) => {
                  const cfg = typeConfig[e.type];
                  return (
                    <button
                      key={e.id + key}
                      onClick={() => setSelectedEvent(e)}
                      className={`w-full text-left rounded-lg p-2 border text-xs ${cfg.bg} ${cfg.color} ${cfg.border} hover:opacity-80 transition-opacity`}
                    >
                      <div className="font-semibold truncate">{e.title}</div>
                      {e.time && <div className="text-gray-400 mt-0.5">{e.time}</div>}
                      {e.location && <div className="text-gray-400 truncate mt-0.5">{e.location}</div>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ── Day View ────────────────────────────────────────────────────────────────

  function DayView() {
    const key = toYMD(selectedDay);
    const dayEvents = eventsByDate[key] || [];
    return (
      <div className="flex-1 overflow-auto p-4">
        {dayEvents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-gray-400">
            <CalendarDays className="w-12 h-12 mb-3 opacity-30" />
            <p className="text-sm">Aucun événement ce jour</p>
          </div>
        ) : (
          <div className="space-y-3 max-w-2xl mx-auto">
            {dayEvents.map((e) => {
              const cfg = typeConfig[e.type];
              const disc = e.discipline ? disciplineConfig[e.discipline] : null;
              return (
                <button
                  key={e.id}
                  onClick={() => setSelectedEvent(e)}
                  className={`w-full text-left rounded-xl border p-4 ${cfg.bg} ${cfg.border} hover:shadow-md transition-shadow`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border} mb-2`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                        {cfg.label}
                      </div>
                      <div className="font-bold text-gray-900 text-base">{e.title}</div>
                      <div className="mt-2 space-y-1">
                        {e.time && (
                          <div className="flex items-center gap-1.5 text-sm text-gray-500">
                            <Clock className="w-3.5 h-3.5" /> {e.time}
                          </div>
                        )}
                        {e.location && (
                          <div className="flex items-center gap-1.5 text-sm text-gray-500">
                            <MapPin className="w-3.5 h-3.5" /> {e.location}
                          </div>
                        )}
                        {e.discipline && e.discipline !== 'Tous' && disc && (
                          <div className={`flex items-center gap-1.5 text-sm ${disc.color}`}>
                            {disc.icon} {e.discipline}
                          </div>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-gray-400 shrink-0 mt-1" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ── Upcoming List (sidebar) ─────────────────────────────────────────────────

  const upcomingEvents = useMemo(() => {
    const todayStr = toYMD(today);
    return filteredEvents
      .filter((e) => e.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 8);
  }, [filteredEvents]);

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopBar />
      <div className="flex-1 flex flex-col max-w-[1600px] mx-auto w-full px-4 py-6 gap-4">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Calendrier des Événements</h1>
            <p className="text-sm text-gray-500 mt-0.5">Compétitions, échéances, passages de grade et formations</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Discipline filter */}
            <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-xl p-1">
              {(['Tous', 'Kyorugi', 'Poomsae', 'Casse'] as Discipline[]).map((d) => (
                <button
                  key={d}
                  onClick={() => setDisciplineFilter(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${disciplineFilter === d ? 'bg-[#1a3a5c] text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  {d}
                </button>
              ))}
            </div>
            {/* Type filter */}
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as EventType | 'Tous')}
              className="text-xs border border-gray-200 rounded-xl px-3 py-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1a3a5c]/20"
            >
              <option value="Tous">Tous les types</option>
              <option value="competition">Compétitions</option>
              <option value="deadline">Échéances</option>
              <option value="grade">Passages de Grade</option>
              <option value="formation">Formations</option>
            </select>
          </div>
        </div>

        {/* ── Legend ── */}
        <div className="flex items-center gap-4 flex-wrap">
          {(Object.entries(typeConfig) as [EventType, typeof typeConfig[EventType]][]).map(([type, cfg]) => (
            <div key={type} className="flex items-center gap-1.5 text-xs text-gray-600">
              <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot}`} />
              {cfg.label}
            </div>
          ))}
        </div>

        {/* ── Main Content ── */}
        <div className="flex gap-4 flex-1">

          {/* Calendar Panel */}
          <div className="flex-1 bg-white rounded-2xl border border-gray-200 shadow-sm flex flex-col overflow-hidden">
            {/* Calendar Toolbar */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigate(-1)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => navigate(1)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={goToday}
                  className="px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-700 transition-colors"
                >
                  Aujourd'hui
                </button>
                <h2 className="text-sm font-bold text-gray-900 capitalize ml-1">{headerLabel}</h2>
              </div>
              {/* View switcher */}
              <div className="flex items-center bg-gray-100 rounded-xl p-1 gap-0.5">
                <button
                  onClick={() => setViewMode('month')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === 'month' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <Grid3X3 className="w-3.5 h-3.5" /> Mois
                </button>
                <button
                  onClick={() => setViewMode('week')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === 'week' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <CalendarDays className="w-3.5 h-3.5" /> Semaine
                </button>
                <button
                  onClick={() => setViewMode('day')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === 'day' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <List className="w-3.5 h-3.5" /> Jour
                </button>
              </div>
            </div>

            {/* View Content */}
            {viewMode === 'month' && <MonthView />}
            {viewMode === 'week' && <WeekView />}
            {viewMode === 'day' && <DayView />}
          </div>

          {/* Upcoming Sidebar */}
          <div className="w-72 shrink-0 hidden lg:flex flex-col gap-3">
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 flex-1">
              <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1a3a5c]" />
                Prochains Événements
              </h3>
              {upcomingEvents.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-8">Aucun événement à venir</p>
              ) : (
                <div className="space-y-2">
                  {upcomingEvents.map((e) => {
                    const cfg = typeConfig[e.type];
                    const dateObj = new Date(e.date + 'T00:00:00');
                    return (
                      <button
                        key={e.id}
                        onClick={() => setSelectedEvent(e)}
                        className={`w-full text-left rounded-xl border p-3 hover:shadow-sm transition-shadow ${cfg.bg} ${cfg.border}`}
                      >
                        <div className="flex items-start gap-2">
                          <div className={`w-8 h-8 rounded-lg flex flex-col items-center justify-center shrink-0 bg-white border ${cfg.border}`}>
                            <span className="text-xs font-bold text-gray-800 leading-none">{dateObj.getDate()}</span>
                            <span className="text-[9px] text-gray-400 uppercase">{MONTHS_FR[dateObj.getMonth()].slice(0, 3)}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className={`text-xs font-semibold truncate ${cfg.color}`}>{e.title}</div>
                            {e.location && <div className="text-xs text-gray-400 truncate mt-0.5">{e.location}</div>}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Links */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
              <h3 className="text-sm font-bold text-gray-900 mb-3">Accès Rapide</h3>
              <div className="space-y-1.5">
                <Link href="/competitions-publiques" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <Trophy className="w-3.5 h-3.5" /> Compétitions
                </Link>
                <Link href="/competition-entry" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <CheckCircle2 className="w-3.5 h-3.5" /> S'inscrire
                </Link>
                <Link href="/passage-grades" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <Star className="w-3.5 h-3.5" /> Passages de Grade
                </Link>
                <Link href="/formations" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <Layers className="w-3.5 h-3.5" /> Formations
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Event Modal */}
      {selectedEvent && <EventModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />}
    </div>
  );
}
