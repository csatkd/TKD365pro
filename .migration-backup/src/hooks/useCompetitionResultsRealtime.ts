'use client';
import { useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

/**
 * Event types emitted by the live-competition-results realtime subscription.
 * - 'final_results'     → competition_final_results (generic results table)
 * - 'kyorugi_results'   → kyorugi_final_results (podium / score changes)
 * - 'poomsae_results'   → poomsae_final_results (podium / score changes)
 * - 'casse_results'     → casse_final_results   (podium / score changes)
 * - 'medal_leaderboard' → club_medal_leaderboard (medal counts per club)
 * - 'ring_sync'         → referee_ring_sync      (live ring scores)
 * - 'workflow'          → competition_workflow_states (competition status)
 */
export type CompetitionResultsEvent =
  | 'final_results' |'kyorugi_results' |'poomsae_results' |'casse_results' |'medal_leaderboard' |'ring_sync' |'workflow';

export interface CompetitionResultsCallbacks {
  /** Called when competition_final_results changes (any discipline) */
  onFinalResultsChange?: () => void;
  /** Called when kyorugi_final_results changes (podium / score update) */
  onKyorugiResultsChange?: () => void;
  /** Called when poomsae_final_results changes */
  onPoomsaeResultsChange?: () => void;
  /** Called when casse_final_results changes */
  onCasseResultsChange?: () => void;
  /** Called when club_medal_leaderboard changes (medal counts) */
  onMedalLeaderboardChange?: () => void;
  /** Called when referee_ring_sync changes (live ring scores) */
  onRingSyncChange?: (payload: any) => void;
  /** Called when competition_workflow_states changes */
  onWorkflowChange?: () => void;
  /** Generic fallback — called for every event */
  onAnyChange?: (event: CompetitionResultsEvent) => void;
  /** Called when the subscription status changes */
  onConnectionChange?: (connected: boolean) => void;
}

/**
 * Subscribes to all live competition result channels for a given competition.
 *
 * Channels created (one per table for independent filtering):
 *  1. competition_final_results   — filtered by competition_id
 *  2. kyorugi_final_results       — filtered by competition_id
 *  3. poomsae_final_results       — filtered by competition_id
 *  4. casse_final_results         — filtered by competition_id
 *  5. club_medal_leaderboard      — filtered by competition_id
 *  6. referee_ring_sync           — filtered by competition_id
 *  7. competition_workflow_states — filtered by competition_id
 *
 * All channels are cleaned up automatically on unmount or when `competitionId` changes.
 */
export function useCompetitionResultsRealtime(
  competitionId: string | null | undefined,
  callbacks: CompetitionResultsCallbacks
) {
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const fire = useCallback((event: CompetitionResultsEvent, payload?: any) => {
    switch (event) {
      case 'final_results':
        cbRef.current.onFinalResultsChange?.();
        break;
      case 'kyorugi_results':
        cbRef.current.onKyorugiResultsChange?.();
        break;
      case 'poomsae_results':
        cbRef.current.onPoomsaeResultsChange?.();
        break;
      case 'casse_results':
        cbRef.current.onCasseResultsChange?.();
        break;
      case 'medal_leaderboard':
        cbRef.current.onMedalLeaderboardChange?.();
        break;
      case 'ring_sync':
        cbRef.current.onRingSyncChange?.(payload);
        break;
      case 'workflow':
        cbRef.current.onWorkflowChange?.();
        break;
    }
    cbRef.current.onAnyChange?.(event);
  }, []);

  useEffect(() => {
    if (!competitionId) return;

    const supabase = createClient();
    const compFilter = `competition_id=eq.${competitionId}`;

    // ── Channel 1: competition_final_results ──────────────────────────────────
    const finalResultsChannel = supabase
      .channel(`results-rt:final:${competitionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competition_final_results',
        filter: compFilter,
      }, () => fire('final_results'))
      .subscribe((status) => {
        cbRef.current.onConnectionChange?.(status === 'SUBSCRIBED');
      });

    // ── Channel 2: kyorugi_final_results ─────────────────────────────────────
    const kyorugiResultsChannel = supabase
      .channel(`results-rt:kyorugi:${competitionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'kyorugi_final_results',
        filter: compFilter,
      }, () => fire('kyorugi_results'))
      .subscribe();

    // ── Channel 3: poomsae_final_results ─────────────────────────────────────
    const poomsaeResultsChannel = supabase
      .channel(`results-rt:poomsae:${competitionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'poomsae_final_results',
        filter: compFilter,
      }, () => fire('poomsae_results'))
      .subscribe();

    // ── Channel 4: casse_final_results ───────────────────────────────────────
    const casseResultsChannel = supabase
      .channel(`results-rt:casse:${competitionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'casse_final_results',
        filter: compFilter,
      }, () => fire('casse_results'))
      .subscribe();

    // ── Channel 5: club_medal_leaderboard ────────────────────────────────────
    const medalLeaderboardChannel = supabase
      .channel(`results-rt:medals:${competitionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'club_medal_leaderboard',
        filter: compFilter,
      }, () => fire('medal_leaderboard'))
      .subscribe();

    // ── Channel 6: referee_ring_sync (live ring scores) ───────────────────────
    const ringSyncChannel = supabase
      .channel(`results-rt:rings:${competitionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'referee_ring_sync',
        filter: compFilter,
      }, (payload) => fire('ring_sync', payload))
      .subscribe();

    // ── Channel 7: competition_workflow_states ────────────────────────────────
    const workflowChannel = supabase
      .channel(`results-rt:workflow:${competitionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competition_workflow_states',
        filter: compFilter,
      }, () => fire('workflow'))
      .subscribe();

    return () => {
      supabase.removeChannel(finalResultsChannel);
      supabase.removeChannel(kyorugiResultsChannel);
      supabase.removeChannel(poomsaeResultsChannel);
      supabase.removeChannel(casseResultsChannel);
      supabase.removeChannel(medalLeaderboardChannel);
      supabase.removeChannel(ringSyncChannel);
      supabase.removeChannel(workflowChannel);
    };
  }, [competitionId, fire]);
}
