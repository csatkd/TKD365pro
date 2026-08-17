'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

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
  ready: false,
};

/**
 * Subscribes to Supabase realtime on:
 *  - `broadcasts`          → live broadcast status
 *  - `event_registrations` → athlete registration counts
 *  - `messages`            → unread message counts
 *
 * All three channels are set up in a single hook and cleaned up on unmount.
 * The returned state updates automatically without any page refresh.
 */
export function useRealtimeDashboard(userId?: string | null): DashboardRealtimeState {
  const [state, setState] = useState<DashboardRealtimeState>(INITIAL_STATE);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const fetchAll = useCallback(async () => {
    const supabase = createClient();

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [broadcastsRes, totalRegRes, recentRegRes, unreadRes] = await Promise.all([
      // Active (sent) broadcasts
      supabase
        .from('broadcasts')
        .select('id, title, broadcast_type, sent_at')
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
    ]);

    const broadcasts = broadcastsRes.data ?? [];
    const latest = broadcasts[0] ?? null;

    setState({
      activeBroadcastCount: broadcasts.length,
      latestBroadcastTitle: latest?.title ?? null,
      latestBroadcastType: latest?.broadcast_type ?? null,
      totalRegistrations: totalRegRes.count ?? 0,
      recentRegistrations: recentRegRes.count ?? 0,
      unreadMessageCount: unreadRes.count ?? 0,
      ready: true,
    });
  }, []);

  useEffect(() => {
    fetchAll();

    const supabase = createClient();

    // Channel 1: broadcasts
    const broadcastChannel = supabase
      .channel('rt:dashboard:broadcasts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'broadcasts' }, () => {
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

    return () => {
      supabase.removeChannel(broadcastChannel);
      supabase.removeChannel(registrationsChannel);
      supabase.removeChannel(messagesChannel);
    };
  }, [fetchAll]);

  return state;
}
