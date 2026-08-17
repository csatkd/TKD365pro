'use client';
import { useEffect, useRef, useCallback, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

export type BracketRealtimeEvent =
  | 'brackets'            // competition_brackets status / generation changes
  | 'bracket_matches'     // individual bracket_matches advancement changes
  | 'bracket_advancement' // bracket_advancement_log new entries
  | 'registrations'       // event_registrations count changes
  | 'competitions'        // competitions state/status changes
  | 'entries';            // athlete_competition_entries changes

export interface BracketRealtimeCallbacks {
  /** Called when a bracket is generated, updated, or its status changes */
  onBracketChange?: () => void;
  /** Called when a bracket_match is advanced (winner set, next match updated) */
  onBracketMatchChange?: () => void;
  /** Called when a registration is added, confirmed, or cancelled */
  onRegistrationChange?: () => void;
  /** Called when a competition status/state changes */
  onCompetitionChange?: () => void;
  /** Called when an athlete competition entry changes */
  onEntryChange?: () => void;
  /** Generic fallback — called for every event */
  onAnyChange?: (event: BracketRealtimeEvent) => void;
}

/**
 * Subscribes to Supabase realtime for bracket/registration/competition changes.
 * Optionally scoped to a specific competition via `competitionId`.
 * All channels are cleaned up on unmount or when `competitionId` changes.
 */
export function useRealtimeBrackets(
  callbacks: BracketRealtimeCallbacks,
  competitionId?: string | null
) {
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    const supabase = createClient();
    const compFilter = competitionId ? `competition_id=eq.${competitionId}` : undefined;

    // ── Channel 1: competition_brackets ──────────────────────────────────────
    const bracketsChannel = supabase
      .channel(`rt:brackets:${competitionId ?? 'all'}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competition_brackets',
        ...(compFilter ? { filter: compFilter } : {}),
      }, () => {
        cbRef.current.onBracketChange?.();
        cbRef.current.onAnyChange?.('brackets');
      })
      .subscribe();

    // ── Channel 2: bracket_matches (individual match advancement) ─────────────
    const bracketMatchesChannel = supabase
      .channel(`rt:bracket_matches:${competitionId ?? 'all'}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'bracket_matches',
        ...(compFilter ? { filter: compFilter } : {}),
      }, () => {
        cbRef.current.onBracketMatchChange?.();
        cbRef.current.onBracketChange?.(); // also trigger general bracket refresh
        cbRef.current.onAnyChange?.('bracket_matches');
      })
      .subscribe();

    // ── Channel 3: bracket_advancement_log (new advancement events) ───────────
    const advancementChannel = supabase
      .channel(`rt:bracket_advancement_log:${competitionId ?? 'all'}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'bracket_advancement_log',
        ...(compFilter ? { filter: compFilter } : {}),
      }, () => {
        cbRef.current.onBracketMatchChange?.();
        cbRef.current.onAnyChange?.('bracket_advancement');
      })
      .subscribe();

    // ── Channel 4: event_registrations ───────────────────────────────────────
    const registrationsChannel = supabase
      .channel(`rt:event_registrations:${competitionId ?? 'all'}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'event_registrations',
      }, () => {
        cbRef.current.onRegistrationChange?.();
        cbRef.current.onAnyChange?.('registrations');
      })
      .subscribe();

    // ── Channel 5: competitions ───────────────────────────────────────────────
    const competitionsChannel = supabase
      .channel(`rt:competitions:${competitionId ?? 'all'}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competitions',
        ...(competitionId ? { filter: `id=eq.${competitionId}` } : {}),
      }, () => {
        cbRef.current.onCompetitionChange?.();
        cbRef.current.onAnyChange?.('competitions');
      })
      .subscribe();

    // ── Channel 6: athlete_competition_entries ────────────────────────────────
    const entriesChannel = supabase
      .channel(`rt:athlete_competition_entries:${competitionId ?? 'all'}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'athlete_competition_entries',
      }, () => {
        cbRef.current.onEntryChange?.();
        cbRef.current.onAnyChange?.('entries');
      })
      .subscribe();

    return () => {
      supabase.removeChannel(bracketsChannel);
      supabase.removeChannel(bracketMatchesChannel);
      supabase.removeChannel(advancementChannel);
      supabase.removeChannel(registrationsChannel);
      supabase.removeChannel(competitionsChannel);
      supabase.removeChannel(entriesChannel);
    };
  }, [competitionId]);
}

// ─── Realtime indicator state ─────────────────────────────────────────────────

export interface RealtimeIndicatorState {
  /** Whether any realtime event has fired since last reset */
  hasUpdate: boolean;
  /** Timestamp of last update */
  lastUpdatedAt: Date | null;
  /** Which table triggered the last update */
  lastTable: BracketRealtimeEvent | null;
  /** Reset the indicator (call after data refresh) */
  reset: () => void;
}

/**
 * Returns a live indicator state that tracks when realtime events arrive.
 * Useful for showing "live" badges or "updated X seconds ago" labels.
 */
export function useRealtimeIndicator(): [
  RealtimeIndicatorState,
  (event: BracketRealtimeEvent) => void
] {
  const [state, setState] = useState<Omit<RealtimeIndicatorState, 'reset'>>({
    hasUpdate: false,
    lastUpdatedAt: null,
    lastTable: null,
  });

  const trigger = useCallback((event: BracketRealtimeEvent) => {
    setState({ hasUpdate: true, lastUpdatedAt: new Date(), lastTable: event });
  }, []);

  const reset = useCallback(() => {
    setState(s => ({ ...s, hasUpdate: false }));
  }, []);

  return [{ ...state, reset }, trigger];
}
