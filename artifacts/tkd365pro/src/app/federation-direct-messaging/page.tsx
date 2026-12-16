'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import TopBar from '@/components/TopBar';
import { MessageSquarePlus, Search, Send, CheckCheck, Check, Users, ChevronLeft, Loader2, X, Plus, Filter, MessageCircle,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface UserProfile {
  id: string;
  full_name: string;
  role: string;
  tkd_code: string | null;
}

interface Conversation {
  id: string;
  title: string | null;
  conversation_type: 'direct' | 'group';
  created_by: string;
  last_message_at: string;
  created_at: string;
  participants?: ConversationParticipant[];
  last_message?: Message | null;
  unread_count?: number;
}

interface ConversationParticipant {
  id: string;
  conversation_id: string;
  user_id: string;
  joined_at: string;
  last_read_at: string;
  user_profiles?: UserProfile;
}

interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  msg_status: 'sent' | 'delivered' | 'read';
  created_at: string;
  user_profiles?: UserProfile;
  read_receipts?: ReadReceipt[];
}

interface ReadReceipt {
  id: string;
  message_id: string;
  user_id: string;
  read_at: string;
  user_profiles?: UserProfile;
}

interface ConversationIdRow {
  conversation_id: string;
}

interface ConversationQueryRow extends Omit<Conversation, 'participants' | 'last_message' | 'unread_count'> {
  conversation_participants: ConversationParticipant[];
}

interface MessageQueryRow extends Omit<Message, 'read_receipts'> {
  message_read_receipts?: ReadReceipt[] | null;
}

// ─── Constants ────────────────────────────────────────────────────────────────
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
  federation: 'bg-red-100 text-red-700',
  ligue: 'bg-blue-100 text-blue-700',
  club: 'bg-green-100 text-green-700',
  coach: 'bg-purple-100 text-purple-700',
  arbitre: 'bg-amber-100 text-amber-700',
  maitre: 'bg-orange-100 text-orange-700',
  athlete: 'bg-teal-100 text-teal-700',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 1) return "À l'instant";
  if (diffMins < 60) return `${diffMins}min`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays === 1) return 'Hier';
    return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatFullTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function getInitials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
}

function getAvatarColor(name: string): string {
  const colors = ['bg-red-500', 'bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-amber-500', 'bg-teal-500', 'bg-indigo-500', 'bg-pink-500'];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
}

function getConversationName(conv: Conversation, currentUserId: string): string {
  if (conv.title) return conv.title;
  if (conv.conversation_type === 'direct' && conv.participants) {
    const other = conv.participants.find((p) => p.user_id !== currentUserId);
    return other?.user_profiles?.full_name || 'Utilisateur inconnu';
  }
  return 'Conversation';
}

function getConversationOtherUser(conv: Conversation, currentUserId: string): UserProfile | null {
  if (conv.conversation_type === 'direct' && conv.participants) {
    const other = conv.participants.find((p) => p.user_id !== currentUserId);
    return other?.user_profiles || null;
  }
  return null;
}

// ─── New Conversation Modal ───────────────────────────────────────────────────
interface NewConvModalProps {
  onClose: () => void;
  onCreated: (convId: string) => void;
  currentUserId: string;
}

function NewConvModal({ onClose, onCreated, currentUserId }: NewConvModalProps) {
  const supabase = createClient();
  const [convType, setConvType] = useState<'direct' | 'group'>('direct');
  const [title, setTitle] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [formError, setFormError] = useState('');

  const searchUsers = useCallback(async (q: string, role: string) => {
    setSearching(true);
    let query = supabase
      .from('user_profiles')
      .select('id, full_name, role, tkd_code')
      .neq('id', currentUserId)
      .in('role', ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'])
      .limit(30);
    if (q.trim()) query = query.ilike('full_name', `%${q}%`);
    if (role) query = query.eq('role', role);
    const { data } = await query;
    setUsers(data || []);
    setSearching(false);
  }, [currentUserId, supabase]);

  useEffect(() => {
    const t = setTimeout(() => searchUsers(searchQuery, roleFilter), 300);
    return () => clearTimeout(t);
  }, [searchQuery, roleFilter, searchUsers]);

  useEffect(() => { searchUsers('', ''); }, [searchUsers]);

  const toggleUser = (u: UserProfile) => {
    if (convType === 'direct') {
      setSelectedUsers([u]);
    } else {
      setSelectedUsers((prev) =>
        prev.find((p) => p.id === u.id) ? prev.filter((p) => p.id !== u.id) : [...prev, u]
      );
    }
  };

  const handleCreate = async () => {
    if (selectedUsers.length === 0) {
      setFormError('Veuillez sélectionner au moins un destinataire.');
      return;
    }
    setFormError('');
    setLoading(true);
    try {
      const convTitle = convType === 'direct' ? null : (title.trim() || `Groupe — ${new Date().toLocaleDateString('fr-FR')}`);
      const { data: conv, error: convErr } = await supabase
        .from('conversations')
        .insert({ title: convTitle, conversation_type: convType, created_by: currentUserId })
        .select()
        .single();
      if (convErr || !conv) throw convErr;
      const participants = [
        { conversation_id: conv.id, user_id: currentUserId },
        ...selectedUsers.map((u) => ({ conversation_id: conv.id, user_id: u.id })),
      ];
      await supabase.from('conversation_participants').insert(participants);
      onCreated(conv.id);
    } catch {
      setFormError('Erreur lors de la création. Veuillez réessayer.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-800">Nouvelle conversation</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors">
            <X size={16} className="text-slate-500" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto flex-1">
          {/* Type selector */}
          <div className="flex gap-2">
            {(['direct', 'group'] as const).map((t) => (
              <button
                key={t}
                onClick={() => { setConvType(t); setSelectedUsers([]); }}
                className={`flex-1 py-2 rounded-xl text-sm font-medium transition-all ${convType === t ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                {t === 'direct' ? 'Message direct' : 'Groupe'}
              </button>
            ))}
          </div>

          {convType === 'group' && (
            <input
              type="text"
              placeholder="Nom du groupe (optionnel)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          )}

          {/* Role filter */}
          <div className="flex gap-2 flex-wrap">
            {['', 'federation', 'ligue', 'coach', 'athlete'].map((r) => (
              <button
                key={r}
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${roleFilter === r ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                {r === '' ? 'Tous' : roleLabels[r]}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher un utilisateur…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>

          {/* Selected users */}
          {selectedUsers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedUsers.map((u) => (
                <span key={u.id} className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 text-white rounded-full text-xs">
                  {u.full_name}
                  <button onClick={() => toggleUser(u)}><X size={10} /></button>
                </span>
              ))}
            </div>
          )}

          {/* User list */}
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {searching ? (
              <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-slate-400" /></div>
            ) : users.length === 0 ? (
              <p className="text-center text-sm text-slate-400 py-4">Aucun utilisateur trouvé</p>
            ) : (
              users.map((u) => {
                const selected = !!selectedUsers.find((s) => s.id === u.id);
                return (
                  <button
                    key={u.id}
                    onClick={() => toggleUser(u)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-all ${selected ? 'bg-slate-800 text-white' : 'hover:bg-slate-50'}`}
                  >
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${getAvatarColor(u.full_name)}`}>
                      {getInitials(u.full_name)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium truncate ${selected ? 'text-white' : 'text-slate-800'}`}>{u.full_name}</p>
                      <p className={`text-xs truncate ${selected ? 'text-slate-300' : 'text-slate-500'}`}>{roleLabels[u.role] || u.role}</p>
                    </div>
                    {selected && <CheckCheck size={14} className="text-white flex-shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {formError && <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{formError}</p>}
        </div>

        <div className="px-5 py-4 border-t border-slate-100 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleCreate}
            disabled={loading || selectedUsers.length === 0}
            className="flex-1 py-2.5 rounded-xl bg-slate-800 text-white text-sm font-medium hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <MessageSquarePlus size={14} />}
            Créer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Read Receipt Indicator ───────────────────────────────────────────────────
interface ReadReceiptIndicatorProps {
  message: Message;
  currentUserId: string;
  participants: ConversationParticipant[];
}

function ReadReceiptIndicator({ message, currentUserId, participants }: ReadReceiptIndicatorProps) {
  if (message.sender_id !== currentUserId) return null;
  const otherParticipants = participants.filter((p) => p.user_id !== currentUserId);
  const readCount = message.read_receipts?.filter((r) => r.user_id !== currentUserId).length || 0;
  const totalOthers = otherParticipants.length;

  if (readCount === 0) {
    return <Check size={12} className="text-slate-400" role="img" aria-label="Envoyé" />;
  }
  if (readCount >= totalOthers && totalOthers > 0) {
    return <CheckCheck size={12} className="text-blue-500" role="img" aria-label="Lu par tous" />;
  }
  return (
    <span className="flex items-center gap-0.5">
      <CheckCheck size={12} className="text-slate-400" />
      <span className="text-[10px] text-slate-400">{readCount}/{totalOthers}</span>
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function FederationDirectMessagingPage() {
  const { user } = useAuth();
  const supabase = createClient();

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [participants, setParticipants] = useState<ConversationParticipant[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [showNewConv, setShowNewConv] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [showMobileChat, setShowMobileChat] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load current user profile
  useEffect(() => {
    if (!user?.id) return;
    const loadCurrentUser = async () => {
      const { data } = await supabase
        .from('user_profiles')
        .select('id, full_name, role, tkd_code')
        .eq('id', user.id)
        .single();
      if (data) setCurrentUser(data as UserProfile);
    };
    void loadCurrentUser();
  }, [user?.id, supabase]);

  // Load conversations
  const loadConversations = useCallback(async () => {
    if (!user?.id) return;
    setLoadingConvs(true);
    try {
      const { data: convIds } = await supabase
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', user.id);

      if (!convIds || convIds.length === 0) { setConversations([]); setLoadingConvs(false); return; }

      const ids = (convIds as ConversationIdRow[]).map((c) => c.conversation_id);
      const { data: convs } = await supabase
        .from('conversations')
        .select(`id, title, conversation_type, created_by, last_message_at, created_at,
          conversation_participants(id, conversation_id, user_id, joined_at, last_read_at,
            user_profiles(id, full_name, role, tkd_code))`)
        .in('id', ids)
        .in('conversation_type', ['direct', 'group'])
        .order('last_message_at', { ascending: false });

      if (!convs) { setLoadingConvs(false); return; }

      // Fetch last message for each conversation
      const convsWithMeta = await Promise.all(
        (convs as unknown as ConversationQueryRow[]).map(async (conv) => {
          const { data: lastMsg } = await supabase
            .from('messages')
            .select('id, content, sender_id, created_at, msg_status')
            .eq('conversation_id', conv.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .single();

          // Count unread
          const myParticipant = (conv.conversation_participants as ConversationParticipant[])
            .find((p) => p.user_id === user.id);
          let unread_count = 0;
          if (myParticipant) {
            const { count } = await supabase
              .from('messages')
              .select('id', { count: 'exact', head: true })
              .eq('conversation_id', conv.id)
              .neq('sender_id', user.id)
              .gt('created_at', myParticipant.last_read_at);
            unread_count = count || 0;
          }

          return {
            ...conv,
            participants: conv.conversation_participants as ConversationParticipant[],
            last_message: lastMsg || null,
            unread_count,
          } as Conversation;
        })
      );

      setConversations(convsWithMeta);
    } finally {
      setLoadingConvs(false);
    }
  }, [user?.id, supabase]);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  // Load messages for selected conversation
  const loadMessages = useCallback(async (convId: string) => {
    setLoadingMsgs(true);
    try {
      const { data: msgs } = await supabase
        .from('messages')
        .select(`id, conversation_id, sender_id, content, msg_status, created_at,
          user_profiles(id, full_name, role, tkd_code),
          message_read_receipts(id, message_id, user_id, read_at, user_profiles(id, full_name, role))`)
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true });

      setMessages(((msgs || []) as unknown as MessageQueryRow[]).map((m) => ({
        ...m,
        read_receipts: m.message_read_receipts || [],
      })));

      // Load participants
      const { data: parts } = await supabase
        .from('conversation_participants')
        .select('id, conversation_id, user_id, joined_at, last_read_at, user_profiles(id, full_name, role, tkd_code)')
        .eq('conversation_id', convId);
      setParticipants((parts || []) as unknown as ConversationParticipant[]);

      // Mark messages as read
      if (user?.id) {
        const unreadMsgIds = ((msgs || []) as unknown as MessageQueryRow[])
          .filter((m) => m.sender_id !== user.id)
          .map((m) => m.id);

        if (unreadMsgIds.length > 0) {
          // Insert read receipts (ignore duplicates)
          await supabase.from('message_read_receipts').upsert(
            unreadMsgIds.map((msgId) => ({ message_id: msgId, user_id: user.id })),
            { onConflict: 'message_id,user_id', ignoreDuplicates: true }
          );
          // Update last_read_at
          await supabase.from('conversation_participants')
            .update({ last_read_at: new Date().toISOString() })
            .eq('conversation_id', convId)
            .eq('user_id', user.id);
        }
      }
    } finally {
      setLoadingMsgs(false);
    }
  }, [user?.id, supabase]);

  useEffect(() => {
    if (selectedConvId) loadMessages(selectedConvId);
  }, [selectedConvId, loadMessages]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Realtime subscription for messages
  useEffect(() => {
    if (!selectedConvId) return;
    const channel = supabase
      .channel(`dm-messages-${selectedConvId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${selectedConvId}`,
      }, () => { loadMessages(selectedConvId); })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'message_read_receipts',
      }, () => { loadMessages(selectedConvId); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selectedConvId, supabase, loadMessages]);

  // Realtime for conversation list updates
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel('dm-conversations-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {
        loadConversations();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, supabase, loadConversations]);

  const handleSelectConversation = (convId: string) => {
    setSelectedConvId(convId);
    setShowMobileChat(true);
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim() || !selectedConvId || !user?.id || sending) return;
    const content = newMessage.trim();
    setNewMessage('');
    setSending(true);
    try {
      await supabase.from('messages').insert({
        conversation_id: selectedConvId,
        sender_id: user.id,
        content,
        msg_status: 'sent',
      });
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleNewConvCreated = (convId: string) => {
    setShowNewConv(false);
    loadConversations();
    handleSelectConversation(convId);
  };

  // Filter conversations
  const filteredConvs = conversations.filter((conv) => {
    const name = getConversationName(conv, user?.id || '').toLowerCase();
    const matchesSearch = !searchQuery || name.includes(searchQuery.toLowerCase());
    const otherUser = getConversationOtherUser(conv, user?.id || '');
    const matchesRole = !roleFilter || (otherUser?.role === roleFilter);
    return matchesSearch && matchesRole;
  });

  const selectedConv = conversations.find((c) => c.id === selectedConvId);
  const selectedConvName = selectedConv ? getConversationName(selectedConv, user?.id || '') : '';
  const otherUser = selectedConv ? getConversationOtherUser(selectedConv, user?.id || '') : null;

  // Group messages by date
  const groupedMessages: { date: string; messages: Message[] }[] = [];
  messages.forEach((msg) => {
    const dateKey = new Date(msg.created_at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const last = groupedMessages[groupedMessages.length - 1];
    if (last && last.date === dateKey) {
      last.messages.push(msg);
    } else {
      groupedMessages.push({ date: dateKey, messages: [msg] });
    }
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <TopBar />

      <div className="flex-1 flex flex-col max-w-7xl mx-auto w-full px-4 py-6 gap-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Messagerie Directe</h1>
            <p className="text-sm text-slate-500 mt-0.5">Communication fédération ↔ coachs & athlètes</p>
          </div>
          <button
            onClick={() => setShowNewConv(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 transition-colors"
          >
            <Plus size={15} />
            Nouvelle conversation
          </button>
        </div>

        {/* Main layout */}
        <div className="flex-1 flex gap-4 min-h-0" style={{ height: 'calc(100vh - 200px)' }}>
          {/* Conversation list */}
          <div className={`w-80 flex-shrink-0 bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden ${showMobileChat ? 'hidden md:flex' : 'flex'}`}>
            {/* Search & filter */}
            <div className="p-3 border-b border-slate-100 space-y-2">
              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {['', 'coach', 'athlete', 'federation', 'ligue'].map((r) => (
                  <button
                    key={r}
                    onClick={() => setRoleFilter(r)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${roleFilter === r ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  >
                    {r === '' ? 'Tous' : roleLabels[r]}
                  </button>
                ))}
              </div>
            </div>

            {/* Conversations */}
            <div className="flex-1 overflow-y-auto">
              {loadingConvs ? (
                <div className="flex justify-center items-center h-32">
                  <Loader2 size={20} className="animate-spin text-slate-400" />
                </div>
              ) : filteredConvs.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 gap-3 px-4 text-center">
                  <MessageCircle size={32} className="text-slate-300" />
                  <p className="text-sm text-slate-400">Aucune conversation</p>
                  <button
                    onClick={() => setShowNewConv(true)}
                    className="text-xs text-slate-600 underline underline-offset-2"
                  >
                    Démarrer une conversation
                  </button>
                </div>
              ) : (
                filteredConvs.map((conv) => {
                  const name = getConversationName(conv, user?.id || '');
                  const other = getConversationOtherUser(conv, user?.id || '');
                  const isSelected = conv.id === selectedConvId;
                  const hasUnread = (conv.unread_count || 0) > 0;

                  return (
                    <button
                      key={conv.id}
                      onClick={() => handleSelectConversation(conv.id)}
                      className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all border-b border-slate-50 ${isSelected ? 'bg-slate-800' : 'hover:bg-slate-50'}`}
                    >
                      <div className="relative flex-shrink-0">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold ${getAvatarColor(name)}`}>
                          {conv.conversation_type === 'group' ? <Users size={16} /> : getInitials(name)}
                        </div>
                        {hasUnread && (
                          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 rounded-full flex items-center justify-center text-[9px] text-white font-bold">
                            {conv.unread_count}
                          </span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className={`text-sm font-semibold truncate ${isSelected ? 'text-white' : 'text-slate-800'}`}>{name}</p>
                          {conv.last_message_at && (
                            <span className={`text-[10px] flex-shrink-0 ${isSelected ? 'text-slate-300' : 'text-slate-400'}`}>
                              {formatTime(conv.last_message_at)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 mt-0.5">
                          {other && (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${isSelected ? 'bg-slate-700 text-slate-200' : (roleColors[other.role] || 'bg-slate-100 text-slate-600')}`}>
                              {roleLabels[other.role] || other.role}
                            </span>
                          )}
                          {conv.last_message && (
                            <p className={`text-xs truncate ${isSelected ? 'text-slate-300' : hasUnread ? 'text-slate-700 font-medium' : 'text-slate-400'}`}>
                              {conv.last_message.content}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Chat window */}
          <div className={`flex-1 bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden ${showMobileChat ? 'flex' : 'hidden md:flex'}`}>
            {!selectedConvId ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-8">
                <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center">
                  <MessageSquarePlus size={28} className="text-slate-400" />
                </div>
                <div>
                  <p className="text-base font-semibold text-slate-700">Sélectionnez une conversation</p>
                  <p className="text-sm text-slate-400 mt-1">Ou démarrez une nouvelle discussion avec un coach ou athlète</p>
                </div>
                <button
                  onClick={() => setShowNewConv(true)}
                  className="px-5 py-2.5 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 transition-colors"
                >
                  Nouvelle conversation
                </button>
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div className="flex items-center gap-3 px-5 py-3.5 border-b border-slate-100">
                  <button
                    onClick={() => setShowMobileChat(false)}
                    className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    <ChevronLeft size={16} className="text-slate-600" />
                  </button>
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0 ${getAvatarColor(selectedConvName)}`}>
                    {selectedConv?.conversation_type === 'group' ? <Users size={14} /> : getInitials(selectedConvName)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{selectedConvName}</p>
                    {otherUser && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${roleColors[otherUser.role] || 'bg-slate-100 text-slate-600'}`}>
                        {roleLabels[otherUser.role] || otherUser.role}
                      </span>
                    )}
                    {selectedConv?.conversation_type === 'group' && (
                      <p className="text-xs text-slate-400">{participants.length} participants</p>
                    )}
                  </div>
                  {/* Participants avatars for group */}
                  {selectedConv?.conversation_type === 'group' && (
                    <div className="flex -space-x-1.5">
                      {participants.slice(0, 4).map((p) => (
                        <div
                          key={p.id}
                          title={p.user_profiles?.full_name}
                          className={`w-7 h-7 rounded-full border-2 border-white flex items-center justify-center text-white text-[10px] font-bold ${getAvatarColor(p.user_profiles?.full_name || '')}`}
                        >
                          {getInitials(p.user_profiles?.full_name || '?')}
                        </div>
                      ))}
                      {participants.length > 4 && (
                        <div className="w-7 h-7 rounded-full border-2 border-white bg-slate-200 flex items-center justify-center text-[10px] text-slate-600 font-bold">
                          +{participants.length - 4}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                  {loadingMsgs ? (
                    <div className="flex justify-center items-center h-32">
                      <Loader2 size={20} className="animate-spin text-slate-400" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-32 gap-2">
                      <MessageCircle size={24} className="text-slate-300" />
                      <p className="text-sm text-slate-400">Aucun message. Démarrez la conversation !</p>
                    </div>
                  ) : (
                    groupedMessages.map((group) => (
                      <div key={group.date}>
                        {/* Date separator */}
                        <div className="flex items-center gap-3 my-4">
                          <div className="flex-1 h-px bg-slate-100" />
                          <span className="text-[11px] text-slate-400 font-medium capitalize">{group.date}</span>
                          <div className="flex-1 h-px bg-slate-100" />
                        </div>

                        <div className="space-y-2">
                          {group.messages.map((msg) => {
                            const isOwn = msg.sender_id === user?.id;
                            const senderName = msg.user_profiles?.full_name || 'Utilisateur';
                            const senderRole = msg.user_profiles?.role || '';

                            return (
                              <div key={msg.id} className={`flex gap-2.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
                                {!isOwn && (
                                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0 mt-1 ${getAvatarColor(senderName)}`}>
                                    {getInitials(senderName)}
                                  </div>
                                )}
                                <div className={`max-w-[70%] flex flex-col gap-1 ${isOwn ? 'items-end' : 'items-start'}`}>
                                  {!isOwn && (
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-medium text-slate-700">{senderName}</span>
                                      {senderRole && (
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${roleColors[senderRole] || 'bg-slate-100 text-slate-600'}`}>
                                          {roleLabels[senderRole] || senderRole}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  <div className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${isOwn ? 'bg-slate-800 text-white rounded-tr-sm' : 'bg-slate-100 text-slate-800 rounded-tl-sm'}`}>
                                    {msg.content}
                                  </div>
                                  <div className={`flex items-center gap-1.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
                                    <span className="text-[10px] text-slate-400">{formatFullTime(msg.created_at)}</span>
                                    {isOwn && (
                                      <ReadReceiptIndicator
                                        message={msg}
                                        currentUserId={user?.id || ''}
                                        participants={participants}
                                      />
                                    )}
                                    {/* Read by list on hover for group */}
                                    {isOwn && msg.read_receipts && msg.read_receipts.length > 0 && selectedConv?.conversation_type === 'group' && (
                                      <span className="text-[10px] text-slate-400">
                                        Lu par {msg.read_receipts.filter((r) => r.user_id !== user?.id).map((r) => r.user_profiles?.full_name?.split(' ')[0]).join(', ')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Message input */}
                <div className="px-4 py-3 border-t border-slate-100">
                  <div className="flex items-end gap-2 bg-slate-50 rounded-2xl border border-slate-200 px-4 py-2.5">
                    <textarea
                      ref={inputRef}
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Écrire un message… (Entrée pour envoyer)"
                      rows={1}
                      className="flex-1 bg-transparent text-sm text-slate-800 placeholder-slate-400 resize-none focus:outline-none max-h-28 overflow-y-auto"
                      style={{ minHeight: '24px' }}
                    />
                    <button
                      onClick={handleSendMessage}
                      disabled={!newMessage.trim() || sending}
                      className="p-2 bg-slate-800 text-white rounded-xl hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex-shrink-0"
                    >
                      {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1.5 text-center">Shift+Entrée pour nouvelle ligne</p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {showNewConv && currentUser && (
        <NewConvModal
          onClose={() => setShowNewConv(false)}
          onCreated={handleNewConvCreated}
          currentUserId={currentUser.id}
        />
      )}
    </div>
  );
}
