'use client';
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import {
  ChevronLeft, ChevronRight, Calendar, Clock, MapPin, Trophy, Grid3X3,
  List, CalendarDays, Swords, Star, Layers, AlertCircle, ArrowRight, X,
  RefreshCw, BookOpen, Award, Filter, Loader2
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type EventCategory = 'competition' | 'formation' | 'examen';
type ViewMode = 'month' | 'week' | 'list';
type FilterCategory = 'all' | EventCategory;

interface CalendarItem {
  id: string;
  title: string;
  date: string;        // YYYY-MM-DD
  endDate?: string;
  time?: string;
  category: EventCategory;
  subType?: string;    // comp_type / formation_type / belt_category
  location?: string;
  organizer?: string;
  status?: string;
  description?: string;
  href?: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const CATEGORY_CONFIG: Record<EventCategory, {
  label: string; color: string; bg: string; border: string; dot: string; icon: React.ReactNode;
}> = {
  competition: {
    label: 'Compétition',
    color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', dot: 'bg-blue-500',
    icon: <Trophy className="w-3.5 h-3.5" />,
  },
  formation: {
    label: 'Formation',
    color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500',
    icon: <BookOpen className="w-3.5 h-3.5" />,
  },
  examen: {
    label: 'Examen de Grade',
    color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500',
    icon: <Award className="w-3.5 h-3.5" />,
  },
};

const COMP_TYPE_ICONS: Record<string, React.ReactNode> = {
  Kyorugi: <Swords className="w-3 h-3" />,
  Poomsae: <Star className="w-3 h-3" />,
  Casse: <Layers className="w-3 h-3" />,
};

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];
const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay();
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

function formatDateFR(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

// ─── Event Pill ───────────────────────────────────────────────────────────────

function EventPill({ item, onClick }: { item: CalendarItem; onClick: (e: React.MouseEvent) => void }) {
  const cfg = CATEGORY_CONFIG[item.category];
  return (
    <button
      onClick={onClick}
      className={`w-full text-left text-xs px-1.5 py-0.5 rounded truncate border ${cfg.bg} ${cfg.color} ${cfg.border} hover:opacity-80 transition-opacity`}
    >
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${cfg.dot} mr-1 align-middle`} />
      {item.title}
    </button>
  );
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────

function ItemModal({ item, onClose }: { item: CalendarItem; onClose: () => void }) {
  const cfg = CATEGORY_CONFIG[item.category];
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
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
          {item.subType && <span className="opacity-70">— {item.subType}</span>}
        </div>

        <h3 className="text-lg font-bold text-gray-900 mb-3">{item.title}</h3>

        <div className="space-y-2 text-sm text-gray-600 mb-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
            <span>
              {formatDateFR(item.date)}
              {item.endDate && item.endDate !== item.date && (
                <> — {new Date(item.endDate + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</>
              )}
            </span>
          </div>
          {item.time && (
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-gray-400 shrink-0" />
              <span>{item.time}</span>
            </div>
          )}
          {item.location && (
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-gray-400 shrink-0" />
              <span>{item.location}</span>
            </div>
          )}
          {item.organizer && (
            <div className="flex items-center gap-2 text-gray-500">
              <span className="w-4 h-4 text-gray-400 shrink-0 flex items-center justify-center text-xs">🏛</span>
              <span>{item.organizer}</span>
            </div>
          )}
          {item.status && (
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-gray-400 shrink-0" />
              <span className="capitalize">{item.status}</span>
            </div>
          )}
        </div>

        {item.description && (
          <p className="text-sm text-gray-500 mb-4 leading-relaxed">{item.description}</p>
        )}

        {item.href && (
          <Link
            href={item.href}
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

export default function FederalCalendarPage() {
  const today = new Date();
  const supabase = createClient();

  const [items, setItems] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [currentDate, setCurrentDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<Date>(today);
  const [filterCategory, setFilterCategory] = useState<FilterCategory>('all');
  const [selectedItem, setSelectedItem] = useState<CalendarItem | null>(null);

  // ── Data Fetching ──────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [compRes, formRes, gradeRes] = await Promise.all([
        supabase
          .from('competitions')
          .select('id, name, comp_type, status, date_start, date_end, location, city, organizer, level, registration_deadline')
          .order('date_start', { ascending: true }),
        supabase
          .from('formations')
          .select('id, title, formation_type, discipline, status, start_date, end_date, location, organizer, description')
          .order('start_date', { ascending: true }),
        supabase
          .from('grade_passages')
          .select('id, candidate_name, exam_date, current_belt, belt_category, exam_result, club, ligue')
          .order('exam_date', { ascending: true }),
      ]);

      if (compRes.error) throw compRes.error;
      if (formRes.error) throw formRes.error;
      if (gradeRes.error) throw gradeRes.error;

      const mapped: CalendarItem[] = [];

      // Competitions
      (compRes.data ?? []).forEach((c) => {
        if (!c.date_start) return;
        mapped.push({
          id: `comp-${c.id}`,
          title: c.name,
          date: c.date_start,
          endDate: c.date_end || undefined,
          category: 'competition',
          subType: c.comp_type,
          location: [c.location, c.city].filter(Boolean).join(' — ') || undefined,
          organizer: c.organizer || undefined,
          status: c.status || undefined,
          href: '/federation-competitions',
        });
      });

      // Formations
      (formRes.data ?? []).forEach((f) => {
        if (!f.start_date) return;
        mapped.push({
          id: `form-${f.id}`,
          title: f.title,
          date: f.start_date,
          endDate: f.end_date || undefined,
          category: 'formation',
          subType: f.formation_type || undefined,
          location: f.location || undefined,
          organizer: f.organizer || undefined,
          status: f.status || undefined,
          description: f.description || undefined,
          href: '/formations',
        });
      });

      // Grade passages — group by exam_date (show count per day)
      const gradeByDate: Record<string, { count: number; belts: string[]; clubs: string[] }> = {};
      (gradeRes.data ?? []).forEach((g) => {
        if (!g.exam_date) return;
        const key = g.exam_date;
        if (!gradeByDate[key]) gradeByDate[key] = { count: 0, belts: [], clubs: [] };
        gradeByDate[key].count++;
        if (g.current_belt && !gradeByDate[key].belts.includes(g.current_belt)) {
          gradeByDate[key].belts.push(g.current_belt);
        }
        if (g.club && !gradeByDate[key].clubs.includes(g.club)) {
          gradeByDate[key].clubs.push(g.club);
        }
      });

      Object.entries(gradeByDate).forEach(([date, info]) => {
        mapped.push({
          id: `grade-${date}`,
          title: `Examens de Grade (${info.count} candidat${info.count > 1 ? 's' : ''})`,
          date,
          category: 'examen',
          subType: info.belts.join(', ') || undefined,
          location: info.clubs.slice(0, 2).join(', ') || undefined,
          href: '/passage-grades',
        });
      });

      setItems(mapped);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Filtered Items ─────────────────────────────────────────────────────────

  const filteredItems = useMemo(() => {
    if (filterCategory === 'all') return items;
    return items.filter((i) => i.category === filterCategory);
  }, [items, filterCategory]);

  // ── Items by date (including multi-day spans) ──────────────────────────────

  const itemsByDate = useMemo(() => {
    const map: Record<string, CalendarItem[]> = {};
    filteredItems.forEach((item) => {
      if (!map[item.date]) map[item.date] = [];
      map[item.date].push(item);
      if (item.endDate && item.endDate !== item.date) {
        const start = new Date(item.date + 'T00:00:00');
        const end = new Date(item.endDate + 'T00:00:00');
        const cur = new Date(start);
        cur.setDate(cur.getDate() + 1);
        while (cur <= end) {
          const key = toYMD(cur);
          if (!map[key]) map[key] = [];
          map[key].push(item);
          cur.setDate(cur.getDate() + 1);
        }
      }
    });
    return map;
  }, [filteredItems]);

  // ── Navigation ─────────────────────────────────────────────────────────────

  function navigate(dir: -1 | 1) {
    if (viewMode === 'month') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + dir, 1));
    } else if (viewMode === 'week') {
      const d = new Date(selectedDay);
      d.setDate(d.getDate() + dir * 7);
      setSelectedDay(d);
    }
  }

  function goToday() {
    setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDay(today);
  }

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
    }
    return 'Tous les événements';
  }, [viewMode, currentDate, selectedDay]);

  // ── Stats ──────────────────────────────────────────────────────────────────

  const stats = useMemo(() => ({
    competitions: items.filter((i) => i.category === 'competition').length,
    formations: items.filter((i) => i.category === 'formation').length,
    examens: items.filter((i) => i.category === 'examen').length,
  }), [items]);

  // ── Month View ─────────────────────────────────────────────────────────────

  function MonthView() {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const offset = (firstDay + 6) % 7;
    const cells: (number | null)[] = [
      ...Array(offset).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    while (cells.length % 7 !== 0) cells.push(null);

    return (
      <div className="flex-1 overflow-auto">
        <div className="grid grid-cols-7 border-b border-gray-200">
          {DAYS_FR.map((d) => (
            <div key={d} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 flex-1">
          {cells.map((day, idx) => {
            if (!day) return <div key={idx} className="min-h-[90px] border-b border-r border-gray-100 bg-gray-50/50" />;
            const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const dayItems = itemsByDate[dateKey] || [];
            const isToday = toYMD(today) === dateKey;
            const isSelected = toYMD(selectedDay) === dateKey;
            return (
              <div
                key={idx}
                className={`min-h-[90px] border-b border-r border-gray-100 p-1.5 cursor-pointer hover:bg-blue-50/30 transition-colors ${isSelected ? 'bg-blue-50/50' : ''}`}
                onClick={() => { setSelectedDay(new Date(year, month, day)); }}
              >
                <div className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-semibold mb-1 ${isToday ? 'bg-[#1a3a5c] text-white' : 'text-gray-700'}`}>
                  {day}
                </div>
                <div className="space-y-0.5">
                  {dayItems.slice(0, 3).map((item) => (
                    <EventPill
                      key={item.id + dateKey}
                      item={item}
                      onClick={(e) => { e.stopPropagation(); setSelectedItem(item); }}
                    />
                  ))}
                  {dayItems.length > 3 && (
                    <div className="text-xs text-gray-400 pl-1">+{dayItems.length - 3} autres</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ── Week View ──────────────────────────────────────────────────────────────

  function WeekView() {
    const weekDates = getWeekDates(selectedDay);
    return (
      <div className="flex-1 overflow-auto">
        <div className="grid grid-cols-7 border-b border-gray-200">
          {weekDates.map((d) => {
            const isToday = toYMD(d) === toYMD(today);
            return (
              <div key={d.toISOString()} className="py-3 text-center border-r border-gray-100 last:border-r-0">
                <div className="text-xs text-gray-500 uppercase tracking-wide">{DAYS_FR[((d.getDay() + 6) % 7)]}</div>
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
            const dayItems = itemsByDate[key] || [];
            return (
              <div key={key} className="min-h-[300px] border-r border-gray-100 last:border-r-0 p-2 space-y-1.5">
                {dayItems.length === 0 && (
                  <div className="text-xs text-gray-300 text-center mt-8">—</div>
                )}
                {dayItems.map((item) => {
                  const cfg = CATEGORY_CONFIG[item.category];
                  return (
                    <button
                      key={item.id + key}
                      onClick={() => setSelectedItem(item)}
                      className={`w-full text-left rounded-lg p-2 border text-xs ${cfg.bg} ${cfg.color} ${cfg.border} hover:opacity-80 transition-opacity`}
                    >
                      <div className="flex items-center gap-1 font-semibold truncate mb-0.5">
                        {cfg.icon} {item.title}
                      </div>
                      {item.location && <div className="text-gray-400 truncate">{item.location}</div>}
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

  // ── List View ──────────────────────────────────────────────────────────────

  function ListView() {
    const todayStr = toYMD(today);
    const sorted = [...filteredItems]
      .filter((i) => i.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (sorted.length === 0) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center py-20 text-gray-400">
          <CalendarDays className="w-12 h-12 mb-3 opacity-30" />
          <p className="text-sm">Aucun événement à venir</p>
        </div>
      );
    }

    // Group by month
    const byMonth: Record<string, CalendarItem[]> = {};
    sorted.forEach((item) => {
      const d = new Date(item.date + 'T00:00:00');
      const key = `${MONTHS_FR[d.getMonth()]} ${d.getFullYear()}`;
      if (!byMonth[key]) byMonth[key] = [];
      byMonth[key].push(item);
    });

    return (
      <div className="flex-1 overflow-auto p-4 space-y-6">
        {Object.entries(byMonth).map(([month, monthItems]) => (
          <div key={month}>
            <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-3 px-1">{month}</h3>
            <div className="space-y-2">
              {monthItems.map((item) => {
                const cfg = CATEGORY_CONFIG[item.category];
                const dateObj = new Date(item.date + 'T00:00:00');
                return (
                  <button
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    className={`w-full text-left rounded-xl border p-4 ${cfg.bg} ${cfg.border} hover:shadow-md transition-shadow`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0 bg-white border ${cfg.border}`}>
                        <span className="text-sm font-bold text-gray-800 leading-none">{dateObj.getDate()}</span>
                        <span className="text-[9px] text-gray-400 uppercase">{MONTHS_FR[dateObj.getMonth()].slice(0, 3)}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${cfg.color}`}>
                            {cfg.icon} {cfg.label}
                          </span>
                          {item.subType && (
                            <span className="text-xs text-gray-400">· {item.subType}</span>
                          )}
                        </div>
                        <div className={`font-semibold text-sm ${cfg.color}`}>{item.title}</div>
                        {item.location && (
                          <div className="flex items-center gap-1 text-xs text-gray-400 mt-1">
                            <MapPin className="w-3 h-3" /> {item.location}
                          </div>
                        )}
                      </div>
                      <ArrowRight className="w-4 h-4 text-gray-300 shrink-0 mt-1" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // ── Upcoming Sidebar ───────────────────────────────────────────────────────

  const upcomingItems = useMemo(() => {
    const todayStr = toYMD(today);
    return filteredItems
      .filter((i) => i.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 8);
  }, [filteredItems]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopBar />

      <div className="flex-1 flex flex-col max-w-[1600px] mx-auto w-full px-4 py-6 gap-4">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Calendrier Fédéral Unifié</h1>
            <p className="text-sm text-gray-500 mt-0.5">Compétitions · Formations · Examens de Grade</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Category filter */}
            <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-xl p-1">
              {([
                { key: 'all', label: 'Tout' },
                { key: 'competition', label: 'Compétitions' },
                { key: 'formation', label: 'Formations' },
                { key: 'examen', label: 'Examens' },
              ] as { key: FilterCategory; label: string }[]).map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setFilterCategory(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterCategory === key ? 'bg-[#1a3a5c] text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              onClick={fetchData}
              disabled={loading}
              className="p-2 rounded-xl border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 transition-colors disabled:opacity-50"
              title="Actualiser"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* ── Stats Row ── */}
        <div className="grid grid-cols-3 gap-3">
          {([
            { key: 'competition' as EventCategory, count: stats.competitions, label: 'Compétitions' },
            { key: 'formation' as EventCategory, count: stats.formations, label: 'Formations' },
            { key: 'examen' as EventCategory, count: stats.examens, label: 'Examens de Grade' },
          ]).map(({ key, count, label }) => {
            const cfg = CATEGORY_CONFIG[key];
            return (
              <button
                key={key}
                onClick={() => setFilterCategory(filterCategory === key ? 'all' : key)}
                className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${filterCategory === key ? `${cfg.bg} ${cfg.border} shadow-sm` : 'bg-white border-gray-200 hover:border-gray-300'}`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${cfg.bg} ${cfg.border} border`}>
                  <span className={cfg.color}>{cfg.icon}</span>
                </div>
                <div className="text-left">
                  <div className="text-lg font-bold text-gray-900">{count}</div>
                  <div className="text-xs text-gray-500">{label}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* ── Legend ── */}
        <div className="flex items-center gap-4 flex-wrap">
          {(Object.entries(CATEGORY_CONFIG) as [EventCategory, typeof CATEGORY_CONFIG[EventCategory]][]).map(([cat, cfg]) => (
            <div key={cat} className="flex items-center gap-1.5 text-xs text-gray-600">
              <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot}`} />
              {cfg.label}
            </div>
          ))}
        </div>

        {/* ── Error ── */}
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* ── Main Content ── */}
        <div className="flex gap-4 flex-1">

          {/* Calendar Panel */}
          <div className="flex-1 bg-white rounded-2xl border border-gray-200 shadow-sm flex flex-col overflow-hidden">

            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                {viewMode !== 'list' && (
                  <>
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
                  </>
                )}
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
                  onClick={() => setViewMode('list')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === 'list' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <List className="w-3.5 h-3.5" /> Liste
                </button>
              </div>
            </div>

            {/* Loading overlay */}
            {loading ? (
              <div className="flex-1 flex items-center justify-center py-20">
                <div className="flex flex-col items-center gap-3 text-gray-400">
                  <Loader2 className="w-8 h-8 animate-spin" />
                  <span className="text-sm">Chargement du calendrier…</span>
                </div>
              </div>
            ) : (
              <>
                {viewMode === 'month' && <MonthView />}
                {viewMode === 'week' && <WeekView />}
                {viewMode === 'list' && <ListView />}
              </>
            )}
          </div>

          {/* Upcoming Sidebar */}
          <div className="w-72 shrink-0 hidden lg:flex flex-col gap-3">
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 flex-1 overflow-auto">
              <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1a3a5c]" />
                Prochains Événements
              </h3>
              {loading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-gray-300" />
                </div>
              ) : upcomingItems.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-8">Aucun événement à venir</p>
              ) : (
                <div className="space-y-2">
                  {upcomingItems.map((item) => {
                    const cfg = CATEGORY_CONFIG[item.category];
                    const dateObj = new Date(item.date + 'T00:00:00');
                    return (
                      <button
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className={`w-full text-left rounded-xl border p-3 hover:shadow-sm transition-shadow ${cfg.bg} ${cfg.border}`}
                      >
                        <div className="flex items-start gap-2">
                          <div className={`w-8 h-8 rounded-lg flex flex-col items-center justify-center shrink-0 bg-white border ${cfg.border}`}>
                            <span className="text-xs font-bold text-gray-800 leading-none">{dateObj.getDate()}</span>
                            <span className="text-[9px] text-gray-400 uppercase">{MONTHS_FR[dateObj.getMonth()].slice(0, 3)}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className={`flex items-center gap-1 text-xs font-medium ${cfg.color} mb-0.5`}>
                              {cfg.icon} {cfg.label}
                            </div>
                            <div className={`text-xs font-semibold truncate ${cfg.color}`}>{item.title}</div>
                            {item.location && <div className="text-xs text-gray-400 truncate mt-0.5">{item.location}</div>}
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
              <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-gray-400" /> Accès Rapide
              </h3>
              <div className="space-y-1.5">
                <Link href="/federation-competitions" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <Trophy className="w-3.5 h-3.5" /> Gérer les Compétitions
                </Link>
                <Link href="/formations" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <BookOpen className="w-3.5 h-3.5" /> Gérer les Formations
                </Link>
                <Link href="/passage-grades" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <Award className="w-3.5 h-3.5" /> Passages de Grade
                </Link>
                <Link href="/public-calendar" className="flex items-center gap-2 text-xs text-gray-600 hover:text-[#1a3a5c] py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <Calendar className="w-3.5 h-3.5" /> Calendrier Public
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Detail Modal */}
      {selectedItem && <ItemModal item={selectedItem} onClose={() => setSelectedItem(null)} />}
    </div>
  );
}
