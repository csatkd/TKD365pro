'use client';
import React from 'react';
import { ListOrdered } from 'lucide-react';
import { BOUT_EVENT_LABELS, type BoutEvent } from '@/lib/boutJournal';

interface BoutJournalTimelineProps {
  events: BoutEvent[];
}

const formatUtc = (iso: string): string => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC`;
};

export default function BoutJournalTimeline({ events }: BoutJournalTimelineProps) {
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
        <ListOrdered size={14} className="text-slate-400" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">Journal des actions</span>
        <span className="ml-auto text-xs text-slate-600">{events?.length ?? 0}</span>
      </div>
      <div className="max-h-64 overflow-y-auto divide-y divide-slate-800">
        {!events || events.length === 0 ? (
          <p className="text-center text-xs text-slate-600 py-6">Aucune action enregistrée</p>
        ) : (
          [...events].reverse().map(ev => (
            <div key={ev.id} className="px-4 py-2.5 flex items-start gap-3">
              <span
                className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                  ev.side === 'red' ? 'bg-red-500' : ev.side === 'blue' ? 'bg-blue-500' : 'bg-slate-500'
                }`}
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-200">
                  {BOUT_EVENT_LABELS[ev.event_type] || ev.event_type}
                  {ev.athlete_name ? ` · ${ev.athlete_name}` : ''}
                </p>
                <p className="text-xs text-slate-500">
                  {ev.red_score}–{ev.blue_score} pts · GJ {ev.red_gam_jeom}–{ev.blue_gam_jeom}
                  {ev.round_clock_secs !== null && ev.round_clock_secs !== undefined
                    ? ` · Chrono ${Math.floor(Math.max(0, ev.round_clock_secs) / 60)}:${String(Math.max(0, ev.round_clock_secs) % 60).padStart(2, '0')}`
                    : ''}
                  {ev.recorded_by_name ? ` · par ${ev.recorded_by_name}` : ''}
                </p>
                {ev.note && <p className="mt-0.5 text-xs text-slate-400">{ev.note}</p>}
              </div>
              <span className="text-xs text-slate-500 tabular-nums shrink-0">{formatUtc(ev.occurred_at)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
