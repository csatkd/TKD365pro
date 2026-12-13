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

export interface ClubMedalEntry {
  id: string;
  competition_id: string;
  club_id: string | null;
  club_name: string;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_medals?: number;
  total_points: number;
  athletes_count?: number;
  rank_position?: number;
  last_updated_at?: string;
}

export interface LiveMatchResultEntry {
  id: string;
  competition_id: string | null;
  bout_type: 'kyorugi' | 'poomsae' | 'casse';
  bout_status: 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
  category_name: string | null;
  red_athlete_name: string | null;
  red_club: string | null;
  red_score: number;
  blue_athlete_name: string | null;
  blue_club: string | null;
  blue_score: number;
  winner: 'red' | 'blue' | 'draw' | 'none';
  created_at: string | null;
  ended_at: string | null;
}

/**
 * Subscribes to realtime changes on `athlete_federal_rankings`,
 * `leaderboard_publish_log`, `referee_bouts`, `kyorugi_final_results`,
 * `poomsae_final_results`, and `casse_final_results`.
 * Calls `onRankingUpdate` when rankings change,
 * `onPublishEvent` when a new publish log entry is inserted,
 * and `onMatchResultUpdate` when live match results change.
 */
export function useLeaderboardRealtime(
  onRankingUpdate: (entries: FederalRankingEntry[]) => void,
  onPublishEvent?: (event: LeaderboardPublishEvent) => void,
  debounceMs = 500,
  onMatchResultUpdate?: (entries: LiveMatchResultEntry[]) => void,
  onClubLeaderboardUpdate?: (entries: ClubMedalEntry[]) => void
) {
  const onRankingUpdateRef = useRef(onRankingUpdate);
  const onPublishEventRef = useRef(onPublishEvent);
  const onMatchResultUpdateRef = useRef(onMatchResultUpdate);
  const onClubLeaderboardUpdateRef = useRef(onClubLeaderboardUpdate);
  onRankingUpdateRef.current = onRankingUpdate;
  onPublishEventRef.current = onPublishEvent;
  onMatchResultUpdateRef.current = onMatchResultUpdate;
  onClubLeaderboardUpdateRef.current = onClubLeaderboardUpdate;

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFetchRef = useRef(false);
  const matchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingMatchFetchRef = useRef(false);
  const clubTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingClubFetchRef = useRef(false);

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

  const fetchMatchResults = useCallback(async () => {
    if (!onMatchResultUpdateRef.current) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('referee_bouts')
      .select('id, competition_id, bout_type, bout_status, category_name, red_athlete_name, red_club, red_score, blue_athlete_name, blue_club, blue_score, winner, created_at, ended_at')
      .in('bout_status', ['completed', 'in_progress'])
      .order('created_at', { ascending: false })
      .limit(50);

    if (data && onMatchResultUpdateRef.current) {
      onMatchResultUpdateRef.current(data as LiveMatchResultEntry[]);
    }
  }, []);

  const fetchClubLeaderboard = useCallback(async () => {
    if (!onClubLeaderboardUpdateRef.current) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('club_medal_leaderboard')
      .select('id, competition_id, club_id, club_name, gold_medals, silver_medals, bronze_medals, total_medals, total_points, athletes_count, rank_position, last_updated_at')
      .order('gold_medals', { ascending: false })
      .order('silver_medals', { ascending: false })
      .order('bronze_medals', { ascending: false })
      .limit(50);

    if (data && onClubLeaderboardUpdateRef.current) {
      onClubLeaderboardUpdateRef.current(data as ClubMedalEntry[]);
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

  const scheduleMatchFetch = useCallback(() => {
    if (pendingMatchFetchRef.current) return;
    pendingMatchFetchRef.current = true;
    if (matchTimerRef.current) clearTimeout(matchTimerRef.current);
    matchTimerRef.current = setTimeout(async () => {
      await fetchMatchResults();
      pendingMatchFetchRef.current = false;
    }, debounceMs);
  }, [fetchMatchResults, debounceMs]);

  const scheduleClubFetch = useCallback(() => {
    if (pendingClubFetchRef.current) return;
    pendingClubFetchRef.current = true;
    if (clubTimerRef.current) clearTimeout(clubTimerRef.current);
    clubTimerRef.current = setTimeout(async () => {
      await fetchClubLeaderboard();
      pendingClubFetchRef.current = false;
    }, debounceMs);
  }, [fetchClubLeaderboard, debounceMs]);

  useEffect(() => {
    const supabase = createClient();

    // Subscribe to ranking changes
    const rankingChannel = supabase
      .channel('realtime:leaderboard:rankings')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'athlete_federal_rankings' },
        () => { scheduleFetch(); }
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

    // Subscribe to live match results (referee_bouts)
    const boutChannel = supabase
      .channel('realtime:leaderboard:referee_bouts')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'referee_bouts' },
        () => {
          scheduleMatchFetch();
          scheduleClubFetch();
        }
      )
      .subscribe();

    // Subscribe to kyorugi final results
    const kyorugiChannel = supabase
      .channel('realtime:leaderboard:kyorugi_final_results')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'kyorugi_final_results' },
        () => {
          scheduleMatchFetch();
          scheduleClubFetch();
          scheduleFetch();
        }
      )
      .subscribe();

    // Subscribe to poomsae final results
    const poomsaeChannel = supabase
      .channel('realtime:leaderboard:poomsae_final_results')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'poomsae_final_results' },
        () => {
          scheduleMatchFetch();
          scheduleClubFetch();
          scheduleFetch();
        }
      )
      .subscribe();

    // Subscribe to casse final results
    const casseChannel = supabase
      .channel('realtime:leaderboard:casse_final_results')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'casse_final_results' },
        () => {
          scheduleMatchFetch();
          scheduleClubFetch();
          scheduleFetch();
        }
      )
      .subscribe();

    // Subscribe to club medal leaderboard
    const clubChannel = supabase
      .channel('realtime:leaderboard:club_medal_leaderboard')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'club_medal_leaderboard' },
        () => { scheduleClubFetch(); }
      )
      .subscribe();

    // Initial fetches
    fetchRankings();
    fetchMatchResults();
    fetchClubLeaderboard();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (matchTimerRef.current) clearTimeout(matchTimerRef.current);
      if (clubTimerRef.current) clearTimeout(clubTimerRef.current);
      supabase.removeChannel(rankingChannel);
      supabase.removeChannel(publishChannel);
      supabase.removeChannel(boutChannel);
      supabase.removeChannel(kyorugiChannel);
      supabase.removeChannel(poomsaeChannel);
      supabase.removeChannel(casseChannel);
      supabase.removeChannel(clubChannel);
    };
  }, [fetchRankings, fetchMatchResults, fetchClubLeaderboard, scheduleFetch, scheduleMatchFetch, scheduleClubFetch]);
}
