'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import TopBar from '@/components/TopBar';
import {
  Inbox, Send, Archive, MessageSquare, Search, Plus, Users, Radio,
  MessageCircle, ChevronLeft, Loader2, X, CheckCheck, Check, AlertCircle,
  Filter, RefreshCw, ArchiveIcon, Bell, BellOff,
} from 'lucide-react';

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
  conversation_type: 'direct' | 'group' | 'broadcast';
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

const typeConfig: Record<string, { icon: React.ReactNode; label: string; color: string }> = {
  direct: { icon: <MessageCircle size={13} />, label: 'Direct', color: 'bg-slate-100 text-slate-600' },
  group: { icon: <Users size={13} />, label: 'Groupe', color: 'bg-blue-100 text-blue-600' },
  broadcast: { icon: <Radio size={13} />, label: 'Diffusion', color: 'bg-amber-100 text-amber-600' },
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

function getConversationName(conv: Conversation, currentUserId: string): string {
  if (conv.title) return conv.title;
  if (conv.conversation_type === 'direct' && conv.participants) {
    const other = conv.participants.find((p) => p.user_id !== currentUserId);
    return other?.user_profiles?.full_name || 'Utilisateur inconnu';
  }
  return 'Conversation';
}

function getInitials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
}

function getAvatarColor(name: string): string {
  const colors = [
    'bg-red-500', 'bg-blue-500', 'bg-green-500', 'bg-purple-500',
    'bg-amber-500', 'bg-teal-500', 'bg-indigo-500', 'bg-pink-500',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
}

// ─── Push Notification Helpers ────────────────────────────────────────────────
function sendPushNotification(title: string, body: string, convId: string) {
  if (typeof window === 'undefined') return;
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return; // only when tab is hidden

  try {
    const n = new Notification(title, {
      body,
      icon: '/assets/images/tkd365-pro_logo-1787957938428.jpg',
      badge: '/assets/images/tkd365-pro_logo-1787957938428.jpg',
      tag: `msg-${convId}`,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // ignore
  }
}

async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.requestPermission();
}

// ─── New Conversation Modal ───────────────────────────────────────────────────
interface NewConvModalProps {
  onClose: () => void;
  onCreated: (convId: string) => void;
  currentUserId: string;
}

function NewConvModal({ onClose, onCreated, currentUserId }: NewConvModalProps) {
  const supabase = createClient();
  const [step, setStep] = useState<'type' | 'details'>('type');
  const [convType, setConvType] = useState<'direct' | 'group' | 'broadcast'>('direct');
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
      .limit(20);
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
      setFormError(convType === 'direct' ? 'Veuillez sélectionner un destinataire.' : 'Veuillez sélectionner au moins un participant.');
      return;
    }
    setFormError('');
    setLoading(true);
    try {
      const convTitle = convType === 'direct'
        ? null
        : title.trim() || `${typeConfig[convType].label} — ${new Date().toLocaleDateString('fr-FR')}`;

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
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">Nouvelle conversation</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {step === 'type' ? 'Choisissez le type de conversation' : 'Sélectionnez les participants'}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        {step === 'type' ? (
          <div className="p-5 space-y-3">
            {(['direct', 'group', 'broadcast'] as const).map((type) => (
              <button
                key={type}
                onClick={() => { setConvType(type); setStep('details'); }}
                className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-slate-100 hover:border-blue-200 hover:bg-blue-50 transition-all group"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${typeConfig[type].color} group-hover:scale-110 transition-transform`}>
                  {typeConfig[type].icon}
                </div>
                <div className="text-left">
                  <p className="font-medium text-slate-800">{typeConfig[type].label}</p>
                  <p className="text-xs text-slate-500">
                    {type === 'direct' && 'Message privé avec un utilisateur'}
                    {type === 'group' && 'Conversation avec plusieurs participants'}
                    {type === 'broadcast' && 'Diffusion à un groupe de rôles'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col flex-1 overflow-hidden p-5 gap-4">
            {convType !== 'direct' && (
              <input
                type="text"
                placeholder="Titre de la conversation (optionnel)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            )}

            {/* Filters */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher un utilisateur..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="">Tous les rôles</option>
                {Object.entries(roleLabels).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>

            {/* Selected users */}
            {selectedUsers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedUsers.map((u) => (
                  <span key={u.id} className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
                    {u.full_name}
                    <button onClick={() => toggleUser(u)} className="hover:text-blue-900">
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* User list */}
            <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
              {searching ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 size={20} className="animate-spin text-blue-500" />
                </div>
              ) : users.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm">Aucun utilisateur trouvé</div>
              ) : (
                users.map((u) => {
                  const selected = !!selectedUsers.find((s) => s.id === u.id);
                  return (
                    <button
                      key={u.id}
                      onClick={() => toggleUser(u)}
                      className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all ${selected ? 'bg-blue-50 border border-blue-200' : 'hover:bg-slate-50 border border-transparent'}`}
                    >
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold ${getAvatarColor(u.full_name)}`}>
                        {getInitials(u.full_name)}
                      </div>
                      <div className="flex-1 text-left">
                        <p className="text-sm font-medium text-slate-800">{u.full_name}</p>
                        <p className="text-xs text-slate-500">{u.tkd_code || ''}</p>
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${roleColors[u.role] || 'bg-slate-100 text-slate-600'}`}>
                        {roleLabels[u.role] || u.role}
                      </span>
                      {selected && <Check size={14} className="text-blue-600 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            {formError && (
              <div className="flex items-center gap-2 text-red-600 text-sm bg-red-50 rounded-lg px-3 py-2">
                <AlertCircle size={14} />
                {formError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setStep('type')}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors"
              >
                Retour
              </button>
              <button
                onClick={handleCreate}
                disabled={loading || selectedUsers.length === 0}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                Créer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Conversation Thread ──────────────────────────────────────────────────────
interface ThreadViewProps {
  conversation: Conversation;
  currentUserId: string;
  onBack: () => void;
  onArchive: (convId: string) => void;
  onNewMessage?: (msg: Message, convName: string) => void;
}

function ThreadView({ conversation, currentUserId, onBack, onArchive, onNewMessage }: ThreadViewProps) {
  const supabase = createClient();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const convName = getConversationName(conversation, currentUserId);

  const fetchMessages = useCallback(async () => {
    const { data } = await supabase
      .from('messages')
      .select('*, user_profiles(id, full_name, role, tkd_code)')
      .eq('conversation_id', conversation.id)
      .order('created_at', { ascending: true });
    setMessages(data || []);
    setLoading(false);

    // Mark as read
    await supabase
      .from('conversation_participants')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', conversation.id)
      .eq('user_id', currentUserId);
  }, [conversation.id, currentUserId, supabase]);

  useEffect(() => {
    fetchMessages();
    const channel = supabase
      .channel(`messages:${conversation.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversation.id}`,
      }, (payload) => {
        fetchMessages();
        // Trigger push notification for messages from others
        const newMsg = payload.new as Message;
        if (newMsg.sender_id !== currentUserId && onNewMessage) {
          onNewMessage(newMsg, convName);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [conversation.id, fetchMessages, supabase, currentUserId, convName, onNewMessage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async () => {
    const content = newMessage.trim();
    if (!content || sending) return;
    setSending(true);
    setError('');
    const { error: err } = await supabase.from('messages').insert({
      conversation_id: conversation.id,
      sender_id: currentUserId,
      content,
      msg_status: 'sent',
    });
    if (err) {
      setError("Erreur lors de l'envoi. Réessayez.");
    } else {
      setNewMessage('');
    }
    setSending(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const participants = conversation.participants || [];
  const otherParticipants = participants.filter((p) => p.user_id !== currentUserId);

  return (
    <div className="flex flex-col h-full">
      {/* Thread Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 bg-white">
        <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors lg:hidden">
          <ChevronLeft size={18} />
        </button>
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 ${getAvatarColor(convName)}`}>
            {conversation.conversation_type === 'group' || conversation.conversation_type === 'broadcast'
              ? <Users size={16} />
              : getInitials(convName)}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-slate-800 text-sm truncate">{convName}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${typeConfig[conversation.conversation_type].color}`}>
                {typeConfig[conversation.conversation_type].label}
              </span>
              {otherParticipants.length > 0 && (
                <span className="text-xs text-slate-400">
                  {otherParticipants.length === 1
                    ? otherParticipants[0]?.user_profiles?.full_name
                    : `${otherParticipants.length} participants`}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onArchive(conversation.id)}
            title="Archiver"
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
          >
            <ArchiveIcon size={16} />
          </button>
        </div>
      </div>

      {/* Participants bar */}
      {(conversation.conversation_type === 'group' || conversation.conversation_type === 'broadcast') && participants.length > 0 && (
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center gap-2 flex-wrap">
          <span className="text-xs text-slate-500 font-medium">Participants :</span>
          {participants.slice(0, 6).map((p) => (
            <span key={p.id} className={`text-xs px-2 py-0.5 rounded-full font-medium ${roleColors[p.user_profiles?.role || ''] || 'bg-slate-100 text-slate-600'}`}>
              {p.user_profiles?.full_name || 'Inconnu'}
            </span>
          ))}
          {participants.length > 6 && (
            <span className="text-xs text-slate-400">+{participants.length - 6} autres</span>
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 size={24} className="animate-spin text-blue-500" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mb-3">
              <MessageSquare size={24} className="text-slate-400" />
            </div>
            <p className="text-slate-500 font-medium">Aucun message</p>
            <p className="text-slate-400 text-sm mt-1">Commencez la conversation ci-dessous</p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isOwn = msg.sender_id === currentUserId;
            const senderName = msg.user_profiles?.full_name || 'Inconnu';
            const senderRole = msg.user_profiles?.role || '';
            const prevMsg = idx > 0 ? messages[idx - 1] : null;
            const showSender = !isOwn && (!prevMsg || prevMsg.sender_id !== msg.sender_id);
            const showDate = !prevMsg || new Date(msg.created_at).toDateString() !== new Date(prevMsg.created_at).toDateString();

            return (
              <React.Fragment key={msg.id}>
                {showDate && (
                  <div className="flex items-center gap-3 my-2">
                    <div className="flex-1 h-px bg-slate-100" />
                    <span className="text-xs text-slate-400 font-medium px-2">
                      {new Date(msg.created_at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </span>
                    <div className="flex-1 h-px bg-slate-100" />
                  </div>
                )}
                <div className={`flex gap-2.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
                  {!isOwn && (
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 mt-auto ${getAvatarColor(senderName)}`}>
                      {getInitials(senderName)}
                    </div>
                  )}
                  <div className={`max-w-[72%] ${isOwn ? 'items-end' : 'items-start'} flex flex-col gap-0.5`}>
                    {showSender && (
                      <div className="flex items-center gap-2 px-1">
                        <span className="text-xs font-semibold text-slate-700">{senderName}</span>
                        {senderRole && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${roleColors[senderRole] || 'bg-slate-100 text-slate-600'}`}>
                            {roleLabels[senderRole] || senderRole}
                          </span>
                        )}
                      </div>
                    )}
                    <div className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                      isOwn
                        ? 'bg-blue-600 text-white rounded-br-sm' :'bg-white border border-slate-100 text-slate-800 rounded-bl-sm shadow-sm'
                    }`}>
                      {msg.content}
                    </div>
                    <div className={`flex items-center gap-1 px-1 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
                      <span className="text-xs text-slate-400">
                        {new Date(msg.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {isOwn && (
                        msg.msg_status === 'read'
                          ? <CheckCheck size={12} className="text-blue-400" />
                          : <Check size={12} className="text-slate-400" />
                      )}
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-4 py-3 border-t border-slate-100 bg-white">
        {error && (
          <div className="flex items-center gap-2 text-red-600 text-xs bg-red-50 rounded-lg px-3 py-2 mb-2">
            <AlertCircle size={12} />
            {error}
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Écrire un message… (Entrée pour envoyer)"
            rows={1}
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none max-h-32 overflow-y-auto"
            style={{ minHeight: '42px' }}
          />
          <button
            onClick={sendMessage}
            disabled={!newMessage.trim() || sending}
            className="p-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
type TabType = 'inbox' | 'sent' | 'archived';

export default function MessageriePage() {
  const { profile } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabType>('inbox');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [archivedIds, setArchivedIds] = useState<Set<string>>(new Set());
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>('default');

  const currentUserId = profile?.id || '';

  // ── Push notification permission state ──
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }
    setNotifPermission(Notification.permission);
  }, []);

  const handleRequestNotifPermission = async () => {
    const perm = await requestNotificationPermission();
    setNotifPermission(perm);
  };

  const handleNewIncomingMessage = useCallback((msg: Message, convName: string) => {
    const senderName = msg.user_profiles?.full_name || 'Nouveau message';
    sendPushNotification(
      `💬 ${convName}`,
      `${senderName}: ${msg.content.slice(0, 80)}${msg.content.length > 80 ? '…' : ''}`,
      msg.conversation_id
    );
  }, []);

  // Load archived IDs from localStorage
  useEffect(() => {
    if (!currentUserId) return;
    try {
      const stored = localStorage.getItem(`messagerie_archived_${currentUserId}`);
      if (stored) setArchivedIds(new Set(JSON.parse(stored)));
    } catch {
      // ignore
    }
  }, [currentUserId]);

  const saveArchivedIds = (ids: Set<string>) => {
    if (!currentUserId) return;
    try {
      localStorage.setItem(`messagerie_archived_${currentUserId}`, JSON.stringify([...ids]));
    } catch {
      // ignore
    }
  };

  const fetchConversations = useCallback(async () => {
    if (!currentUserId) return;
    setLoading(true);
    try {
      const { data: participations } = await supabase
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', currentUserId);

      const convIds = (participations || []).map((p) => p.conversation_id);
      if (convIds.length === 0) { setConversations([]); setLoading(false); return; }

      const { data: convs } = await supabase
        .from('conversations')
        .select(`
          *,
          participants:conversation_participants(
            id, conversation_id, user_id, joined_at, last_read_at,
            user_profiles(id, full_name, role, tkd_code))`)
        .in('id', convIds)
        .order('last_message_at', { ascending: false });

      const convsWithMessages: Conversation[] = await Promise.all(
        (convs || []).map(async (conv) => {
          const { data: lastMsgs } = await supabase
            .from('messages')
            .select('*, user_profiles(id, full_name, role, tkd_code)')
            .eq('conversation_id', conv.id)
            .order('created_at', { ascending: false })
            .limit(1);

          const myParticipation = (conv.participants || []).find((p: ConversationParticipant) => p.user_id === currentUserId);
          let unread_count = 0;
          if (myParticipation) {
            const { count } = await supabase
              .from('messages')
              .select('id', { count: 'exact', head: true })
              .eq('conversation_id', conv.id)
              .neq('sender_id', currentUserId)
              .gt('created_at', myParticipation.last_read_at);
            unread_count = count || 0;
          }

          return {
            ...conv,
            last_message: lastMsgs?.[0] || null,
            unread_count,
          };
        })
      );

      setConversations(convsWithMessages);
    } finally {
      setLoading(false);
    }
  }, [currentUserId, supabase]);

  useEffect(() => {
    fetchConversations();
    const channel = supabase
      .channel('messagerie_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => fetchConversations())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => fetchConversations())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchConversations, supabase]);

  const handleArchive = (convId: string) => {
    const newIds = new Set(archivedIds);
    newIds.add(convId);
    setArchivedIds(newIds);
    saveArchivedIds(newIds);
    if (selectedConvId === convId) setSelectedConvId(null);
  };

  const handleUnarchive = (convId: string) => {
    const newIds = new Set(archivedIds);
    newIds.delete(convId);
    setArchivedIds(newIds);
    saveArchivedIds(newIds);
  };

  const getTabConversations = () => {
    let filtered = conversations;

    if (activeTab === 'archived') {
      filtered = filtered.filter((c) => archivedIds.has(c.id));
    } else if (activeTab === 'sent') {
      filtered = filtered.filter((c) => c.created_by === currentUserId && !archivedIds.has(c.id));
    } else {
      filtered = filtered.filter((c) => !archivedIds.has(c.id));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter((c) => {
        const name = getConversationName(c, currentUserId).toLowerCase();
        const lastMsg = c.last_message?.content?.toLowerCase() || '';
        return name.includes(q) || lastMsg.includes(q);
      });
    }

    if (typeFilter) {
      filtered = filtered.filter((c) => c.conversation_type === typeFilter);
    }

    if (roleFilter) {
      filtered = filtered.filter((c) =>
        (c.participants || []).some((p) => p.user_profiles?.role === roleFilter)
      );
    }

    return filtered;
  };

  const filteredConvs = getTabConversations();
  const selectedConv = conversations.find((c) => c.id === selectedConvId) || null;

  const tabs: { key: TabType; label: string; icon: React.ReactNode; count?: number }[] = [
    {
      key: 'inbox',
      label: 'Boîte de réception',
      icon: <Inbox size={16} />,
      count: conversations.filter((c) => !archivedIds.has(c.id) && (c.unread_count || 0) > 0).length || undefined,
    },
    {
      key: 'sent',
      label: 'Envoyés',
      icon: <Send size={16} />,
    },
    {
      key: 'archived',
      label: 'Archivés',
      icon: <Archive size={16} />,
      count: archivedIds.size || undefined,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <TopBar />
      <div className="flex-1 flex flex-col max-w-7xl mx-auto w-full px-4 py-6 gap-4">

        {/* Push notification banner */}
        {notifPermission === 'default' && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-blue-50 border border-blue-200 rounded-xl text-sm">
            <div className="flex items-center gap-2 text-blue-700">
              <Bell size={16} />
              <span>Activez les notifications push pour être alerté des nouveaux messages même quand l'onglet est en arrière-plan.</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleRequestNotifPermission}
                className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 transition-colors"
              >
                Activer
              </button>
              <button
                onClick={() => setNotifPermission('denied')}
                className="p-1.5 text-blue-400 hover:text-blue-600 transition-colors"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {notifPermission === 'granted' && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-green-50 border border-green-200 rounded-xl text-xs text-green-700">
            <Bell size={14} />
            <span>Notifications push activées — vous serez alerté des nouveaux messages.</span>
          </div>
        )}

        {notifPermission === 'denied' && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
            <BellOff size={14} />
            <span>Notifications désactivées. Activez-les dans les paramètres de votre navigateur pour recevoir des alertes.</span>
          </div>
        )}

        {/* Page Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
              <MessageSquare size={24} className="text-blue-600" />
              Messagerie
            </h1>
            <p className="text-slate-500 text-sm mt-0.5">Communication fédérale — conversations, groupes et diffusions</p>
          </div>
          <button
            onClick={() => setShowNewModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm"
          >
            <Plus size={16} />
            <span className="hidden sm:inline">Nouvelle conversation</span>
            <span className="sm:hidden">Nouveau</span>
          </button>
        </div>

        {/* Main layout */}
        <div className="flex-1 flex gap-4 min-h-0" style={{ height: 'calc(100vh - 200px)' }}>
          {/* Left panel */}
          <div className={`flex flex-col bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden ${selectedConvId ? 'hidden lg:flex' : 'flex'} w-full lg:w-96 shrink-0`}>
            {/* Tabs */}
            <div className="flex border-b border-slate-100">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => { setActiveTab(tab.key); setSelectedConvId(null); }}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-3 text-xs font-medium transition-colors relative ${
                    activeTab === tab.key
                      ? 'text-blue-600 border-b-2 border-blue-600' :'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {tab.icon}
                  <span className="hidden sm:inline">{tab.label}</span>
                  {tab.count !== undefined && tab.count > 0 && (
                    <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-xs flex items-center justify-center font-bold">
                      {tab.count > 9 ? '9+' : tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Search & Filters */}
            <div className="p-3 border-b border-slate-50 space-y-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher une conversation..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  title="Filtres avancés"
                  className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded transition-colors ${showFilters ? 'text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
                >
                  <Filter size={13} />
                </button>
              </div>
              {showFilters && (
                <div className="flex gap-2">
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="">Tous types</option>
                    <option value="direct">Direct</option>
                    <option value="group">Groupe</option>
                    <option value="broadcast">Diffusion</option>
                  </select>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="">Tous rôles</option>
                    {Object.entries(roleLabels).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              )}
              {(searchQuery || typeFilter || roleFilter) && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">{filteredConvs.length} résultat{filteredConvs.length !== 1 ? 's' : ''}</span>
                  <button
                    onClick={() => { setSearchQuery(''); setTypeFilter(''); setRoleFilter(''); }}
                    className="text-xs text-blue-600 hover:text-blue-700 transition-colors"
                  >
                    Effacer les filtres
                  </button>
                </div>
              )}
            </div>

            {/* Conversation list */}
            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 size={22} className="animate-spin text-blue-500" />
                </div>
              ) : filteredConvs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mb-3">
                    {activeTab === 'inbox' && <Inbox size={20} className="text-slate-400" />}
                    {activeTab === 'sent' && <Send size={20} className="text-slate-400" />}
                    {activeTab === 'archived' && <Archive size={20} className="text-slate-400" />}
                  </div>
                  <p className="text-slate-500 font-medium text-sm">
                    {searchQuery || typeFilter || roleFilter
                      ? 'Aucun résultat pour ces filtres'
                      : activeTab === 'inbox' ? 'Aucun message reçu'
                      : activeTab === 'sent'? 'Aucun message envoyé' :'Aucun message archivé'}
                  </p>
                  <p className="text-slate-400 text-xs mt-1">
                    {searchQuery || typeFilter || roleFilter
                      ? 'Essayez de modifier vos critères de recherche'
                      : activeTab === 'inbox' ? 'Vos conversations apparaîtront ici'
                      : activeTab === 'sent'? 'Les conversations que vous avez créées apparaîtront ici' :'Les conversations archivées apparaîtront ici'}
                  </p>
                </div>
              ) : (
                filteredConvs.map((conv) => {
                  const name = getConversationName(conv, currentUserId);
                  const isSelected = selectedConvId === conv.id;
                  const isArchived = archivedIds.has(conv.id);
                  const unread = conv.unread_count || 0;

                  return (
                    <div
                      key={conv.id}
                      onClick={() => setSelectedConvId(conv.id)}
                      className={`flex items-start gap-3 px-3 py-3 cursor-pointer transition-colors border-b border-slate-50 group ${
                        isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      {/* Avatar */}
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 ${getAvatarColor(name)}`}>
                        {conv.conversation_type === 'group' || conv.conversation_type === 'broadcast'
                          ? <Users size={16} />
                          : getInitials(name)}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className={`text-sm truncate ${unread > 0 ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'}`}>
                            {name}
                          </p>
                          <span className="text-xs text-slate-400 shrink-0">
                            {formatTime(conv.last_message_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <p className="text-xs text-slate-500 truncate">
                            {conv.last_message
                              ? (conv.last_message.sender_id === currentUserId ? 'Vous : ' : '') + conv.last_message.content
                              : 'Aucun message'}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {unread > 0 && (
                              <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-xs flex items-center justify-center font-bold">
                                {unread > 9 ? '9+' : unread}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${typeConfig[conv.conversation_type].color}`}>
                            {typeConfig[conv.conversation_type].label}
                          </span>
                          {isArchived && (
                            <button
                              onClick={(e) => { e.stopPropagation(); handleUnarchive(conv.id); }}
                              className="text-xs text-slate-400 hover:text-blue-600 transition-colors"
                            >
                              Désarchiver
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Refresh */}
            <div className="p-3 border-t border-slate-100">
              <button
                onClick={fetchConversations}
                className="w-full flex items-center justify-center gap-2 py-2 text-xs text-slate-500 hover:text-blue-600 transition-colors"
              >
                <RefreshCw size={12} />
                Actualiser
              </button>
            </div>
          </div>

          {/* Right panel — Thread */}
          <div className={`flex-1 bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden ${selectedConvId ? 'flex' : 'hidden lg:flex'} flex-col`}>
            {selectedConv ? (
              <ThreadView
                conversation={selectedConv}
                currentUserId={currentUserId}
                onBack={() => setSelectedConvId(null)}
                onArchive={handleArchive}
                onNewMessage={handleNewIncomingMessage}
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-center px-8">
                <div className="w-16 h-16 rounded-2xl bg-blue-50 flex items-center justify-center mb-4">
                  <MessageSquare size={28} className="text-blue-400" />
                </div>
                <h3 className="text-lg font-semibold text-slate-700 mb-2">Sélectionnez une conversation</h3>
                <p className="text-slate-400 text-sm max-w-xs">
                  Choisissez une conversation dans la liste ou créez-en une nouvelle pour commencer à communiquer.
                </p>
                <button
                  onClick={() => setShowNewModal(true)}
                  className="mt-6 flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  <Plus size={16} />
                  Nouvelle conversation
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {showNewModal && (
        <NewConvModal
          onClose={() => setShowNewModal(false)}
          onCreated={(convId) => {
            setShowNewModal(false);
            fetchConversations().then(() => setSelectedConvId(convId));
          }}
          currentUserId={currentUserId}
        />
      )}
    </div>
  );
}
