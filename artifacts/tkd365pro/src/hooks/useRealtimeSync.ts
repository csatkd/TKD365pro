'use client';
import { useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';

type RealtimeTable =
  | 'athletes'
  | 'competitions' |'formations' |'match_scores' |'participation_fees' |'event_registrations' |'notifications' |'kyorugi_matches' |'kyorugi_registrations' |'tkd_events' |'competition_brackets' |'bracket_matches' |'poomsae_scores' |'athlete_competition_entries' |'athlete_belt_history' |'athlete_club_transfers'
  | 'tatami_sessions' | 'tatami_match_slots' | 'athlete_tatami_assignments'
  | 'pss_data_feeds' | 'event_leaderboards' | 'live_match_scores'
  | 'bracket_progressions' | 'competition_final_results' | 'grade_passages'
  | 'clubs' | 'ligues' | 'user_profiles' | 'athlete_federal_rankings';

// ─── Cache store (module-level, shared across hook instances) ─────────────────
const tableCache = new Map<string, { data: unknown[]; ts: number }>();
const CACHE_TTL_MS = 30_000; // 30 s

export function getCachedTable<T>(table: string): T[] | null {
  const entry = tableCache.get(table);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) { tableCache.delete(table); return null; }
  return entry.data as T[];
}

export function setCachedTable<T>(table: string, data: T[]): void {
  tableCache.set(table, { data: data as unknown[], ts: Date.now() });
}

export function invalidateCachedTable(table: string): void {
  tableCache.delete(table);
}

// ─── Original hooks (preserved) ───────────────────────────────────────────────

/**
 * Subscribes to Supabase real-time changes on a given table and calls
 * `onRefresh` whenever an INSERT, UPDATE, or DELETE event fires.
 * The subscription is cleaned up automatically on unmount.
 */
export function useRealtimeSync(table: RealtimeTable, onRefresh: () => void) {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`realtime:${table}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => {
          onRefreshRef.current();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [table]);
}

/**
 * Subscribes to Supabase real-time changes on multiple tables simultaneously.
 * Calls `onRefresh` with the table name whenever any of the tables change.
 * All subscriptions are cleaned up automatically on unmount.
 */
export function useMultiRealtimeSync(
  tables: RealtimeTable[],
  onRefresh: (table: RealtimeTable) => void
) {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!tables.length) return;
    const supabase = createClient();
    const channels = tables.map((table) => {
      const channel = supabase
        .channel(`realtime:multi:${table}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          () => {
            onRefreshRef.current(table);
          }
        )
        .subscribe();
      return channel;
    });

    return () => {
      channels.forEach((ch) => supabase.removeChannel(ch));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables.join(',')]);
}

// ─── New: Debounced realtime hook ─────────────────────────────────────────────

/**
 * Like `useRealtimeSync` but debounces rapid-fire events so `onRefresh` is
 * called at most once per `debounceMs` window (default 300 ms).
 * Pending payload changes are batched and delivered together.
 */
export function useDebouncedRealtimeSync(
  table: RealtimeTable,
  onRefresh: (payloads: unknown[]) => void,
  debounceMs = 300
) {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchRef = useRef<unknown[]>([]);

  const flush = useCallback(() => {
    if (batchRef.current.length === 0) return;
    const payloads = [...batchRef.current];
    batchRef.current = [];
    onRefreshRef.current(payloads);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`realtime:debounced:${table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        batchRef.current.push(payload);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(flush, debounceMs);
      })
      .subscribe();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      batchRef.current = [];
      supabase.removeChannel(channel);
    };
  }, [table, debounceMs, flush]);
}

// ─── New: Multi-table debounced + batched hook ────────────────────────────────

/**
 * Subscribes to multiple tables with a shared debounce window.
 * All events that arrive within `debounceMs` are batched per table and
 * delivered as a map `{ [table]: payload[] }` to `onBatch`.
 */
export function useBatchedRealtimeSync(
  tables: RealtimeTable[],
  onBatch: (batch: Partial<Record<RealtimeTable, unknown[]>>) => void,
  debounceMs = 400
) {
  const onBatchRef = useRef(onBatch);
  onBatchRef.current = onBatch;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchRef = useRef<Partial<Record<RealtimeTable, unknown[]>>>({});

  const flush = useCallback(() => {
    const batch = { ...batchRef.current };
    batchRef.current = {};
    if (Object.keys(batch).length > 0) onBatchRef.current(batch);
  }, []);

  useEffect(() => {
    if (!tables.length) return;
    const supabase = createClient();
    const channels = tables.map((table) =>
      supabase
        .channel(`realtime:batched:${table}`)
        .on('postgres_changes', { event: '*', schema: 'public', table }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          if (!batchRef.current[table]) batchRef.current[table] = [];
          batchRef.current[table]!.push(payload);
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(flush, debounceMs);
        })
        .subscribe()
    );

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      batchRef.current = {};
      channels.forEach((ch) => supabase.removeChannel(ch));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables.join(','), debounceMs, flush]);
}
