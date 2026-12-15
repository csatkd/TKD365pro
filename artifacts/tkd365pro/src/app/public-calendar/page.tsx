'use client';

import React, { useEffect, useState } from 'react';
import { CalendarDays, ExternalLink, MapPin } from 'lucide-react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { COUNTRY_PROFILE, formatDateCI } from '@/lib/countryProfile';

interface PublicEvent {
  id: string;
  title: string;
  event_type: string | null;
  event_level: string | null;
  date_start: string;
  date_end: string | null;
  venue: string | null;
  city: string | null;
}

export default function PublicCalendarPage() {
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const today = new Date().toISOString().slice(0, 10);

    async function loadEvents() {
      const { data, error } = await createClient()
        .from('tkd_events')
        .select('id,title,event_type,event_level,date_start,date_end,venue,city')
        .eq('event_status', 'publié')
        .gte('date_start', today)
        .order('date_start');

      if (!active) return;
      if (error) {
        setFailed(true);
      } else {
        setEvents((data ?? []) as PublicEvent[]);
      }
      setLoading(false);
    }

    void loadEvents();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <header className="mb-7 rounded-2xl bg-gradient-to-br from-navy-900 to-primary-800 p-6 text-white sm:p-8">
          <div className="mb-3 flex items-center gap-2 text-sm text-white/75">
            <CalendarDays size={17} />
            <span>{COUNTRY_PROFILE.federation.acronym}</span>
          </div>
          <h1 className="text-2xl font-bold sm:text-3xl">Calendrier public</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/80">
            Seuls les événements publiés dans le calendrier fédéral sont affichés.
          </p>
        </header>

        {loading ? (
          <p className="rounded-xl bg-white p-6 text-sm text-slate-500">Chargement du calendrier…</p>
        ) : failed ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            Le calendrier n’est pas accessible pour le moment. Aucun événement d’exemple n’est affiché.
          </section>
        ) : events.length === 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <CalendarDays size={28} className="mx-auto mb-3 text-slate-400" />
            <h2 className="font-semibold text-slate-800">Aucun événement publié à venir</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">
              Le calendrier se remplira à partir des événements confirmés par la fédération.
            </p>
            <a
              href={COUNTRY_PROFILE.federation.website}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary-700 hover:underline"
            >
              Consulter le site officiel <ExternalLink size={14} />
            </a>
          </section>
        ) : (
          <ul className="space-y-3">
            {events.map((event) => (
              <li key={event.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">
                      {event.event_type || event.event_level || 'Événement'}
                    </p>
                    <h2 className="mt-1 font-semibold text-slate-900">{event.title}</h2>
                    <p className="mt-2 text-sm text-slate-600">
                      {formatDateCI(event.date_start)}
                      {event.date_end && event.date_end !== event.date_start
                        ? ` – ${formatDateCI(event.date_end)}`
                        : ''}
                    </p>
                  </div>
                  {(event.venue || event.city) && (
                    <p className="flex items-center gap-2 text-sm text-slate-600">
                      <MapPin size={15} />
                      {[event.venue, event.city].filter(Boolean).join(', ')}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
