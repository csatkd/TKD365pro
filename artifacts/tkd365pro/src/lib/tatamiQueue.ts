export interface TatamiQueueEntry {
  id: string;
  tatami_number: number;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  scheduled_time: string;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  called_at?: string | null;
}

export interface TatamiQueue {
  tatamiNumber: number;
  active: TatamiQueueEntry | null;
  called: TatamiQueueEntry | null;
  next: TatamiQueueEntry | null;
  waiting: TatamiQueueEntry[];
  conflict: boolean;
}

export function buildTatamiQueues(slots: TatamiQueueEntry[]): TatamiQueue[] {
  const tatamiNumbers = [...new Set(slots.map(slot => slot.tatami_number))]
    .filter(Number.isFinite)
    .sort((a, b) => a - b);

  return tatamiNumbers.map(tatamiNumber => {
    const ordered = slots
      .filter(slot => slot.tatami_number === tatamiNumber && slot.slot_status !== 'cancelled')
      .sort((a, b) => {
        const timeDifference = Date.parse(a.scheduled_time) - Date.parse(b.scheduled_time);
        return (Number.isFinite(timeDifference) ? timeDifference : 0)
          || a.match_id.localeCompare(b.match_id);
      });
    const activeSlots = ordered.filter(slot => slot.slot_status === 'in_progress');
    const scheduledSlots = ordered.filter(slot => slot.slot_status === 'scheduled');
    const calledSlots = scheduledSlots.filter(slot => Boolean(slot.called_at));
    const availableSlots = scheduledSlots.filter(slot => !slot.called_at);
    const called = calledSlots[0] ?? null;

    return {
      tatamiNumber,
      active: activeSlots[0] ?? null,
      called,
      next: called ?? availableSlots[0] ?? null,
      waiting: called ? availableSlots : availableSlots.slice(1),
      conflict: activeSlots.length > 1
        || calledSlots.length > 1
        || (activeSlots.length > 0 && calledSlots.length > 0),
    };
  });
}
