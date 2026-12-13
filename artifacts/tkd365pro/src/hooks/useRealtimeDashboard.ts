'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

// ── Lightweight shapes for dashboard-level data ───────────────────────────────

export interface DashboardClub {
  id: string;
  name: string;
  ligue_name: string | null;
  city: string | null;
  status: string | null;
  total_athletes: number;
}

export interface DashboardUser {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  is_active: boolean;
  created_at: string | null;
}

export interface DashboardAthleteRanking {
  id: string;
  athlete_name: string;
  club_name: string | null;
  competition_type: string;
  category_name: string | null;
  rank_position: number;
  total_points: number;
  rank_delta: number;
}

export interface DashboardRealtimeState {
  /** Number of broadcasts currently in "sent" status (active/live) */
  activeBroadcastCount: number;
  /** Latest broadcast title for the banner */
  latestBroadcastTitle: string | null;
  /** Latest broadcast type */
  latestBroadcastType: string | null;
  /** Total athlete registrations (event_registrations) */
  totalRegistrations: number;
  /** Registrations added in the last 24 h */
  recentRegistrations: number;
  /** Total unread messages across all conversations */
  unreadMessageCount: number;
  /** Clubs fetched from the clubs table */
  clubs: DashboardClub[];
  /** Total club count */
  totalClubs: number;
  /** Users (user_profiles) fetched on mount */
  users: DashboardUser[];
  /** Total user count */
  totalUsers: number;
  /** Athlete federal rankings */
  athleteRankings: DashboardAthleteRanking[];
  /** Whether the initial data load is complete */
  ready: boolean;
}

const INITIAL_STATE: DashboardRealtimeState = {
  activeBroadcastCount: 0,
  latestBroadcastTitle: null,
  latestBroadcastType: null,
  totalRegistrations: 0,
  recentRegistrations: 0,
  unreadMessageCount: 0,
  clubs: [],
  totalClubs: 0,
  users: [],
  totalUsers: 0,
  athleteRankings: [],
  ready: false,
};

/**
 * Subscribes to Supabase realtime on:
 *  - `broadcasts`              → live broadcast status
 *  - `event_registrations`     → athlete registration counts
 *  - `messages`                → unread message counts
 *  - `clubs`                   → club list & count
 *  - `user_profiles`           → user list & count
 *  - `athlete_federal_rankings`→ athlete rankings
 *
 * All channels are set up in a single hook and cleaned up on unmount.
 * The returned state updates automatically without any page refresh.
 */
export function useRealtimeDashboard(userId?: string | null): DashboardRealtimeState {
  const [state, setState] = useState<DashboardRealtimeState>(INITIAL_STATE);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const fetchAll = useCallback(async () => {
    const supabase = createClient();

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [
      broadcastsRes,
      totalRegRes,
      recentRegRes,
      unreadRes,
      clubsRes,
      usersRes,
      rankingsRes,
    ] = await Promise.all([
      // Active (sent) broadcasts — use federation_broadcasts table
      supabase
        .from('federation_broadcasts')
        .select('id, subject, broadcast_type, sent_at')
        .eq('status', 'sent')
        .order('sent_at', { ascending: false })
        .limit(10),

      // Total registrations
      supabase
        .from('event_registrations')
        .select('id', { count: 'exact', head: true }),

      // Registrations in last 24 h
      supabase
        .from('event_registrations')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', yesterday),

      // Unread messages for current user (if logged in)
      userIdRef.current
        ? supabase
            .from('messages')
            .select('id', { count: 'exact', head: true })
            .neq('sender_id', userIdRef.current)
            .is('read_at', null)
        : Promise.resolve({ count: 0, error: null }),

      // Clubs
      supabase
        .from('clubs')
        .select('id, name, ligue_name, city, status')
        .order('name', { ascending: true })
        .limit(100),

      // Users (user_profiles)
      supabase
        .from('user_profiles')
        .select('id, full_name, email, role, is_active, created_at')
        .order('created_at', { ascending: false })
        .limit(200),

      // Athlete federal rankings
      supabase
        .from('athlete_federal_rankings')
        .select('id, athlete_name, club_name, competition_type, category_name, rank_position, total_points, rank_delta')
        .order('competition_type', { ascending: true })
        .order('rank_position', { ascending: true })
        .limit(500),
    ]);

    const broadcasts = broadcastsRes.data ?? [];
    const latest = broadcasts[0] ?? null;

    // Map clubs — count athletes separately if needed; use 0 as default
    const clubs: DashboardClub[] = (clubsRes.data ?? []).map((c: Record<string, unknown>) => ({
      id: String(c.id),
      name: String(c.name ?? ''),
      ligue_name: c.ligue_name ? String(c.ligue_name) : null,
      city: c.city ? String(c.city) : null,
      status: c.status ? String(c.status) : null,
      total_athletes: 0,
    }));

    // Map users
    const users: DashboardUser[] = (usersRes.data ?? []).map((u: Record<string, unknown>) => ({
      id: String(u.id),
      full_name: u.full_name ? String(u.full_name) : null,
      email: u.email ? String(u.email) : null,
      role: u.role ? String(u.role) : null,
      is_active: Boolean(u.is_active ?? true),
      created_at: u.created_at ? String(u.created_at) : null,
    }));

    // Map athlete rankings
    const athleteRankings: DashboardAthleteRanking[] = (rankingsRes.data ?? []).map(
      (r: Record<string, unknown>) => ({
        id: String(r.id),
        athlete_name: String(r.athlete_name ?? ''),
        club_name: r.club_name ? String(r.club_name) : null,
        competition_type: String(r.competition_type ?? ''),
        category_name: r.category_name ? String(r.category_name) : null,
        rank_position: Number(r.rank_position ?? 0),
        total_points: Number(r.total_points ?? 0),
        rank_delta: Number(r.rank_delta ?? 0),
      })
    );

    setState({
      activeBroadcastCount: broadcasts.length,
      latestBroadcastTitle: latest?.subject ?? null,
      latestBroadcastType: latest?.broadcast_type ?? null,
      totalRegistrations: totalRegRes.count ?? 0,
      recentRegistrations: recentRegRes.count ?? 0,
      unreadMessageCount: unreadRes.count ?? 0,
      clubs,
      totalClubs: clubs.length,
      users,
      totalUsers: users.length,
      athleteRankings,
      ready: true,
    });
  }, []);

  useEffect(() => {
    fetchAll();

    const supabase = createClient();

    // Channel 1: federation_broadcasts
    const broadcastChannel = supabase
      .channel('rt:dashboard:federation_broadcasts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'federation_broadcasts' }, () => {
        fetchAll();
      })
      .subscribe();

    // Channel 2: event_registrations
    const registrationsChannel = supabase
      .channel('rt:dashboard:event_registrations')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_registrations' }, () => {
        fetchAll();
      })
      .subscribe();

    // Channel 3: messages
    const messagesChannel = supabase
      .channel('rt:dashboard:messages')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {
        fetchAll();
      })
      .subscribe();

    // Channel 4: clubs
    const clubsChannel = supabase
      .channel('rt:dashboard:clubs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clubs' }, () => {
        fetchAll();
      })
      .subscribe();

    // Channel 5: user_profiles
    const usersChannel = supabase
      .channel('rt:dashboard:user_profiles')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_profiles' }, () => {
        fetchAll();
      })
      .subscribe();

    // Channel 6: athlete_federal_rankings
    const rankingsChannel = supabase
      .channel('rt:dashboard:athlete_federal_rankings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'athlete_federal_rankings' }, () => {
        fetchAll();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(broadcastChannel);
      supabase.removeChannel(registrationsChannel);
      supabase.removeChannel(messagesChannel);
      supabase.removeChannel(clubsChannel);
      supabase.removeChannel(usersChannel);
      supabase.removeChannel(rankingsChannel);
    };
  }, [fetchAll]);

  return state;
}
