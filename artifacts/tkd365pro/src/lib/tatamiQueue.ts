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
  // Group once; keep cancelled-only tatamis visible and parse each time once.
  const groups = new Map<number, { slot: TatamiQueueEntry; time: number }[]>();
  for (const slot of slots) {
    if (!Number.isFinite(slot.tatami_number)) continue;
    let group = groups.get(slot.tatami_number);
    if (!group) {
      group = [];
      groups.set(slot.tatami_number, group);
    }
    if (slot.slot_status !== 'cancelled') {
      const time = Date.parse(slot.scheduled_time);
      group.push({ slot, time: Number.isFinite(time) ? time : Infinity });
    }
  }

  return [...groups.entries()].sort(([a], [b]) => a - b).map(([tatamiNumber, group]) => {
    const ordered = group.sort((a, b) => a.time - b.time
      || a.slot.match_id.localeCompare(b.slot.match_id)).map(entry => entry.slot);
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
