'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Medal, TrendingUp, Zap, Radio, RefreshCw, Minus, Swords, Crown, Clock, Target, Filter, ArrowUp, ArrowDown, Circle, MessageSquare, Send, Play, Pause, SkipBack, SkipForward, ChevronRight, Columns, Volume2, VolumeX, Rewind, FastForward, RotateCcw, Eye,  } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  city: string | null;
  status: string;
}

interface LiveMatch {
  id: string;
  competition_id: string;
  round_name: string;
  match_number: number;
  tatami: number | null;
  red_name: string | null;
  red_club: string | null;
  red_score: number;
  red_penalties: number;
  blue_name: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  win_method: string | null;
  match_status: string;
  category_name: string | null;
  created_at: string;
  updated_at: string;
}

interface BracketEntry {
  id: string;
  competition_id: string;
  category_name: string;
  bracket_type: string;
  participants_count: number;
  is_generated: boolean;
  red_athlete_name: string;
  blue_athlete_name: string;
  red_score: number | null;
  blue_score: number | null;
  winner_side: string | null;
  updated_at: string;
}

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  created_at: string;
}

interface RankingEntry {
  id: string;
  athlete_name: string;
  club_name: string | null;
  category_name: string;
  competition_type: string;
  total_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  wins: number;
  losses: number;
  rank_position: number;
  rank_delta: number;
  season: string;
  gender: string;
  age_group: string;
}

interface MedalAlert {
  id: string;
  athlete_name: string;
  category_name: string;
  medal: 'gold' | 'silver' | 'bronze';
  ts: number;
}

// ─── Chat Types ───────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  competition_id: string;
  author_name: string;
  author_role: 'spectator' | 'commentator' | 'coach' | 'official';
  content: string;
  match_ref: string | null;
  is_pinned: boolean;
  created_at: string;
}

// ─── Replay Types ─────────────────────────────────────────────────────────────

interface ReplayEvent {
  id: string;
  ts: number; // seconds from match start
  type: 'score_red' | 'score_blue' | 'penalty_red' | 'penalty_blue' | 'start' | 'end' | 'timeout';
  label: string;
  detail: string;
}

type ActiveTab = 'live' | 'brackets' | 'results' | 'rankings' | 'sync';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MEDAL_STYLE: Record<string, { bg: string; border: string; text: string; glow: string; emoji: string; label: string }> = {
  gold:   { bg: 'bg-yellow-500/10', border: 'border-yellow-400/40', text: 'text-yellow-300', glow: 'shadow-yellow-500/20', emoji: '🥇', label: 'Or' },
  silver: { bg: 'bg-slate-400/10',  border: 'border-slate-300/40',  text: 'text-slate-200',  glow: 'shadow-slate-400/20',  emoji: '🥈', label: 'Argent' },
  bronze: { bg: 'bg-amber-600/10',  border: 'border-amber-500/40',  text: 'text-amber-400',  glow: 'shadow-amber-500/20',  emoji: '🥉', label: 'Bronze' },
};

const STATUS_STYLE: Record<string, string> = {
  in_progress: 'bg-green-500/20 text-green-300 border-green-500/30',
  completed:   'bg-slate-500/20 text-slate-300 border-slate-500/30',
  pending:     'bg-amber-500/20 text-amber-300 border-amber-500/30',
  cancelled:   'bg-red-500/20 text-red-300 border-red-500/30',
};

const ROLE_STYLE: Record<string, { bg: string; text: string; label: string }> = {
  commentator: { bg: 'bg-purple-500/20', text: 'text-purple-300', label: 'Commentateur' },
  official:    { bg: 'bg-blue-500/20',   text: 'text-blue-300',   label: 'Officiel' },
  coach:       { bg: 'bg-green-500/20',  text: 'text-green-300',  label: 'Coach' },
  spectator:   { bg: 'bg-white/10',      text: 'text-white/50',   label: 'Spectateur' },
};

function RankDelta({ delta }: { delta: number }) {
  if (delta > 0) return <span className="flex items-center gap-0.5 text-emerald-400 text-xs font-semibold"><ArrowUp size={10} />+{delta}</span>;
  if (delta < 0) return <span className="flex items-center gap-0.5 text-red-400 text-xs font-semibold"><ArrowDown size={10} />{delta}</span>;
  return <span className="flex items-center gap-0.5 text-white/30 text-xs"><Minus size={10} />—</span>;
}

function PulseDot({ active }: { active: boolean }) {
  return (
    <span className="relative flex h-2.5 w-2.5">
      {active && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />}
      <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${active ? 'bg-green-400' : 'bg-slate-600'}`} />
    </span>
  );
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ─── Mock replay events builder ───────────────────────────────────────────────
function buildReplayEvents(match: LiveMatch): ReplayEvent[] {
  const events: ReplayEvent[] = [
    { id: 'ev-start', ts: 0, type: 'start', label: 'Début du combat', detail: `${match.red_name || 'Rouge'} vs ${match.blue_name || 'Bleu'}` },
  ];
  // Distribute scores across 120s match duration
  const totalDuration = 120;
  const redPts = match.red_score || 0;
  const bluePts = match.blue_score || 0;
  for (let i = 0; i < redPts; i++) {
    events.push({ id: `red-${i}`, ts: Math.floor((i + 1) * (totalDuration / (redPts + bluePts + 1))), type: 'score_red', label: `+1 Rouge`, detail: match.red_name || 'Rouge' });
  }
  for (let i = 0; i < bluePts; i++) {
    events.push({ id: `blue-${i}`, ts: Math.floor((i + 1.5) * (totalDuration / (redPts + bluePts + 1))), type: 'score_blue', label: `+1 Bleu`, detail: match.blue_name || 'Bleu' });
  }
  if (match.red_penalties > 0) events.push({ id: 'pen-red', ts: 45, type: 'penalty_red', label: 'Pénalité Rouge', detail: '-1 Gam-jeom' });
  if (match.blue_penalties > 0) events.push({ id: 'pen-blue', ts: 75, type: 'penalty_blue', label: 'Pénalité Bleu', detail: '-1 Gam-jeom' });
  events.push({ id: 'ev-end', ts: totalDuration, type: 'end', label: 'Fin du combat', detail: match.winner_side ? `Vainqueur: ${match.winner_side === 'red' ? match.red_name : match.blue_name}` : 'Match nul' });
  return events.sort((a, b) => a.ts - b.ts);
}

// ─── Live Chat Panel ──────────────────────────────────────────────────────────

function LiveChatPanel({ competitionId, matchRef, canSend }: { competitionId: string; matchRef: string | null; canSend: boolean }) {
  const supabase = createClient();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [authorName, setAuthorName] = useState('Spectateur');
  const [authorRole, setAuthorRole] = useState<ChatMessage['author_role']>('spectator');
  const [sending, setSending] = useState(false);
  const [muted, setMuted] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Seed with mock messages since we don't have a real chat table
  useEffect(() => {
    const seed: ChatMessage[] = [
      { id: 'm1', competition_id: competitionId, author_name: 'Commentateur Officiel', author_role: 'commentator', content: 'Bienvenue sur le stream en direct ! Suivez tous les combats en temps réel.', match_ref: null, is_pinned: true, created_at: new Date(Date.now() - 300000).toISOString() },
      { id: 'm2', competition_id: competitionId, author_name: 'Coach Dupont', author_role: 'coach', content: 'Excellent début de compétition, nos athlètes sont en grande forme aujourd\'hui !', match_ref: null, is_pinned: false, created_at: new Date(Date.now() - 240000).toISOString() },
      { id: 'm3', competition_id: competitionId, author_name: 'Arbitre Central', author_role: 'official', content: 'Rappel : les résultats officiels sont publiés après validation du jury.', match_ref: null, is_pinned: false, created_at: new Date(Date.now() - 180000).toISOString() },
      { id: 'm4', competition_id: competitionId, author_name: 'Fan TKD', author_role: 'spectator', content: 'Quel combat incroyable sur le tatami 2 ! 🔥', match_ref: null, is_pinned: false, created_at: new Date(Date.now() - 60000).toISOString() },
    ];
    setMessages(seed);
  }, [competitionId]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (!muted) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, muted]);

  // Realtime subscription (would connect to a stream_chat table if it existed)
  useEffect(() => {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    const ch = supabase
      .channel(`stream-chat-${competitionId}`)
      .subscribe();
    channelRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [competitionId]);

  const handleSend = () => {
    if (!input.trim() || !canSend) return;
    setSending(true);
    const newMsg: ChatMessage = {
      id: `local-${Date.now()}`,
      competition_id: competitionId,
      author_name: authorName || 'Anonyme',
      author_role: authorRole,
      content: input.trim(),
      match_ref: matchRef,
      is_pinned: false,
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, newMsg]);
    setInput('');
    setSending(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const pinnedMsg = messages.find(m => m.is_pinned);

  return (
    <div className="flex flex-col h-full bg-[#0d1117] rounded-xl border border-white/10 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-white/5 shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare size={14} className="text-purple-400" />
          <span className="text-sm font-bold text-white">Chat en Direct</span>
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-green-500/20 text-green-300 border border-green-500/30 font-semibold">{messages.length}</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setMuted(m => !m)} className="p-1.5 rounded-lg hover:bg-white/10 transition-colors">
            {muted ? <VolumeX size={13} className="text-white/30" /> : <Volume2 size={13} className="text-white/50" />}
          </button>
          <div className="flex items-center gap-1.5">
            <PulseDot active={true} />
            <span className="text-xs text-white/30">Live</span>
          </div>
        </div>
      </div>

      {/* Pinned message */}
      {pinnedMsg && (
        <div className="mx-3 mt-3 px-3 py-2 rounded-lg bg-purple-500/10 border border-purple-500/20 shrink-0">
          <p className="text-[10px] font-bold text-purple-400 uppercase tracking-widest mb-0.5">📌 Épinglé</p>
          <p className="text-xs text-white/70">{pinnedMsg.content}</p>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 min-h-0">
        {messages.filter(m => !m.is_pinned).map(msg => {
          const rs = ROLE_STYLE[msg.author_role] || ROLE_STYLE.spectator;
          return (
            <div key={msg.id} className="flex gap-2.5">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${rs.bg} ${rs.text}`}>
                {msg.author_name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className={`text-[10px] font-bold ${rs.text}`}>{msg.author_name}</span>
                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full ${rs.bg} ${rs.text} font-semibold`}>{rs.label}</span>
                  {msg.match_ref && <span className="text-[9px] text-white/20">· {msg.match_ref}</span>}
                </div>
                <p className="text-xs text-white/70 leading-relaxed break-words">{msg.content}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Identity selector + Input — only for users who can send messages */}
      {canSend ? (
        <>
          <div className="px-3 pt-2 shrink-0">
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                value={authorName}
                onChange={e => setAuthorName(e.target.value)}
                placeholder="Votre nom"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-purple-500/50"
              />
              <select
                value={authorRole}
                onChange={e => setAuthorRole(e.target.value as ChatMessage['author_role'])}
                className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white/70 focus:outline-none focus:border-purple-500/50"
              >
                <option value="spectator">Spectateur</option>
                <option value="commentator">Commentateur</option>
                <option value="coach">Coach</option>
                <option value="official">Officiel</option>
              </select>
            </div>
          </div>
          <div className="px-3 pb-3 shrink-0">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Écrire un commentaire..."
                maxLength={280}
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-white/20 focus:outline-none focus:border-purple-500/50 transition-colors"
              />
              <button
                onClick={handleSend}
                disabled={sending || !input.trim()}
                className="px-3 py-2 rounded-lg bg-purple-500 hover:bg-purple-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Send size={13} className="text-white" />
              </button>
            </div>
            <p className="text-[10px] text-white/20 mt-1 text-right">{input.length}/280</p>
          </div>
        </>
      ) : (
        <div className="px-3 pb-3 pt-2 shrink-0">
          <div className="flex items-center justify-center gap-2 py-2.5 rounded-lg bg-white/5 border border-white/10">
            <span className="text-xs text-white/30">Connectez-vous pour participer au chat</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Replay Controls Panel ────────────────────────────────────────────────────

function ReplayControlsPanel({ match }: { match: LiveMatch | null }) {
  const DURATION = 120; // 2 min match
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(match?.id || null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const events = match ? buildReplayEvents(match) : [];
  const eventsUpToNow = events.filter(e => e.ts <= currentTime);
  const currentEvent = eventsUpToNow[eventsUpToNow.length - 1] || null;

  // Compute score at current time
  const redScore = eventsUpToNow.filter(e => e.type === 'score_red').length;
  const blueScore = eventsUpToNow.filter(e => e.type === 'score_blue').length;
  const redPenalties = eventsUpToNow.filter(e => e.type === 'penalty_red').length;
  const bluePenalties = eventsUpToNow.filter(e => e.type === 'penalty_blue').length;

  useEffect(() => {
    if (match) setCurrentTime(0);
  }, [match?.id]);

  useEffect(() => {
    if (isPlaying) {
      intervalRef.current = setInterval(() => {
        setCurrentTime(prev => {
          if (prev >= DURATION) { setIsPlaying(false); return DURATION; }
          return prev + speed;
        });
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isPlaying, speed]);

  const progress = (currentTime / DURATION) * 100;

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCurrentTime(Number(e.target.value));
    setIsPlaying(false);
  };

  const jumpToEvent = (ev: ReplayEvent) => {
    setCurrentTime(ev.ts);
    setIsPlaying(false);
  };

  const reset = () => { setCurrentTime(0); setIsPlaying(false); };
  const skipBack = () => setCurrentTime(t => Math.max(0, t - 10));
  const skipForward = () => setCurrentTime(t => Math.min(DURATION, t + 10));
  const prevEvent = () => {
    const prev = [...events].reverse().find(e => e.ts < currentTime);
    if (prev) setCurrentTime(prev.ts);
  };
  const nextEvent = () => {
    const next = events.find(e => e.ts > currentTime);
    if (next) setCurrentTime(next.ts);
  };

  if (!match) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 py-16">
        <Rewind size={32} className="text-white/10" />
        <p className="text-white/30 text-sm text-center">Sélectionnez un combat terminé<br />pour accéder au replay</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Match header */}
      <div className="rounded-xl border border-white/10 bg-white/3 p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-xs text-white/30 uppercase tracking-widest font-semibold">{match.round_name || 'Match'} · {match.category_name || '—'}</p>
            <p className="text-sm font-bold text-white mt-0.5">Replay du Combat</p>
          </div>
          <span className="text-xs px-2 py-1 rounded-lg bg-orange-500/20 text-orange-300 border border-orange-500/30 font-semibold flex items-center gap-1.5">
            <Rewind size={11} /> Replay
          </span>
        </div>

        {/* Score display */}
        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1 rounded-lg bg-red-500/10 border border-red-500/20 p-3 text-center">
            <p className="text-xs text-red-300/60 truncate mb-1">{match.red_name || 'Rouge'}</p>
            <p className="text-3xl font-black text-red-300">{redScore}</p>
            {redPenalties > 0 && <p className="text-[10px] text-red-400/50 mt-0.5">-{redPenalties}P</p>}
          </div>
          <div className="text-center shrink-0">
            <p className="text-white/20 font-bold text-lg">VS</p>
            <p className="text-xs text-white/30 mt-1">{formatTime(currentTime)}</p>
          </div>
          <div className="flex-1 rounded-lg bg-blue-500/10 border border-blue-500/20 p-3 text-center">
            <p className="text-xs text-blue-300/60 truncate mb-1">{match.blue_name || 'Bleu'}</p>
            <p className="text-3xl font-black text-blue-300">{blueScore}</p>
            {bluePenalties > 0 && <p className="text-[10px] text-blue-400/50 mt-0.5">-{bluePenalties}P</p>}
          </div>
        </div>

        {/* Progress bar */}
        <div className="mb-3">
          <input
            type="range"
            min={0}
            max={DURATION}
            value={currentTime}
            onChange={handleSeek}
            className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
            style={{ background: `linear-gradient(to right, #ef4444 ${progress}%, rgba(255,255,255,0.1) ${progress}%)` }}
          />
          <div className="flex justify-between text-[10px] text-white/20 mt-1">
            <span>0:00</span>
            <span>{formatTime(DURATION)}</span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-2">
          <button onClick={reset} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors" title="Recommencer">
            <RotateCcw size={14} className="text-white/50" />
          </button>
          <button onClick={prevEvent} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors" title="Événement précédent">
            <SkipBack size={14} className="text-white/50" />
          </button>
          <button onClick={skipBack} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors" title="-10s">
            <Rewind size={14} className="text-white/50" />
          </button>
          <button
            onClick={() => setIsPlaying(p => !p)}
            className="p-3 rounded-xl bg-orange-500 hover:bg-orange-600 transition-colors shadow-lg shadow-orange-500/30"
          >
            {isPlaying ? <Pause size={16} className="text-white" /> : <Play size={16} className="text-white" />}
          </button>
          <button onClick={skipForward} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors" title="+10s">
            <FastForward size={14} className="text-white/50" />
          </button>
          <button onClick={nextEvent} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors" title="Événement suivant">
            <SkipForward size={14} className="text-white/50" />
          </button>
          {/* Speed selector */}
          <div className="flex items-center gap-1 ml-2">
            {[0.5, 1, 2].map(s => (
              <button
                key={s}
                onClick={() => setSpeed(s)}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition-colors ${speed === s ? 'bg-orange-500/30 text-orange-300 border border-orange-500/40' : 'bg-white/5 text-white/30 hover:bg-white/10'}`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Event timeline */}
      <div className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
        <div className="px-4 py-3 bg-white/5 border-b border-white/10">
          <p className="text-xs font-bold text-white flex items-center gap-2">
            <Clock size={12} className="text-orange-400" /> Chronologie des Événements
          </p>
        </div>
        <div className="divide-y divide-white/5 max-h-48 overflow-y-auto">
          {events.map(ev => {
            const isPast = ev.ts <= currentTime;
            const isCurrent = currentEvent?.id === ev.id;
            const typeColor: Record<string, string> = {
              score_red: 'text-red-400',
              score_blue: 'text-blue-400',
              penalty_red: 'text-red-300/60',
              penalty_blue: 'text-blue-300/60',
              start: 'text-green-400',
              end: 'text-yellow-400',
              timeout: 'text-amber-400',
            };
            return (
              <button
                key={ev.id}
                onClick={() => jumpToEvent(ev)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/5 ${isCurrent ? 'bg-orange-500/10' : ''}`}
              >
                <span className={`text-xs font-mono font-bold shrink-0 ${isPast ? 'text-white/50' : 'text-white/20'}`}>{formatTime(ev.ts)}</span>
                <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${isPast ? 'bg-orange-400' : 'bg-white/10'}`} />
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-semibold ${typeColor[ev.type] || 'text-white/50'} ${isPast ? '' : 'opacity-40'}`}>{ev.label}</p>
                  <p className="text-[10px] text-white/30 truncate">{ev.detail}</p>
                </div>
                {isCurrent && <span className="text-[10px] text-orange-400 font-bold shrink-0">▶ Actuel</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Side-by-Side Sync Panel ──────────────────────────────────────────────────

function SyncPanel({ brackets, rankings, finalResults, loading }: {
  brackets: BracketEntry[];
  rankings: RankingEntry[];
  finalResults: FinalResult[];
  loading: boolean;
}) {
  const [syncCategory, setSyncCategory] = useState('');
  const [highlightAthlete, setHighlightAthlete] = useState('');

  const categories = Array.from(new Set([
    ...brackets.map(b => b.category_name),
    ...finalResults.map(r => r.category_name),
  ])).filter(Boolean).sort();

  const filteredBrackets = syncCategory ? brackets.filter(b => b.category_name === syncCategory) : brackets;
  const filteredRankings = rankings.slice(0, 20);
  const filteredResults = syncCategory ? finalResults.filter(r => r.category_name === syncCategory) : finalResults;

  // Athletes in brackets
  const bracketAthletes = new Set(filteredBrackets.flatMap(b => [b.red_athlete_name, b.blue_athlete_name].filter(Boolean)));

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Columns size={13} className="text-cyan-400" />
          <span className="text-xs font-bold text-white">Vue Synchronisée</span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSyncCategory('')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${syncCategory === '' ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300' : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'}`}
          >
            Toutes catégories
          </button>
          {categories.slice(0, 6).map(cat => (
            <button
              key={cat}
              onClick={() => setSyncCategory(cat)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${syncCategory === cat ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300' : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'}`}
            >
              {cat}
            </button>
          ))}
        </div>
        {highlightAthlete && (
          <button onClick={() => setHighlightAthlete('')} className="ml-auto text-xs text-white/30 hover:text-white/60 flex items-center gap-1">
            <Eye size={11} /> Effacer suivi
          </button>
        )}
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* LEFT: Brackets */}
        <div className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
          <div className="px-4 py-3 bg-white/5 border-b border-white/10 flex items-center justify-between">
            <p className="text-sm font-bold text-white flex items-center gap-2">
              <Target size={13} className="text-cyan-400" /> Tableaux
            </p>
            <span className="text-xs text-white/30">{filteredBrackets.length} entrées</span>
          </div>
          {loading && filteredBrackets.length === 0 && (
            <div className="flex items-center justify-center py-10"><RefreshCw size={18} className="text-white/20 animate-spin" /></div>
          )}
          {!loading && filteredBrackets.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <Target size={24} className="text-white/10" />
              <p className="text-white/30 text-xs">Aucun tableau disponible</p>
            </div>
          )}
          <div className="divide-y divide-white/5 max-h-[480px] overflow-y-auto">
            {filteredBrackets.map(bracket => {
              const redHighlighted = highlightAthlete && bracket.red_athlete_name?.toLowerCase().includes(highlightAthlete.toLowerCase());
              const blueHighlighted = highlightAthlete && bracket.blue_athlete_name?.toLowerCase().includes(highlightAthlete.toLowerCase());
              return (
                <div key={bracket.id} className="px-4 py-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-bold text-white/70 truncate">{bracket.category_name}</p>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-semibold ${bracket.is_generated ? 'bg-green-500/20 text-green-300 border-green-500/30' : 'bg-amber-500/20 text-amber-300 border-amber-500/30'}`}>
                      {bracket.is_generated ? 'Généré' : 'Attente'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <button
                      onClick={() => setHighlightAthlete(bracket.red_athlete_name || '')}
                      className={`w-full flex items-center justify-between rounded-lg px-3 py-2 border text-left transition-all ${bracket.winner_side === 'red' ? 'bg-red-500/15 border-red-500/30' : redHighlighted ? 'bg-red-500/10 border-red-500/20' : 'bg-white/5 border-white/10 hover:bg-white/8'}`}
                    >
                      <span className="text-xs font-semibold text-red-300 truncate">{bracket.red_athlete_name || '—'}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {bracket.red_score !== null && <span className="text-xs font-black text-white/60">{bracket.red_score}</span>}
                        {bracket.winner_side === 'red' && <Crown size={11} className="text-yellow-400" />}
                      </div>
                    </button>
                    <button
                      onClick={() => setHighlightAthlete(bracket.blue_athlete_name || '')}
                      className={`w-full flex items-center justify-between rounded-lg px-3 py-2 border text-left transition-all ${bracket.winner_side === 'blue' ? 'bg-blue-500/15 border-blue-500/30' : blueHighlighted ? 'bg-blue-500/10 border-blue-500/20' : 'bg-white/5 border-white/10 hover:bg-white/8'}`}
                    >
                      <span className="text-xs font-semibold text-blue-300 truncate">{bracket.blue_athlete_name || '—'}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {bracket.blue_score !== null && <span className="text-xs font-black text-white/60">{bracket.blue_score}</span>}
                        {bracket.winner_side === 'blue' && <Crown size={11} className="text-yellow-400" />}
                      </div>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Rankings */}
        <div className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
          <div className="px-4 py-3 bg-white/5 border-b border-white/10 flex items-center justify-between">
            <p className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp size={13} className="text-cyan-400" /> Classements
            </p>
            <span className="text-xs text-white/30">{filteredRankings.length} athlètes</span>
          </div>
          {loading && filteredRankings.length === 0 && (
            <div className="flex items-center justify-center py-10"><RefreshCw size={18} className="text-white/20 animate-spin" /></div>
          )}
          {!loading && filteredRankings.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <TrendingUp size={24} className="text-white/10" />
              <p className="text-white/30 text-xs">Aucun classement disponible</p>
            </div>
          )}
          <div className="divide-y divide-white/5 max-h-[480px] overflow-y-auto">
            {filteredRankings.map(entry => {
              const isHighlighted = highlightAthlete && entry.athlete_name.toLowerCase().includes(highlightAthlete.toLowerCase());
              const isInBracket = bracketAthletes.has(entry.athlete_name);
              return (
                <button
                  key={entry.id}
                  onClick={() => setHighlightAthlete(entry.athlete_name)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/5 ${isHighlighted ? 'bg-cyan-500/10 border-l-2 border-cyan-500' : ''}`}
                >
                  <div className="w-7 text-center shrink-0">
                    {entry.rank_position === 1 && <span className="text-base">🥇</span>}
                    {entry.rank_position === 2 && <span className="text-base">🥈</span>}
                    {entry.rank_position === 3 && <span className="text-base">🥉</span>}
                    {entry.rank_position > 3 && <span className="text-xs font-bold text-white/30">{entry.rank_position}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-semibold text-white truncate">{entry.athlete_name}</p>
                      {isInBracket && <span className="text-[9px] px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold shrink-0">Tableau</span>}
                    </div>
                    <p className="text-[10px] text-white/30 truncate">{entry.club_name || '—'} · {entry.category_name}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-white">{entry.total_points}</p>
                    <RankDelta delta={entry.rank_delta} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sync summary: results for selected category */}
      {filteredResults.length > 0 && (
        <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 overflow-hidden">
          <div className="px-4 py-3 bg-white/5 border-b border-white/10 flex items-center justify-between">
            <p className="text-sm font-bold text-white flex items-center gap-2">
              <Trophy size={13} className="text-cyan-400" /> Résultats Synchronisés
              {syncCategory && <span className="text-xs text-cyan-300/60">— {syncCategory}</span>}
            </p>
            <span className="text-xs text-white/30">{filteredResults.length} résultats</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 p-3">
            {filteredResults.slice(0, 12).map(result => {
              const ms = result.medal ? MEDAL_STYLE[result.medal] : null;
              const isHighlighted = highlightAthlete && result.athlete_name.toLowerCase().includes(highlightAthlete.toLowerCase());
              return (
                <button
                  key={result.id}
                  onClick={() => setHighlightAthlete(result.athlete_name)}
                  className={`rounded-lg border p-2.5 text-left transition-all hover:bg-white/5 ${ms ? `${ms.bg} ${ms.border}` : 'bg-white/3 border-white/10'} ${isHighlighted ? 'ring-1 ring-cyan-500/50' : ''}`}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="text-base">{ms ? ms.emoji : `#${result.final_rank}`}</span>
                    <span className="text-[10px] text-white/30 truncate">{result.category_name}</span>
                  </div>
                  <p className="text-xs font-semibold text-white truncate">{result.athlete_name}</p>
                  <p className="text-[10px] text-white/30 truncate">{result.athlete_club || '—'}</p>
                  <p className="text-[10px] font-bold text-white/50 mt-1">{result.ranking_points_awarded} pts</p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CompetitionStreamPage() {
  const supabase = createClient();
  const { profile } = useAuth();
  const perms = getPermissions(profile?.role, profile?.isSuperAdmin ?? false);
  const canSend = perms.canSendMessages;
  const canManageStream = perms.canEditCompetitions;

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('live');

  const [liveMatches, setLiveMatches] = useState<LiveMatch[]>([]);
  const [brackets, setBrackets] = useState<BracketEntry[]>([]);
  const [finalResults, setFinalResults] = useState<FinalResult[]>([]);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);

  const [loading, setLoading] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [medalAlerts, setMedalAlerts] = useState<MedalAlert[]>([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [mounted, setMounted] = useState(false);

  // Chat & Replay state
  const [showChat, setShowChat] = useState(false);
  const [replayMatch, setReplayMatch] = useState<LiveMatch | null>(null);
  const [showReplay, setShowReplay] = useState(false);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const alertTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => { setMounted(true); }, []);

  // ── Fetch competitions ──────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, city, status')
      .in('status', ['active', 'ongoing', 'in_progress', 'published'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) {
      setCompetitions(data as Competition[]);
      setSelectedCompId(data[0].id);
    } else {
      const { data: all } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, city, status')
        .order('date_start', { ascending: false })
        .limit(20);
      if (all) {
        setCompetitions(all as Competition[]);
        if (all.length > 0) setSelectedCompId(all[0].id);
      }
    }
  }, []);

  // ── Fetch all live data ─────────────────────────────────────────────────────
  const fetchLiveData = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);

    const [matchRes, bracketRes, finalRes, rankRes] = await Promise.all([
      supabase.from('kyorugi_matches').select('*').eq('competition_id', compId).order('updated_at', { ascending: false }).limit(40),
      supabase.from('competition_brackets').select('*').eq('competition_id', compId).order('updated_at', { ascending: false }).limit(30),
      supabase.from('competition_final_results').select('*').eq('competition_id', compId).order('final_rank').limit(60),
      supabase.from('historical_leaderboard').select('*').order('rank_position').limit(50),
    ]);

    if (matchRes.data) setLiveMatches(matchRes.data as LiveMatch[]);
    if (bracketRes.data) setBrackets(bracketRes.data as BracketEntry[]);
    if (finalRes.data) setFinalResults(finalRes.data as FinalResult[]);
    if (rankRes.data) setRankings(rankRes.data as RankingEntry[]);

    setLastUpdate(new Date());
    setLoading(false);
  }, []);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  useEffect(() => {
    if (selectedCompId) fetchLiveData(selectedCompId);
  }, [selectedCompId, fetchLiveData]);

  // ── Realtime subscriptions ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;

    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const ch = supabase
      .channel(`competition-stream-${selectedCompId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches', filter: `competition_id=eq.${selectedCompId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setLiveMatches(prev => [payload.new as LiveMatch, ...prev].slice(0, 40));
          } else if (payload.eventType === 'UPDATE') {
            setLiveMatches(prev => prev.map(m => m.id === payload.new.id ? payload.new as LiveMatch : m));
          } else if (payload.eventType === 'DELETE') {
            setLiveMatches(prev => prev.filter(m => m.id !== payload.old.id));
          }
          setLastUpdate(new Date());
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_brackets', filter: `competition_id=eq.${selectedCompId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setBrackets(prev => [payload.new as BracketEntry, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setBrackets(prev => prev.map(b => b.id === payload.new.id ? payload.new as BracketEntry : b));
          }
          setLastUpdate(new Date());
        }
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'competition_final_results', filter: `competition_id=eq.${selectedCompId}` },
        (payload) => {
          const r = payload.new as FinalResult;
          setFinalResults(prev => {
            const updated = [r, ...prev].sort((a, b) => a.final_rank - b.final_rank);
            return updated.slice(0, 60);
          });
          if (r.medal) {
            const alert: MedalAlert = { id: r.id, athlete_name: r.athlete_name, category_name: r.category_name, medal: r.medal as 'gold' | 'silver' | 'bronze', ts: Date.now() };
            setMedalAlerts(prev => [alert, ...prev].slice(0, 3));
            if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
            alertTimerRef.current = setTimeout(() => setMedalAlerts([]), 7000);
          }
          setLastUpdate(new Date());
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'historical_leaderboard' },
        () => {
          supabase.from('historical_leaderboard').select('*').order('rank_position').limit(50)
            .then(({ data }) => { if (data) setRankings(data as RankingEntry[]); });
          setLastUpdate(new Date());
        }
      )
      .subscribe((status) => {
        setIsConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = ch;

    return () => {
      supabase.removeChannel(ch);
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    };
  }, [selectedCompId]);

  // ── Derived data ────────────────────────────────────────────────────────────
  const activeMatches = liveMatches.filter(m => m.match_status === 'in_progress');
  const completedMatches = liveMatches.filter(m => m.match_status === 'completed');
  const medalResults = finalResults.filter(r => r.medal);

  const categories = Array.from(new Set(finalResults.map(r => r.category_name))).sort();
  const filteredResults = filterCategory ? finalResults.filter(r => r.category_name === filterCategory) : finalResults;

  const medalTally = (() => {
    const map: Record<string, { club: string; gold: number; silver: number; bronze: number }> = {};
    medalResults.forEach(r => {
      const club = r.athlete_club || 'Indépendant';
      if (!map[club]) map[club] = { club, gold: 0, silver: 0, bronze: 0 };
      if (r.medal === 'gold') map[club].gold++;
      else if (r.medal === 'silver') map[club].silver++;
      else if (r.medal === 'bronze') map[club].bronze++;
    });
    return Object.values(map).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze).slice(0, 10);
  })();

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; count: number }[] = [
    { key: 'live',     label: 'Combats Live',    icon: <Zap size={13} />,         count: activeMatches.length },
    { key: 'brackets', label: 'Tableaux',         icon: <Target size={13} />,      count: brackets.length },
    { key: 'results',  label: 'Résultats Finaux', icon: <Trophy size={13} />,      count: finalResults.length },
    { key: 'rankings', label: 'Classements',      icon: <TrendingUp size={13} />,  count: rankings.length },
    { key: 'sync',     label: 'Sync',             icon: <Columns size={13} />,     count: 0 },
  ];

  return (
    <div className="min-h-screen bg-[#07090f] text-white">
      <TopBar />

      {/* ── Medal Alert Toasts ──────────────────────────────────────────────── */}
      <div className="fixed top-20 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {medalAlerts.map((alert) => {
          const s = MEDAL_STYLE[alert.medal];
          return (
            <div key={alert.id} className={`rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-xl ${s.bg} ${s.border} shadow-lg ${s.glow} animate-pulse`}>
              <div className="flex items-center gap-3">
                <span className="text-2xl">{s.emoji}</span>
                <div>
                  <p className={`text-[10px] font-bold uppercase tracking-widest opacity-60 ${s.text}`}>Nouvelle Médaille !</p>
                  <p className="font-bold text-sm text-white leading-tight">{alert.athlete_name}</p>
                  <p className={`text-xs ${s.text} opacity-70`}>{alert.category_name}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">

        {/* ── Page Header ──────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-orange-500 flex items-center justify-center shadow-lg shadow-red-500/30">
              <Radio size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white leading-tight">Résultats en Direct</h1>
              <p className="text-xs text-white/40">Streaming compétition — scores, tableaux & classements</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Chat toggle */}
            <button
              onClick={() => setShowChat(c => !c)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${showChat ? 'bg-purple-500/20 border-purple-500/40 text-purple-300' : 'bg-white/5 border-white/10 text-white/50 hover:bg-white/10'}`}
            >
              <MessageSquare size={12} />
              Chat
            </button>

            {/* Replay toggle */}
            <button
              onClick={() => setShowReplay(r => !r)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${showReplay ? 'bg-orange-500/20 border-orange-500/40 text-orange-300' : 'bg-white/5 border-white/10 text-white/50 hover:bg-white/10'}`}
            >
              <Rewind size={12} />
              Replay
            </button>

            {/* Connection status */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10">
              <PulseDot active={isConnected} />
              <span className="text-xs text-white/50">{isConnected ? 'Connecté' : 'Déconnecté'}</span>
            </div>

            {/* Last update */}
            {mounted && lastUpdate && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10">
                <Clock size={11} className="text-white/30" />
                <span className="text-xs text-white/40">
                  {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>
            )}

            {/* Refresh */}
            <button
              onClick={() => selectedCompId && fetchLiveData(selectedCompId)}
              disabled={loading}
              className="p-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors disabled:opacity-40"
            >
              <RefreshCw size={14} className={`text-white/50 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* ── Competition Selector ──────────────────────────────────────────── */}
        {competitions.length > 0 && (
          <div className="mb-5 flex flex-wrap gap-2">
            {competitions.slice(0, 6).map(comp => (
              <button
                key={comp.id}
                onClick={() => setSelectedCompId(comp.id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
                  selectedCompId === comp.id
                    ? 'bg-red-500/20 border-red-500/50 text-red-300' :'bg-white/5 border-white/10 text-white/50 hover:bg-white/10 hover:text-white/70'
                }`}
              >
                {comp.name}
                {(comp.status === 'active' || comp.status === 'ongoing' || comp.status === 'in_progress') && (
                  <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-green-400 align-middle" />
                )}
              </button>
            ))}
          </div>
        )}

        {/* ── KPI Strip ────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Combats actifs',   value: activeMatches.length,    icon: <Zap size={16} />,    color: 'text-green-400',  bg: 'bg-green-500/10',  border: 'border-green-500/20' },
            { label: 'Matchs terminés',  value: completedMatches.length, icon: <Swords size={16} />, color: 'text-blue-400',   bg: 'bg-blue-500/10',   border: 'border-blue-500/20' },
            { label: 'Médailles',        value: medalResults.length,     icon: <Medal size={16} />,  color: 'text-yellow-400', bg: 'bg-yellow-500/10', border: 'border-yellow-500/20' },
            { label: 'Athlètes classés', value: rankings.length,         icon: <Crown size={16} />,  color: 'text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/20' },
          ].map((kpi) => (
            <div key={kpi.label} className={`rounded-xl border p-4 ${kpi.bg} ${kpi.border}`}>
              <div className={`mb-2 ${kpi.color}`}>{kpi.icon}</div>
              <p className="text-2xl font-bold text-white">{kpi.value}</p>
              <p className="text-xs text-white/40 mt-0.5">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* ── Main layout: content + optional side panels ───────────────────── */}
        <div className={`flex gap-4 ${(showChat || showReplay) ? 'flex-col xl:flex-row' : ''}`}>

          {/* ── Main content area ─────────────────────────────────────────── */}
          <div className="flex-1 min-w-0">
            {/* Tabs */}
            <div className="flex gap-1 mb-5 bg-white/5 rounded-xl p-1 border border-white/10">
              {tabs.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                    activeTab === tab.key
                      ? tab.key === 'sync' ? 'bg-cyan-500 text-white shadow-lg shadow-cyan-500/30' : 'bg-red-500 text-white shadow-lg shadow-red-500/30'
                      : 'text-white/40 hover:text-white/70 hover:bg-white/5'
                  }`}
                >
                  {tab.icon}
                  <span className="hidden sm:inline">{tab.label}</span>
                  {tab.count > 0 && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-white/10 text-white/50'}`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* ── LIVE MATCHES ─────────────────────────────────────────────── */}
            {activeTab === 'live' && (
              <div className="space-y-4">
                {loading && liveMatches.length === 0 && (
                  <div className="flex items-center justify-center py-16">
                    <div className="flex flex-col items-center gap-3">
                      <RefreshCw size={24} className="text-white/20 animate-spin" />
                      <p className="text-white/30 text-sm">Chargement des combats...</p>
                    </div>
                  </div>
                )}
                {!loading && liveMatches.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 gap-3">
                    <Swords size={32} className="text-white/10" />
                    <p className="text-white/30 text-sm">Aucun combat disponible pour cette compétition</p>
                  </div>
                )}
                {activeMatches.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <PulseDot active={true} />
                      <span className="text-xs font-bold text-green-400 uppercase tracking-widest">En cours</span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {activeMatches.map(match => (
                        <MatchCard key={match.id} match={match} isLive={true} onReplay={() => { setReplayMatch(match); setShowReplay(true); }} />
                      ))}
                    </div>
                  </div>
                )}
                {completedMatches.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3 mt-4">
                      <Circle size={8} className="text-slate-500 fill-slate-500" />
                      <span className="text-xs font-bold text-white/30 uppercase tracking-widest">Terminés</span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {completedMatches.slice(0, 20).map(match => (
                        <MatchCard key={match.id} match={match} isLive={false} onReplay={() => { setReplayMatch(match); setShowReplay(true); }} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── BRACKETS ─────────────────────────────────────────────────── */}
            {activeTab === 'brackets' && (
              <div>
                {loading && brackets.length === 0 && (
                  <div className="flex items-center justify-center py-16"><RefreshCw size={24} className="text-white/20 animate-spin" /></div>
                )}
                {!loading && brackets.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 gap-3">
                    <Target size={32} className="text-white/10" />
                    <p className="text-white/30 text-sm">Aucun tableau disponible pour cette compétition</p>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {brackets.map(bracket => <BracketCard key={bracket.id} bracket={bracket} />)}
                </div>
              </div>
            )}

            {/* ── FINAL RESULTS ────────────────────────────────────────────── */}
            {activeTab === 'results' && (
              <div>
                {categories.length > 1 && (
                  <div className="flex items-center gap-2 mb-4 flex-wrap">
                    <Filter size={12} className="text-white/30" />
                    <button
                      onClick={() => setFilterCategory('')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${filterCategory === '' ? 'bg-red-500/20 border-red-500/40 text-red-300' : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'}`}
                    >
                      Toutes
                    </button>
                    {categories.map(cat => (
                      <button key={cat} onClick={() => setFilterCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${filterCategory === cat ? 'bg-red-500/20 border-red-500/40 text-red-300' : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'}`}
                      >{cat}</button>
                    ))}
                  </div>
                )}
                {loading && finalResults.length === 0 && <div className="flex items-center justify-center py-16"><RefreshCw size={24} className="text-white/20 animate-spin" /></div>}
                {!loading && finalResults.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 gap-3">
                    <Trophy size={32} className="text-white/10" />
                    <p className="text-white/30 text-sm">Aucun résultat final disponible</p>
                  </div>
                )}
                <div className="grid gap-3 lg:grid-cols-2">
                  {Array.from(new Set(filteredResults.map(r => r.category_name))).map(cat => {
                    const catResults = filteredResults.filter(r => r.category_name === cat).sort((a, b) => a.final_rank - b.final_rank);
                    return (
                      <div key={cat} className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
                        <div className="px-4 py-3 bg-white/5 border-b border-white/10 flex items-center justify-between">
                          <div>
                            <p className="text-sm font-bold text-white">{cat}</p>
                            <p className="text-xs text-white/30">{catResults[0]?.event_type || 'Kyorugi'} · {catResults.length} athlètes</p>
                          </div>
                          <div className="flex gap-1">
                            {catResults.filter(r => r.medal).map(r => (
                              <span key={r.id} className="text-base">{MEDAL_STYLE[r.medal!]?.emoji}</span>
                            ))}
                          </div>
                        </div>
                        <div className="divide-y divide-white/5">
                          {catResults.map(result => {
                            const ms = result.medal ? MEDAL_STYLE[result.medal] : null;
                            return (
                              <div key={result.id} className={`flex items-center gap-3 px-4 py-2.5 ${ms ? ms.bg : ''}`}>
                                <span className={`text-lg font-black w-7 text-center ${ms ? ms.text : 'text-white/20'}`}>
                                  {ms ? ms.emoji : result.final_rank}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-semibold text-white truncate">{result.athlete_name}</p>
                                  <p className="text-xs text-white/30 truncate">{result.athlete_club || '—'}</p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-xs font-bold text-white/70">{result.ranking_points_awarded} pts</p>
                                  <RankDelta delta={result.ranking_delta} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {medalTally.length > 0 && (
                  <div className="mt-6 rounded-xl border border-white/10 bg-white/3 overflow-hidden">
                    <div className="px-4 py-3 bg-white/5 border-b border-white/10">
                      <p className="text-sm font-bold text-white flex items-center gap-2"><Medal size={14} className="text-yellow-400" /> Tableau des Médailles</p>
                    </div>
                    <div className="divide-y divide-white/5">
                      {medalTally.map((row, i) => (
                        <div key={row.club} className="flex items-center gap-3 px-4 py-2.5">
                          <span className="text-xs font-bold text-white/30 w-5 text-center">{i + 1}</span>
                          <p className="flex-1 text-sm text-white/80 font-medium truncate">{row.club}</p>
                          <div className="flex items-center gap-3 text-xs font-bold">
                            <span className="text-yellow-400">{row.gold}🥇</span>
                            <span className="text-slate-300">{row.silver}🥈</span>
                            <span className="text-amber-500">{row.bronze}🥉</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── RANKINGS ─────────────────────────────────────────────────── */}
            {activeTab === 'rankings' && (
              <div>
                {loading && rankings.length === 0 && <div className="flex items-center justify-center py-16"><RefreshCw size={24} className="text-white/20 animate-spin" /></div>}
                {!loading && rankings.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 gap-3">
                    <TrendingUp size={32} className="text-white/10" />
                    <p className="text-white/30 text-sm">Aucun classement disponible</p>
                  </div>
                )}
                {rankings.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
                    <div className="px-4 py-3 bg-white/5 border-b border-white/10 flex items-center justify-between">
                      <p className="text-sm font-bold text-white flex items-center gap-2">
                        <TrendingUp size={14} className="text-purple-400" /> Classement Général
                      </p>
                      <span className="text-xs text-white/30">{rankings.length} athlètes</span>
                    </div>
                    <div className="divide-y divide-white/5">
                      {rankings.map((entry) => (
                        <div key={entry.id} className={`flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors ${entry.rank_position <= 3 ? 'bg-white/3' : ''}`}>
                          <div className="w-8 text-center shrink-0">
                            {entry.rank_position === 1 && <span className="text-lg">🥇</span>}
                            {entry.rank_position === 2 && <span className="text-lg">🥈</span>}
                            {entry.rank_position === 3 && <span className="text-lg">🥉</span>}
                            {entry.rank_position > 3 && <span className="text-sm font-bold text-white/30">{entry.rank_position}</span>}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{entry.athlete_name}</p>
                            <p className="text-xs text-white/30 truncate">{entry.club_name || '—'} · {entry.category_name}</p>
                          </div>
                          <div className="hidden sm:flex items-center gap-4 text-xs text-white/40 shrink-0">
                            <span className="text-yellow-400 font-semibold">{entry.gold_medals}🥇</span>
                            <span className="text-slate-300">{entry.silver_medals}🥈</span>
                            <span className="text-amber-500">{entry.bronze_medals}🥉</span>
                            <span className="text-white/30">{entry.wins}V/{entry.losses}D</span>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold text-white">{entry.total_points}</p>
                            <RankDelta delta={entry.rank_delta} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── SYNC VIEW ────────────────────────────────────────────────── */}
            {activeTab === 'sync' && (
              <SyncPanel brackets={brackets} rankings={rankings} finalResults={finalResults} loading={loading} />
            )}
          </div>

          {/* ── Side Panels ───────────────────────────────────────────────── */}
          {(showChat || showReplay) && (
            <div className="xl:w-80 flex flex-col gap-4 shrink-0">

              {/* Replay Panel */}
              {showReplay && (
                <div className="rounded-xl border border-orange-500/20 bg-[#0d1117] overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-white/5">
                    <div className="flex items-center gap-2">
                      <Rewind size={14} className="text-orange-400" />
                      <span className="text-sm font-bold text-white">Contrôles Replay</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {completedMatches.length > 0 && (
                        <select
                          onChange={e => {
                            const m = completedMatches.find(x => x.id === e.target.value);
                            if (m) setReplayMatch(m);
                          }}
                          value={replayMatch?.id || ''}
                          className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white/70 focus:outline-none max-w-[120px]"
                        >
                          <option value="">Choisir match</option>
                          {completedMatches.slice(0, 10).map(m => (
                            <option key={m.id} value={m.id}>
                              {m.red_name?.split(' ')[0] || 'R'} vs {m.blue_name?.split(' ')[0] || 'B'}
                            </option>
                          ))}
                        </select>
                      )}
                      <button onClick={() => setShowReplay(false)} className="p-1 rounded hover:bg-white/10 transition-colors">
                        <ChevronRight size={14} className="text-white/30" />
                      </button>
                    </div>
                  </div>
                  <div className="p-4">
                    <ReplayControlsPanel match={replayMatch} />
                  </div>
                </div>
              )}

              {/* Chat Panel */}
              {showChat && (
                <div className="h-[520px] flex flex-col">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-white/30">Commentaires en direct</span>
                    <button onClick={() => setShowChat(false)} className="p-1 rounded hover:bg-white/10 transition-colors">
                      <ChevronRight size={14} className="text-white/30" />
                    </button>
                  </div>
                  <div className="flex-1 min-h-0">
                    <LiveChatPanel
                      competitionId={selectedCompId}
                      matchRef={replayMatch ? `Match #${replayMatch.match_number}` : null}
                      canSend={canSend}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Match Card ───────────────────────────────────────────────────────────────

function MatchCard({ match, isLive, onReplay }: { match: LiveMatch; isLive: boolean; onReplay: () => void }) {
  const redWon = match.winner_side === 'red';
  const blueWon = match.winner_side === 'blue';

  return (
    <div className={`rounded-xl border overflow-hidden transition-all ${
      isLive ? 'border-green-500/30 bg-green-500/5 shadow-lg shadow-green-500/10' : 'border-white/10 bg-white/3'
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-white/5">
        <div className="flex items-center gap-2">
          {isLive && <PulseDot active={true} />}
          <span className="text-xs font-semibold text-white/50">{match.round_name || 'Match'}</span>
          {match.category_name && <span className="text-xs text-white/30">· {match.category_name}</span>}
        </div>
        <div className="flex items-center gap-2">
          {match.tatami && <span className="text-xs text-white/30">Tatami {match.tatami}</span>}
          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${STATUS_STYLE[match.match_status] || STATUS_STYLE.pending}`}>
            {match.match_status === 'in_progress' ? 'En cours' : match.match_status === 'completed' ? 'Terminé' : match.match_status}
          </span>
          {!isLive && (
            <button
              onClick={onReplay}
              className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-300 text-[10px] font-semibold hover:bg-orange-500/25 transition-colors"
            >
              <Play size={9} /> Replay
            </button>
          )}
        </div>
      </div>

      {/* Scores */}
      <div className="px-3 py-3 flex items-center gap-2">
        {/* Red side */}
        <div className={`flex-1 min-w-0 rounded-lg p-2.5 border transition-all ${redWon ? 'bg-red-500/20 border-red-500/40' : 'bg-red-500/5 border-red-500/10'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-red-300 truncate">{match.red_name || 'Rouge'}</p>
              <p className="text-[10px] text-white/30 truncate">{match.red_club || '—'}</p>
            </div>
            <div className="text-right shrink-0">
              <p className={`text-2xl font-black ${redWon ? 'text-red-300' : 'text-white/70'}`}>{match.red_score}</p>
              {match.red_penalties > 0 && <p className="text-[10px] text-red-400/60">-{match.red_penalties}P</p>}
            </div>
          </div>
          {redWon && <p className="text-[10px] font-bold text-red-300 mt-1 uppercase tracking-widest">Vainqueur {match.win_method ? `· ${match.win_method}` : ''}</p>}
        </div>

        <span className="text-white/20 font-bold text-sm shrink-0">VS</span>

        {/* Blue side */}
        <div className={`flex-1 min-w-0 rounded-lg p-2.5 border transition-all ${blueWon ? 'bg-blue-500/20 border-blue-500/40' : 'bg-blue-500/5 border-blue-500/10'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="text-right min-w-0 flex-1">
              <p className="text-xs font-bold text-blue-300 truncate">{match.blue_name || 'Bleu'}</p>
              <p className="text-[10px] text-white/30 truncate">{match.blue_club || '—'}</p>
            </div>
            <div className="text-right shrink-0">
              <p className={`text-2xl font-black ${blueWon ? 'text-blue-300' : 'text-white/70'}`}>{match.blue_score}</p>
              {match.blue_penalties > 0 && <p className="text-[10px] text-blue-400/60">-{match.blue_penalties}P</p>}
            </div>
          </div>
          {blueWon && <p className="text-[10px] font-bold text-blue-300 mt-1 uppercase tracking-widest text-right">Vainqueur {match.win_method ? `· ${match.win_method}` : ''}</p>}
        </div>
      </div>
    </div>
  );
}

// ─── Bracket Card ─────────────────────────────────────────────────────────────

function BracketCard({ bracket }: { bracket: BracketEntry }) {
  const hasResult = bracket.winner_side !== null;
  const redWon = bracket.winner_side === 'red';
  const blueWon = bracket.winner_side === 'blue';

  return (
    <div className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
      <div className="px-4 py-3 bg-white/5 border-b border-white/10">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-white truncate">{bracket.category_name}</p>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-white/30">{bracket.participants_count} athlètes</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${bracket.is_generated ? 'bg-green-500/20 text-green-300 border-green-500/30' : 'bg-amber-500/20 text-amber-300 border-amber-500/30'}`}>
              {bracket.is_generated ? 'Généré' : 'En attente'}
            </span>
          </div>
        </div>
        <p className="text-xs text-white/30 mt-0.5 capitalize">{bracket.bracket_type?.replace(/_/g, ' ') || 'Élimination directe'}</p>
      </div>

      {(bracket.red_athlete_name || bracket.blue_athlete_name) && (
        <div className="px-4 py-3 space-y-2">
          <div className={`flex items-center justify-between rounded-lg px-3 py-2 border ${redWon ? 'bg-red-500/15 border-red-500/30' : 'bg-white/5 border-white/10'}`}>
            <span className="text-xs font-semibold text-red-300 truncate">{bracket.red_athlete_name || '—'}</span>
            <div className="flex items-center gap-2 shrink-0">
              {bracket.red_score !== null && <span className={`text-sm font-black ${redWon ? 'text-red-300' : 'text-white/50'}`}>{bracket.red_score}</span>}
              {redWon && <Crown size={12} className="text-yellow-400" />}
            </div>
          </div>
          <div className={`flex items-center justify-between rounded-lg px-3 py-2 border ${blueWon ? 'bg-blue-500/15 border-blue-500/30' : 'bg-white/5 border-white/10'}`}>
            <span className="text-xs font-semibold text-blue-300 truncate">{bracket.blue_athlete_name || '—'}</span>
            <div className="flex items-center gap-2 shrink-0">
              {bracket.blue_score !== null && <span className={`text-sm font-black ${blueWon ? 'text-blue-300' : 'text-white/50'}`}>{bracket.blue_score}</span>}
              {blueWon && <Crown size={12} className="text-yellow-400" />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
