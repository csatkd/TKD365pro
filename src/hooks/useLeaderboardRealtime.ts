'use client';
import { useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

export interface FederalRankingEntry {
  id: string;
  athlete_name: string;
  club_name: string;
  competition_type: string;
  category_name: string;
  rank_position: number;
  previous_rank: number | null;
  rank_delta: number;
  total_points: number;
  points_earned_last: number;
  last_competition_id: string | null;
  last_published_at: string | null;
  updated_at: string;
}

export interface LeaderboardPublishEvent {
  competition_id: string;
  competition_name?: string;
  published_by?: string;
  athletes_notified?: number;
  created_at: string;
}

/**
 * Subscribes to realtime changes on `athlete_federal_rankings` and
 * `leaderboard_publish_log`. Calls `onRankingUpdate` when rankings change
 * and `onPublishEvent` when a new publish log entry is inserted.
 */
export function useLeaderboardRealtime(
  onRankingUpdate: (entries: FederalRankingEntry[]) => void,
  onPublishEvent?: (event: LeaderboardPublishEvent) => void,
  debounceMs = 500
) {
  const onRankingUpdateRef = useRef(onRankingUpdate);
  const onPublishEventRef = useRef(onPublishEvent);
  onRankingUpdateRef.current = onRankingUpdate;
  onPublishEventRef.current = onPublishEvent;

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFetchRef = useRef(false);

  const fetchRankings = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('athlete_federal_rankings')
      .select('id, athlete_name, club_name, competition_type, category_name, rank_position, previous_rank, rank_delta, total_points, points_earned_last, last_competition_id, last_published_at, updated_at')
      .order('competition_type')
      .order('category_name')
      .order('rank_position')
      .limit(500);

    if (data) {
      onRankingUpdateRef.current(data as FederalRankingEntry[]);
    }
  }, []);

  const scheduleFetch = useCallback(() => {
    if (pendingFetchRef.current) return;
    pendingFetchRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      await fetchRankings();
      pendingFetchRef.current = false;
    }, debounceMs);
  }, [fetchRankings, debounceMs]);

  useEffect(() => {
    const supabase = createClient();

    // Subscribe to ranking changes
    const rankingChannel = supabase
      .channel('realtime:leaderboard:rankings')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'athlete_federal_rankings' },
        () => {
          scheduleFetch();
        }
      )
      .subscribe();

    // Subscribe to publish log (new publish events)
    const publishChannel = supabase
      .channel('realtime:leaderboard:publish_log')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'leaderboard_publish_log' },
        (payload) => {
          if (onPublishEventRef.current && payload.new) {
            onPublishEventRef.current(payload.new as LeaderboardPublishEvent);
          }
          scheduleFetch();
        }
      )
      .subscribe();

    // Initial fetch
    fetchRankings();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      supabase.removeChannel(rankingChannel);
      supabase.removeChannel(publishChannel);
    };
  }, [fetchRankings, scheduleFetch]);
}
