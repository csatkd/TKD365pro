'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import TopBar from '@/components/TopBar';
import { Hash, Send, Users, AlertTriangle, Settings, Loader2, MessageSquare, Radio, Gavel, CalendarClock, ChevronRight, RefreshCw, CheckCircle2, AlertCircle, Info,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface StaffChannel {
  id: string;
  name: string;
  description: string | null;
  channel_type: 'judge_assignments' | 'disputes' | 'event_operations' | 'general';
  allowed_roles: string[];
  is_active: boolean;
  created_at: string;
}

interface ChannelMessage {
  id: string;
  channel_id: string;
  sender_id: string;
  content: string;
  message_type: 'text' | 'system' | 'alert' | 'resolution';
  metadata: Record<string, any>;
  is_edited: boolean;
  created_at: string;
  user_profiles?: {
    id: string;
    full_name: string;
    role: string;
    tkd_code: string | null;
  };
}

interface ChannelMember {
  user_id: string;
  last_read_at: string;
  user_profiles?: {
    id: string;
    full_name: string;
    role: string;
    tkd_code: string | null;
  };
}

// ─── Constants ────────────────────────────────────────────────────────────────

const channelIcons: Record<string, React.ReactNode> = {
  judge_assignments: <Gavel size={16} />,
  disputes: <AlertTriangle size={16} />,
  event_operations: <CalendarClock size={16} />,
  general: <Radio size={16} />,
};

const channelColors: Record<string, string> = {
  judge_assignments: 'text-amber-600 bg-amber-50 border-amber-200',
  disputes: 'text-red-600 bg-red-50 border-red-200',
  event_operations: 'text-blue-600 bg-blue-50 border-blue-200',
  general: 'text-primary-600 bg-primary-50 border-primary-200',
};

const channelBadgeColors: Record<string, string> = {
  judge_assignments: 'bg-amber-100 text-amber-700',
  disputes: 'bg-red-100 text-red-700',
  event_operations: 'bg-blue-100 text-blue-700',
  general: 'bg-primary-100 text-primary-700',
};

const channelTypeLabels: Record<string, string> = {
  judge_assignments: 'Désignations',
  disputes: 'Litiges',
  event_operations: 'Opérations',
  general: 'Général',
};

const msgTypeStyles: Record<string, string> = {
  text: '',
  system: 'italic text-navy-400',
  alert: 'text-red-700 font-600',
  resolution: 'text-green-700 font-600',
};

const msgTypeIcons: Record<string, React.ReactNode> = {
  system: <Info size={12} className="text-navy-400 shrink-0 mt-0.5" />,
  alert: <AlertCircle size={12} className="text-red-500 shrink-0 mt-0.5" />,
  resolution: <CheckCircle2 size={12} className="text-green-500 shrink-0 mt-0.5" />,
};

const roleLabels: Record<string, string> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
};

const roleColors: Record<string, string> = {
  federation: 'bg-primary-100 text-primary-700',
  ligue: 'bg-blue-100 text-blue-700',
  maitre: 'bg-red-100 text-red-700',
  club: 'bg-secondary-100 text-secondary-700',
  coach: 'bg-purple-100 text-purple-700',
  arbitre: 'bg-amber-100 text-amber-700',
  athlete: 'bg-navy-100 text-navy-700',
};

function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 1) return "À l'instant";
  if (diffMins < 60) return `il y a ${diffMins}min`;
  if (diffHours < 24) return `il y a ${diffHours}h`;
  if (diffDays === 1) return 'Hier';
  return date.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function getInitials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffChannelPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();

  const [channels, setChannels] = useState<StaffChannel[]>([]);
  const [activeChannel, setActiveChannel] = useState<StaffChannel | null>(null);
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [members, setMembers] = useState<ChannelMember[]>([]);
  const [messageInput, setMessageInput] = useState('');
  const [messageType, setMessageType] = useState<'text' | 'alert' | 'resolution'>('text');
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [mobileShowChannel, setMobileShowChannel] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const realtimeRef = useRef<any>(null);
  // Track mounted state to prevent state updates after unmount
  const mountedRef = useRef(true);

  const isStaff =
    profile?.isSuperAdmin ||
    profile?.role === 'federation' ||
    profile?.role === 'ligue' ||
    profile?.role === 'maitre';

  // ─── Cleanup on unmount ─────────────────────────────────────────────────────
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Explicit cleanup to prevent memory leaks and connection exhaustion
      if (realtimeRef.current) {
        supabase.removeChannel(realtimeRef.current);
        realtimeRef.current = null;
      }
    };
  }, []);

  // ─── Load channels ──────────────────────────────────────────────────────────
  const loadChannels = useCallback(async () => {
    if (!user) return;
    setLoadingChannels(true);
    try {
      const { data } = await supabase
        .from('staff_channels')
        .select('*')
        .eq('is_active', true)
        .order('channel_type');
      if (mountedRef.current) {
        setChannels(data || []);
        if (data && data.length > 0 && !activeChannel) {
          setActiveChannel(data[0]);
        }
      }
    } finally {
      if (mountedRef.current) setLoadingChannels(false);
    }
  }, [user]);

  // ─── Load messages ──────────────────────────────────────────────────────────
  const loadMessages = useCallback(async (channelId: string) => {
    if (mountedRef.current) setLoadingMessages(true);
    try {
      const { data } = await supabase
        .from('staff_channel_messages')
        .select('*, user_profiles(id, full_name, role, tkd_code)')
        .eq('channel_id', channelId)
        .order('created_at', { ascending: true })
        .limit(100);
      if (mountedRef.current) setMessages((data as ChannelMessage[]) || []);
    } finally {
      if (mountedRef.current) setLoadingMessages(false);
    }
  }, []);

  // ─── Load members ───────────────────────────────────────────────────────────
  const loadMembers = useCallback(async (channelId: string) => {
    const { data } = await supabase
      .from('staff_channel_members')
      .select('user_id, last_read_at, user_profiles(id, full_name, role, tkd_code)')
      .eq('channel_id', channelId);
    if (mountedRef.current) setMembers((data as unknown as ChannelMember[]) || []);
  }, []);

  // ─── Join channel (upsert membership) ──────────────────────────────────────
  const joinChannel = useCallback(async (channelId: string) => {
    if (!user) return;
    await supabase
      .from('staff_channel_members')
      .upsert({ channel_id: channelId, user_id: user.id }, { onConflict: 'channel_id,user_id' });
  }, [user]);

  // ─── Mark as read ───────────────────────────────────────────────────────────
  const markRead = useCallback(async (channelId: string) => {
    if (!user) return;
    await supabase
      .from('staff_channel_members')
      .update({ last_read_at: new Date().toISOString() })
      .eq('channel_id', channelId)
      .eq('user_id', user.id);
    if (mountedRef.current) setUnreadCounts((prev) => ({ ...prev, [channelId]: 0 }));
  }, [user]);

  // ─── Subscribe to realtime with proper cleanup ──────────────────────────────
  const subscribeRealtime = useCallback((channelId: string) => {
    // Always remove previous subscription before creating a new one
    // This prevents duplicate subscriptions and connection pool exhaustion
    if (realtimeRef.current) {
      supabase.removeChannel(realtimeRef.current);
      realtimeRef.current = null;
    }

    // Use unique channel name with timestamp to avoid stale subscription conflicts
    const channelName = `staff-channel-${channelId}-${Date.now()}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'staff_channel_messages',
          filter: `channel_id=eq.${channelId}`,
        },
        async (payload) => {
          if (!mountedRef.current) return;
          const newMsg = payload.new as ChannelMessage;
          // Fetch sender profile
          const { data: senderProfile } = await supabase
            .from('user_profiles')
            .select('id, full_name, role, tkd_code')
            .eq('id', newMsg.sender_id)
            .single();
          if (!mountedRef.current) return;
          setMessages((prev) => [
            ...prev,
            { ...newMsg, user_profiles: senderProfile || undefined },
          ]);
          markRead(channelId);
        }
      )
      .subscribe();

    realtimeRef.current = channel;
  }, [markRead]);

  // ─── Select channel ─────────────────────────────────────────────────────────
  const selectChannel = useCallback(async (ch: StaffChannel) => {
    setActiveChannel(ch);
    setMessages([]);
    setMobileShowChannel(true);
    await joinChannel(ch.id);
    await loadMessages(ch.id);
    await loadMembers(ch.id);
    await markRead(ch.id);
    subscribeRealtime(ch.id);
  }, [joinChannel, loadMessages, loadMembers, markRead, subscribeRealtime]);

  // ─── Send message ───────────────────────────────────────────────────────────
  const sendMessage = async () => {
    if (!messageInput.trim() || !activeChannel || !user || sending) return;
    setSending(true);
    const content = messageInput.trim();
    setMessageInput('');
    try {
      await supabase.from('staff_channel_messages').insert({
        channel_id: activeChannel.id,
        sender_id: user.id,
        content,
        message_type: messageType,
        metadata: {},
      });
    } catch {
      setMessageInput(content);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // ─── Effects ────────────────────────────────────────────────────────────────
  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (channels.length > 0 && !activeChannel) {
      selectChannel(channels[0]);
    }
  }, [channels]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ─── Access guard ────────────────────────────────────────────────────────────
  if (!isStaff) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center p-8 bg-white rounded-2xl border border-navy-100 shadow-sm max-w-sm">
            <AlertTriangle size={40} className="text-amber-500 mx-auto mb-4" />
            <h2 className="text-lg font-700 text-navy-900 mb-2">Accès restreint</h2>
            <p className="text-sm text-navy-500">
              Ce canal est réservé au staff fédéral (Fédération, Ligue, Maître).
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />

      <div className="flex-1 flex flex-col max-w-7xl mx-auto w-full px-4 py-6 gap-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-800 text-navy-900 flex items-center gap-2">
              <Hash size={20} className="text-primary-500" />
              Canaux Staff
            </h1>
            <p className="text-sm text-navy-400 mt-0.5">
              Coordination en temps réel — désignations, litiges, opérations événement
            </p>
          </div>
          <button
            onClick={loadChannels}
            className="p-2 rounded-xl border border-navy-200 bg-white text-navy-500 hover:text-primary-600 hover:border-primary-300 transition-all"
            title="Actualiser"
          >
            <RefreshCw size={16} />
          </button>
        </div>

        {/* Main layout */}
        <div className="flex-1 flex gap-4 min-h-0" style={{ height: 'calc(100vh - 220px)' }}>
          {/* Sidebar — channel list */}
          <div className={`w-72 shrink-0 flex flex-col gap-2 ${mobileShowChannel ? 'hidden lg:flex' : 'flex'}`}>
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden flex flex-col h-full">
              <div className="px-4 py-3 border-b border-navy-100">
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide">Canaux disponibles</p>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {loadingChannels ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 size={20} className="animate-spin text-primary-500" />
                  </div>
                ) : channels.length === 0 ? (
                  <p className="text-xs text-navy-400 text-center py-6">Aucun canal disponible</p>
                ) : (
                  channels.map((ch) => (
                    <button
                      key={ch.id}
                      onClick={() => selectChannel(ch)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-start gap-3 group ${
                        activeChannel?.id === ch.id
                          ? 'bg-primary-50 border border-primary-200' :'hover:bg-navy-50 border border-transparent'
                      }`}
                    >
                      <span className={`mt-0.5 p-1.5 rounded-lg border ${channelColors[ch.channel_type]}`}>
                        {channelIcons[ch.channel_type]}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className={`text-sm font-600 truncate ${activeChannel?.id === ch.id ? 'text-primary-700' : 'text-navy-800'}`}>
                            {ch.name}
                          </p>
                          {(unreadCounts[ch.id] || 0) > 0 && (
                            <span className="shrink-0 px-1.5 py-0.5 text-xs font-700 bg-primary-500 text-white rounded-full">
                              {unreadCounts[ch.id]}
                            </span>
                          )}
                        </div>
                        <span className={`text-xs px-1.5 py-0.5 rounded-md font-500 ${channelBadgeColors[ch.channel_type]}`}>
                          {channelTypeLabels[ch.channel_type]}
                        </span>
                      </div>
                      <ChevronRight size={14} className="text-navy-300 group-hover:text-navy-500 mt-1 shrink-0" />
                    </button>
                  ))
                )}
              </div>

              {/* Current user info */}
              {profile && (
                <div className="px-4 py-3 border-t border-navy-100 bg-navy-50">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700">
                      {getInitials(profile.fullName || 'U')}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-600 text-navy-800 truncate">{profile.fullName}</p>
                      <span className={`text-xs px-1.5 py-0.5 rounded-md font-500 ${roleColors[profile.role] || 'bg-navy-100 text-navy-600'}`}>
                        {roleLabels[profile.role] || profile.role}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Main chat area */}
          <div className={`flex-1 flex flex-col min-w-0 ${!mobileShowChannel ? 'hidden lg:flex' : 'flex'}`}>
            {activeChannel ? (
              <div className="flex-1 flex flex-col bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
                {/* Channel header */}
                <div className="px-5 py-3.5 border-b border-navy-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      onClick={() => setMobileShowChannel(false)}
                      className="lg:hidden p-1.5 rounded-lg hover:bg-navy-50 text-navy-500"
                    >
                      <ChevronRight size={16} className="rotate-180" />
                    </button>
                    <span className={`p-2 rounded-xl border ${channelColors[activeChannel.channel_type]}`}>
                      {channelIcons[activeChannel.channel_type]}
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-700 text-navy-900 truncate">{activeChannel.name}</h2>
                      {activeChannel.description && (
                        <p className="text-xs text-navy-400 truncate">{activeChannel.description}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => setShowMembers(!showMembers)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 border transition-all ${
                        showMembers
                          ? 'bg-primary-50 border-primary-200 text-primary-700' :'bg-white border-navy-200 text-navy-600 hover:border-primary-300'
                      }`}
                    >
                      <Users size={13} />
                      {members.length}
                    </button>
                  </div>
                </div>

                {/* Messages area */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                  {loadingMessages ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 size={24} className="animate-spin text-primary-500" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                      <MessageSquare size={36} className="text-navy-200 mb-3" />
                      <p className="text-sm font-600 text-navy-500">Aucun message pour l'instant</p>
                      <p className="text-xs text-navy-400 mt-1">Soyez le premier à envoyer un message dans ce canal.</p>
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const isOwn = msg.sender_id === user?.id;
                      const showAvatar =
                        idx === 0 || messages[idx - 1]?.sender_id !== msg.sender_id;
                      const senderName = msg.user_profiles?.full_name || 'Inconnu';
                      const senderRole = msg.user_profiles?.role || '';
                      const isSystem = msg.message_type === 'system';

                      if (isSystem) {
                        return (
                          <div key={msg.id} className="flex items-center gap-2 justify-center">
                            <div className="h-px flex-1 bg-navy-100" />
                            <div className="flex items-center gap-1.5 px-3 py-1 bg-navy-50 rounded-full border border-navy-100">
                              {msgTypeIcons.system}
                              <span className="text-xs text-navy-400 italic">{msg.content}</span>
                            </div>
                            <div className="h-px flex-1 bg-navy-100" />
                          </div>
                        );
                      }

                      return (
                        <div
                          key={msg.id}
                          className={`flex gap-3 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
                        >
                          {/* Avatar */}
                          <div className="shrink-0 w-8">
                            {showAvatar && (
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-700 ${isOwn ? 'gradient-orange' : 'bg-navy-300'}`}>
                                {getInitials(senderName)}
                              </div>
                            )}
                          </div>

                          {/* Bubble */}
                          <div className={`max-w-[70%] flex flex-col gap-0.5 ${isOwn ? 'items-end' : 'items-start'}`}>
                            {showAvatar && (
                              <div className={`flex items-center gap-2 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
                                <span className="text-xs font-600 text-navy-700">{senderName}</span>
                                {senderRole && (
                                  <span className={`text-xs px-1.5 py-0.5 rounded-md font-500 ${roleColors[senderRole] || 'bg-navy-100 text-navy-600'}`}>
                                    {roleLabels[senderRole] || senderRole}
                                  </span>
                                )}
                              </div>
                            )}
                            <div
                              className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                                isOwn
                                  ? 'gradient-orange text-white rounded-tr-sm'
                                  : msg.message_type === 'alert' ?'bg-red-50 border border-red-200 text-red-800 rounded-tl-sm'
                                  : msg.message_type === 'resolution' ?'bg-green-50 border border-green-200 text-green-800 rounded-tl-sm' :'bg-navy-50 border border-navy-100 text-navy-800 rounded-tl-sm'
                              }`}
                            >
                              {(msg.message_type === 'alert' || msg.message_type === 'resolution') && (
                                <div className="flex items-center gap-1.5 mb-1">
                                  {msgTypeIcons[msg.message_type]}
                                  <span className={`text-xs font-700 uppercase tracking-wide ${msgTypeStyles[msg.message_type]}`}>
                                    {msg.message_type === 'alert' ? 'Alerte' : 'Résolution'}
                                  </span>
                                </div>
                              )}
                              {msg.content}
                            </div>
                            <span className="text-xs text-navy-300 px-1">
                              {formatTime(msg.created_at)}
                              {msg.is_edited && ' · modifié'}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Message type selector + input */}
                <div className="px-4 py-3 border-t border-navy-100 bg-navy-50/50">
                  {/* Message type pills */}
                  <div className="flex items-center gap-2 mb-2">
                    {(['text', 'alert', 'resolution'] as const).map((type) => (
                      <button
                        key={type}
                        onClick={() => setMessageType(type)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-600 border transition-all ${
                          messageType === type
                            ? type === 'text' ?'bg-primary-100 border-primary-300 text-primary-700'
                              : type === 'alert' ?'bg-red-100 border-red-300 text-red-700' :'bg-green-100 border-green-300 text-green-700' :'bg-white border-navy-200 text-navy-500 hover:border-navy-300'
                        }`}
                      >
                        {type === 'text' ? 'Message' : type === 'alert' ? '⚠ Alerte' : '✓ Résolution'}
                      </button>
                    ))}
                  </div>

                  {/* Input row */}
                  <div className="flex items-end gap-2">
                    <textarea
                      ref={inputRef}
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        messageType === 'alert' ?'Décrire l\'alerte ou le problème...'
                          : messageType === 'resolution' ?'Décrire la résolution ou décision...' :'Écrire un message... (Entrée pour envoyer)'
                      }
                      rows={2}
                      className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 resize-none outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100 transition-all"
                    />
                    <button
                      onClick={sendMessage}
                      disabled={!messageInput.trim() || sending}
                      className="p-3 rounded-xl gradient-orange text-white disabled:opacity-50 hover:opacity-90 transition-all active:scale-95 shrink-0"
                    >
                      {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                    </button>
                  </div>
                  <p className="text-xs text-navy-300 mt-1.5 px-1">Maj+Entrée pour nouvelle ligne</p>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center bg-white rounded-2xl border border-navy-100 shadow-sm">
                <div className="text-center p-8">
                  <Hash size={40} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-sm font-600 text-navy-500">Sélectionnez un canal</p>
                  <p className="text-xs text-navy-400 mt-1">Choisissez un canal dans la liste pour commencer</p>
                </div>
              </div>
            )}
          </div>

          {/* Members panel */}
          {showMembers && activeChannel && (
            <div className="w-60 shrink-0 hidden lg:flex flex-col">
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden flex flex-col h-full">
                <div className="px-4 py-3 border-b border-navy-100 flex items-center justify-between">
                  <p className="text-xs font-700 text-navy-500 uppercase tracking-wide">Membres ({members.length})</p>
                  <button onClick={() => setShowMembers(false)} className="text-navy-400 hover:text-navy-600">
                    <Settings size={14} />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {members.length === 0 ? (
                    <p className="text-xs text-navy-400 text-center py-4">Aucun membre actif</p>
                  ) : (
                    members.map((m) => (
                      <div key={m.user_id} className="flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-navy-50">
                        <div className="w-7 h-7 rounded-full bg-navy-200 flex items-center justify-center text-white text-xs font-700 shrink-0">
                          {getInitials(m.user_profiles?.full_name || 'U')}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-600 text-navy-800 truncate">
                            {m.user_profiles?.full_name || 'Inconnu'}
                          </p>
                          {m.user_profiles?.role && (
                            <span className={`text-xs px-1.5 py-0.5 rounded-md font-500 ${roleColors[m.user_profiles.role] || 'bg-navy-100 text-navy-600'}`}>
                              {roleLabels[m.user_profiles.role] || m.user_profiles.role}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
