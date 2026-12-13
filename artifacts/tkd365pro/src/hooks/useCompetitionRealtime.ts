'use client';
import { useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

/**
 * Tables watched for competition-day live updates.
 * - referee_bouts          → score submissions (kyorugi / poomsae)
 * - referee_poomsae_scores → poomsae judge scores
 * - tatami_sessions        → tatami status + live scores
 * - tatami_match_slots     → match scheduling / status changes
 * - referee_assignments    → tatami / referee assignments
 */
export type CompetitionRealtimeEvent =
  | 'scores'        // referee_bouts + referee_poomsae_scores
  | 'match_status'  // tatami_match_slots
  | 'tatami'        // tatami_sessions
  | 'assignments';  // referee_assignments

export interface CompetitionRealtimeCallbacks {
  /** Called when a score is submitted or updated (referee_bouts / referee_poomsae_scores) */
  onScoreChange?: () => void;
  /** Called when a match slot status changes (tatami_match_slots) */
  onMatchStatusChange?: () => void;
  /** Called when a tatami session changes (tatami_sessions) */
  onTatamiChange?: () => void;
  /** Called when a referee assignment changes (referee_assignments) */
  onAssignmentChange?: () => void;
  /** Generic fallback — called for every event if the specific callback is not provided */
  onAnyChange?: (event: CompetitionRealtimeEvent) => void;
}

/**
 * Subscribes to all competition-day realtime events for a given competition.
 * Each table gets its own Supabase channel so filters can be applied per-table.
 * All channels are cleaned up automatically on unmount or when `competitionId` changes.
 *
 * @param competitionId  The competition UUID to filter on (pass null/undefined to skip)
 * @param callbacks      Object of per-event callbacks
 */
export function useCompetitionRealtime(
  competitionId: string | null | undefined,
  callbacks: CompetitionRealtimeCallbacks
) {
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const fire = useCallback((event: CompetitionRealtimeEvent) => {
    switch (event) {
      case 'scores':
        cbRef.current.onScoreChange?.() ?? cbRef.current.onAnyChange?.(event);
        break;
      case 'match_status':
        cbRef.current.onMatchStatusChange?.() ?? cbRef.current.onAnyChange?.(event);
        break;
      case 'tatami':
        cbRef.current.onTatamiChange?.() ?? cbRef.current.onAnyChange?.(event);
        break;
      case 'assignments':
        cbRef.current.onAssignmentChange?.() ?? cbRef.current.onAnyChange?.(event);
        break;
    }
    // Always call onAnyChange if provided (in addition to specific callback)
    if (event !== 'scores' || !cbRef.current.onScoreChange) {
      // already fired above
    }
    cbRef.current.onAnyChange?.(event);
  }, []);

  useEffect(() => {
    if (!competitionId) return;

    const supabase = createClient();
    const compFilter = `competition_id=eq.${competitionId}`;

    // ── Channel 1: referee_bouts (score submissions) ──────────────────────────
    const boutsChannel = supabase
      .channel(`comp-rt:bouts:${competitionId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'referee_bouts',
        filter: compFilter,
      }, () => {
        cbRef.current.onScoreChange?.();
        cbRef.current.onAnyChange?.('scores');
      })
      .subscribe();

    // ── Channel 2: referee_poomsae_scores (poomsae judge scores) ─────────────
    // No competition_id filter on this table — filter by bout_id is not feasible
    // here, so we subscribe broadly and let the callback decide what to refresh.
    const poomsaeChannel = supabase
      .channel(`comp-rt:poomsae:${competitionId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'referee_poomsae_scores',
      }, () => {
        cbRef.current.onScoreChange?.();
        cbRef.current.onAnyChange?.('scores');
      })
      .subscribe();

    // ── Channel 3: tatami_match_slots (match status changes) ─────────────────
    const slotsChannel = supabase
      .channel(`comp-rt:slots:${competitionId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'tatami_match_slots',
        filter: compFilter,
      }, () => {
        cbRef.current.onMatchStatusChange?.();
        cbRef.current.onAnyChange?.('match_status');
      })
      .subscribe();

    // ── Channel 4: tatami_sessions (tatami assignments + live scores) ─────────
    const sessionsChannel = supabase
      .channel(`comp-rt:sessions:${competitionId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'tatami_sessions',
        filter: compFilter,
      }, () => {
        cbRef.current.onTatamiChange?.();
        cbRef.current.onAnyChange?.('tatami');
      })
      .subscribe();

    // ── Channel 5: referee_assignments (tatami / referee assignments) ─────────
    const assignmentsChannel = supabase
      .channel(`comp-rt:assignments:${competitionId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'referee_assignments',
        filter: compFilter,
      }, () => {
        cbRef.current.onAssignmentChange?.();
        cbRef.current.onAnyChange?.('assignments');
      })
      .subscribe();

    return () => {
      supabase.removeChannel(boutsChannel);
      supabase.removeChannel(poomsaeChannel);
      supabase.removeChannel(slotsChannel);
      supabase.removeChannel(sessionsChannel);
      supabase.removeChannel(assignmentsChannel);
    };
  }, [competitionId, fire]);
}
