'use client';
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';

export const dynamic = 'force-dynamic';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import {
  Trophy, Search, Calendar, MapPin, Users, Clock, CheckCircle2, AlertCircle,
  Swords, Star, Layers, ChevronDown, X, ArrowRight, Filter, Globe,
  Video, Radio, ExternalLink, Tv2, PlayCircle, LayoutGrid, ChevronUp
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { createClient } from '@/lib/supabase/client';

// ─── Inline YouTube icon (lucide-react does not export Youtube) ───────────────
function YoutubeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
    </svg>
  );
}


// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';
type RegStatus = 'ouvertes' | 'fermées' | 'bientôt';
type StreamPlatform = 'youtube' | 'facebook' | 'custom';

interface LiveStream {
  id: string;
  label: string;
  platform: StreamPlatform;
  /** YouTube video ID, Facebook video URL, or full iframe src */
  streamId: string;
  competitionName: string;
  isLive: boolean;
}

interface Competition {
  id: string;
  name: string;
  type: CompType;
  status: CompStatus;
  regStatus: RegStatus;
  dateDisplay: string;
  dateStart: string;
  city: string;
  venue: string;
  level: string;
  organizer: string;
  participants: number;
  capacity: number;
  categories: string[];
  registrationDeadline: string;
  description: string;
}

// ─── Live Streams Config ──────────────────────────────────────────────────────
// To add a real stream: set isLive: true and provide the correct streamId.
// YouTube: streamId = video ID (e.g. "dQw4w9WgXcQ")
// Facebook: streamId = full Facebook video URL
// Custom:  streamId = full iframe src URL

const liveStreams: LiveStream[] = [
  {
    id: 'ls1',
    label: 'Championnat National Kyorugi U18 — Tatami 1',
    platform: 'youtube',
    streamId: '', // Set a YouTube Live video ID here to activate
    competitionName: 'Championnat National Kyorugi U18',
    isLive: false,
  },
  {
    id: 'ls2',
    label: 'Interligues Poomsae 2026 — Direct',
    platform: 'facebook',
    streamId: '', // Set a Facebook Live video URL here to activate
    competitionName: 'Interligues Poomsae 2026',
    isLive: false,
  },
];

// ─── Config ───────────────────────────────────────────────────────────────────

const typeConfig: Record<CompType, { icon: React.ElementType; color: string; bg: string; border: string; accent: string; label: string }> = {
  Kyorugi: { icon: Swords,  color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-200', accent: 'bg-orange-500', label: 'Kyorugi' },
  Poomsae: { icon: Star,    color: 'text-purple-700', bg: 'bg-purple-50',  border: 'border-purple-200', accent: 'bg-purple-500', label: 'Poomsae' },
  Casse:   { icon: Layers,  color: 'text-green-700',  bg: 'bg-green-50',   border: 'border-green-200',  accent: 'bg-green-600',  label: 'Cassé' },
};

const statusConfig: Record<CompStatus, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  'à venir':  { icon: Clock,        color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200',   label: 'À venir' },
  'en cours': { icon: AlertCircle,  color: 'text-orange-700', bg: 'bg-orange-50 border border-orange-200', label: 'En cours' },
  'terminée': { icon: CheckCircle2, color: 'text-slate-600',  bg: 'bg-slate-100 border border-slate-200', label: 'Terminée' },
};

const regStatusConfig: Record<RegStatus, { color: string; bg: string; label: string }> = {
  ouvertes: { color: 'text-green-700',  bg: 'bg-green-100',  label: 'Inscriptions ouvertes' },
  bientôt:  { color: 'text-amber-700',  bg: 'bg-amber-100',  label: 'Inscriptions bientôt' },
  fermées:  { color: 'text-slate-600',  bg: 'bg-slate-100',  label: 'Inscriptions fermées' },
};

const ALL_CITIES_STATIC = ['Toutes les villes'];
const ALL_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const ALL_STATUSES: CompStatus[] = ['à venir', 'en cours', 'terminée'];
const ALL_REG_STATUSES: RegStatus[] = ['ouvertes', 'bientôt', 'fermées'];

// ─── Live Stream Helpers ──────────────────────────────────────────────────────

function getIframeSrc(stream: LiveStream): string {
  if (stream.platform === 'youtube' && stream.streamId) {
    return `https://www.youtube.com/embed/${stream.streamId}?autoplay=1&rel=0`;
  }
  if (stream.platform === 'facebook' && stream.streamId) {
    const encoded = encodeURIComponent(stream.streamId);
    return `https://www.facebook.com/plugins/video.php?href=${encoded}&show_text=false&autoplay=true`;
  }
  if (stream.platform === 'custom' && stream.streamId) {
    return stream.streamId;
  }
  return '';
}

function PlatformIcon({ platform }: { platform: StreamPlatform }) {
  if (platform === 'youtube') return <YoutubeIcon className="w-4 h-4 text-red-500" />;
  if (platform === 'facebook') return <Video className="w-4 h-4 text-blue-500" />;
  return <Tv2 className="w-4 h-4 text-slate-400" />;
}

// ─── Live Stream Section ──────────────────────────────────────────────────────

function LiveStreamSection() {
  const activeStreams = liveStreams.filter(s => s.isLive && s.streamId);
  const [selectedId, setSelectedId] = useState<string>(activeStreams[0]?.id ?? liveStreams[0]?.id ?? '');
  const [showScoreboard, setShowScoreboard] = useState(true);

  const currentStream = liveStreams.find(s => s.id === selectedId) ?? liveStreams[0];
  const iframeSrc = currentStream ? getIframeSrc(currentStream) : '';
  const hasLive = activeStreams.length > 0;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      {/* Section header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
        <div className="flex items-center gap-2.5">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-700 ${hasLive ? 'bg-red-100 text-red-600 border border-red-200' : 'bg-slate-100 text-slate-500 border border-slate-200'}`}>
            <span className={`w-2 h-2 rounded-full ${hasLive ? 'bg-red-500 animate-pulse' : 'bg-slate-400'}`} />
            {hasLive ? 'EN DIRECT' : 'HORS LIGNE'}
          </div>
          <h2 className="text-sm font-700 text-slate-800">Diffusion Vidéo en Direct</h2>
        </div>
        {hasLive && currentStream && (
          <a
            href={currentStream.platform === 'youtube' ? `https://www.youtube.com/watch?v=${currentStream.streamId}` : currentStream.streamId}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-xs font-600 text-slate-500 hover:text-orange-600 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Ouvrir dans un nouvel onglet
          </a>
        )}
      </div>

      {/* Stream selector (only if multiple streams) */}
      {liveStreams.length > 1 && (
        <div className="flex gap-2 px-5 py-3 border-b border-slate-100 overflow-x-auto">
          {liveStreams.map(stream => (
            <button
              key={stream.id}
              onClick={() => setSelectedId(stream.id)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-600 whitespace-nowrap border transition-all ${
                selectedId === stream.id
                  ? 'bg-orange-50 border-orange-300 text-orange-700' :'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              <PlatformIcon platform={stream.platform} />
              {stream.label}
              {stream.isLive && stream.streamId && (
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              )}
            </button>
          ))}
        </div>
      )}

      {/* Player area */}
      <div className="relative w-full bg-slate-900" style={{ paddingBottom: '56.25%' }}>
        {hasLive && iframeSrc ? (
          <iframe
            key={iframeSrc}
            src={iframeSrc}
            title={currentStream?.label ?? 'Live Stream'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="absolute inset-0 w-full h-full border-0"
          />
        ) : (
          /* No active stream placeholder */
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center px-6">
            <div className="w-16 h-16 rounded-2xl bg-slate-800 flex items-center justify-center">
              <PlayCircle className="w-8 h-8 text-slate-500" />
            </div>
            <div>
              <p className="text-white font-700 text-base">Aucune diffusion en cours</p>
              <p className="text-slate-400 text-sm mt-1 max-w-sm">
                La diffusion vidéo sera disponible lors des compétitions en direct. Revenez pendant les événements <span className="text-orange-400 font-600">en cours</span>.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 mt-1">
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 text-xs font-500">
                <YoutubeIcon className="w-3.5 h-3.5 text-red-500" /> YouTube Live
              </span>
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 text-xs font-500">
                <Video className="w-3.5 h-3.5 text-blue-500" /> Facebook Live
              </span>
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 text-xs font-500">
                <Tv2 className="w-3.5 h-3.5 text-slate-400" /> Autre plateforme
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Stream info footer */}
      {hasLive && currentStream && (
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <PlatformIcon platform={currentStream.platform} />
            <div className="min-w-0">
              <p className="text-sm font-600 text-slate-800 truncate">{currentStream.label}</p>
              <p className="text-xs text-slate-500 truncate">{currentStream.competitionName}</p>
            </div>
          </div>
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-100 border border-red-200 text-red-600 text-xs font-700 shrink-0">
            <Radio className="w-3 h-3" />
            LIVE
          </span>
        </div>
      )}

      {/* ── Live Scoreboard Panel ── */}
      <div className="border-t border-slate-100">
        {/* Scoreboard toggle header */}
        <button
          onClick={() => setShowScoreboard(v => !v)}
          className="w-full flex items-center justify-between px-5 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <LayoutGrid className="w-4 h-4 text-orange-500" />
            <span className="text-sm font-700 text-slate-800">Scores en Direct — Tatamis</span>
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 text-orange-600 text-xs font-700 border border-orange-200">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
              LIVE
            </span>
          </div>
          {showScoreboard
            ? <ChevronUp className="w-4 h-4 text-slate-400" />
            : <ChevronDown className="w-4 h-4 text-slate-400" />
          }
        </button>

        {/* Scoreboard content */}
        {showScoreboard && (
          <div className="bg-slate-950">
            <ScoreboardOverlay />
          </div>
        )}
      </div>
    </section>
  );
}

// ─── Scoreboard Types ─────────────────────────────────────────────────────────

interface TatamiSession {
  id: string;
  tatami_number: number;
  tatami_name: string;
  tatami_status: string;
  red_athlete: string;
  red_club: string;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete: string;
  blue_club: string;
  blue_score: number;
  blue_gam_jeom: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string;
  round_name: string;
  referee_name: string;
}

function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ─── Scoreboard Overlay Component ────────────────────────────────────────────

function ScoreboardOverlay() {
  const supabase = createClient();
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('tatami_sessions').select('*').order('tatami_number');
    if (data) {
      setSessions(data as TatamiSession[]);
      const timers: Record<string, number> = {};
      (data as TatamiSession[]).forEach(s => { timers[s.id] = s.time_remaining_secs; });
      setLocalTimers(timers);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Real-time subscription
  useEffect(() => {
    const ch = supabase.channel('public-scoreboard-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions' }, (payload) => {
        const updated = payload.new as TatamiSession;
        setSessions(prev => {
          const idx = prev.findIndex(s => s.id === updated.id);
          if (idx === -1) return [...prev, updated];
          const next = [...prev];
          next[idx] = updated;
          return next;
        });
        setLocalTimers(prev => ({ ...prev, [updated.id]: updated.time_remaining_secs }));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [supabase]);

  // Local countdown
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setLocalTimers(prev => {
        const next = { ...prev };
        sessions.forEach(s => {
          if (s.is_running && (next[s.id] ?? 0) > 0) {
            next[s.id] = (next[s.id] ?? 0) - 1;
          }
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sessions]);

  const activeSessions = sessions.filter(s => s.is_running || s.tatami_status === 'active');

  if (loading) {
    return (
      <div className="flex items-center justify-center py-6 gap-2 text-slate-400 text-sm">
        <div className="w-4 h-4 border-2 border-slate-300 border-t-orange-500 rounded-full animate-spin" />
        Chargement des scores en direct…
      </div>
    );
  }

  if (activeSessions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 gap-2 text-center">
        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
          <LayoutGrid className="w-4 h-4 text-slate-400" />
        </div>
        <p className="text-slate-500 text-sm font-500">Aucun combat en cours sur les tatamis</p>
        <p className="text-slate-400 text-xs">Les scores apparaîtront ici en temps réel dès qu'un combat débutera.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
      {activeSessions.map(session => {
        const timeLeft = localTimers[session.id] ?? session.time_remaining_secs;
        const isLowTime = timeLeft <= 30;
        const redLeads = session.red_score > session.blue_score;
        const blueLeads = session.blue_score > session.red_score;

        return (
          <div key={session.id} className="bg-slate-900 rounded-xl border border-white/10 overflow-hidden">
            {/* Tatami header */}
            <div className="flex items-center justify-between px-3 py-2 bg-slate-800 border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-white font-700 text-xs truncate">
                  {session.tatami_name || `Tatami ${session.tatami_number}`}
                </span>
                {session.category_name && (
                  <span className="text-slate-400 text-xs truncate hidden sm:block">· {session.category_name}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {session.is_running && (
                  <>
                    <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                    <span className="text-green-400 text-xs font-700">LIVE</span>
                  </>
                )}
              </div>
            </div>

            {/* Score row */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-0">
              {/* Red */}
              <div className={`px-3 py-3 text-center ${redLeads ? 'bg-red-950/60' : 'bg-red-950/20'}`}>
                <div className="text-red-400 text-xs font-700 uppercase tracking-wider mb-1">🔴 Rouge</div>
                <div className="text-white text-xs font-600 truncate mb-1">{session.red_athlete || '—'}</div>
                <div className={`text-4xl font-900 font-mono leading-none ${redLeads ? 'text-red-300' : 'text-white'}`}>
                  {session.red_score}
                </div>
                {session.red_gam_jeom > 0 && (
                  <div className="mt-1 text-red-400 text-xs font-600">GJ: {session.red_gam_jeom}</div>
                )}
              </div>

              {/* Timer */}
              <div className="flex flex-col items-center justify-center px-3 py-3 bg-black/30 min-w-[64px]">
                <div className={`text-xl font-900 font-mono leading-none ${isLowTime ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                  {formatTime(timeLeft)}
                </div>
                {session.round_name && (
                  <div className="text-slate-500 text-xs mt-1 text-center leading-tight">{session.round_name}</div>
                )}
              </div>

              {/* Blue */}
              <div className={`px-3 py-3 text-center ${blueLeads ? 'bg-blue-950/60' : 'bg-blue-950/20'}`}>
                <div className="text-blue-400 text-xs font-700 uppercase tracking-wider mb-1">🔵 Bleu</div>
                <div className="text-white text-xs font-600 truncate mb-1">{session.blue_athlete || '—'}</div>
                <div className={`text-4xl font-900 font-mono leading-none ${blueLeads ? 'text-blue-300' : 'text-white'}`}>
                  {session.blue_score}
                </div>
                {session.blue_gam_jeom > 0 && (
                  <div className="mt-1 text-blue-400 text-xs font-600">GJ: {session.blue_gam_jeom}</div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CompetitionsPubliquesPage() {
  const supabase = createClient();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [dbLoading, setDbLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<CompType[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<CompStatus[]>([]);
  const [selectedRegStatuses, setSelectedRegStatuses] = useState<RegStatus[]>([]);
  const [selectedCity, setSelectedCity] = useState('Toutes les villes');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Fetch competitions from Supabase
  useEffect(() => {
    const fetchComps = async () => {
      setDbLoading(true);
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, comp_type, status, date_start, date_end, date_display, city, venue, capacity, participants, organizer, level, categories, registration_deadline, published')
        .eq('published', true)
        .order('date_start', { ascending: true });

      if (!error && data && data.length > 0) {
        // Map DB fields to Competition interface
        const mapped: Competition[] = data.map((row: Record<string, unknown>) => {
          const status = (row.status as string) || 'à venir';
          const regDeadline = (row.registration_deadline as string) || '';
          const today = new Date().toISOString().split('T')[0];
          let regStatus: RegStatus = 'fermées';
          if (status === 'à venir' || status === 'en cours') {
            if (regDeadline && regDeadline >= today) {
              const daysUntil = Math.ceil((new Date(regDeadline).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
              regStatus = daysUntil <= 7 ? 'bientôt' : 'ouvertes';
            } else {
              regStatus = 'fermées';
            }
          }
          const compType = (row.comp_type as string) || 'Kyorugi';
          const validType: CompType = (['Kyorugi', 'Poomsae', 'Casse'] as const).includes(compType as CompType) ? (compType as CompType) : 'Kyorugi';
          return {
            id: row.id as string,
            name: row.name as string,
            type: validType,
            status: status as CompStatus,
            regStatus,
            dateDisplay: (row.date_display as string) || (row.date_start as string) || '',
            dateStart: (row.date_start as string) || '',
            city: (row.city as string) || '',
            venue: (row.venue as string) || '',
            level: (row.level as string) || 'Régional',
            organizer: (row.organizer as string) || 'Fédération',
            participants: (row.participants as number) || 0,
            capacity: (row.capacity as number) || 0,
            categories: (row.categories as string[]) || [],
            registrationDeadline: regDeadline,
            description: '',
          };
        });
        setCompetitions(mapped);
      } else {
        // Fallback: fetch all competitions (not just published)
        const { data: fallback } = await supabase
          .from('competitions')
          .select('id, name, comp_type, status, date_start, date_end, date_display, city, venue, capacity, participants, organizer, level, categories, registration_deadline')
          .order('date_start', { ascending: true })
          .limit(50);
        if (fallback && fallback.length > 0) {
          const mapped: Competition[] = fallback.map((row: Record<string, unknown>) => {
            const status = (row.status as string) || 'à venir';
            const regDeadline = (row.registration_deadline as string) || '';
            const today = new Date().toISOString().split('T')[0];
            let regStatus: RegStatus = 'fermées';
            if (status === 'à venir' || status === 'en cours') {
              if (regDeadline && regDeadline >= today) {
                const daysUntil = Math.ceil((new Date(regDeadline).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
                regStatus = daysUntil <= 7 ? 'bientôt' : 'ouvertes';
              }
            }
            const compType = (row.comp_type as string) || 'Kyorugi';
            const validType: CompType = (['Kyorugi', 'Poomsae', 'Casse'] as const).includes(compType as CompType) ? (compType as CompType) : 'Kyorugi';
            return {
              id: row.id as string,
              name: row.name as string,
              type: validType,
              status: status as CompStatus,
              regStatus,
              dateDisplay: (row.date_display as string) || (row.date_start as string) || '',
              dateStart: (row.date_start as string) || '',
              city: (row.city as string) || '',
              venue: (row.venue as string) || '',
              level: (row.level as string) || 'Régional',
              organizer: (row.organizer as string) || 'Fédération',
              participants: (row.participants as number) || 0,
              capacity: (row.capacity as number) || 0,
              categories: (row.categories as string[]) || [],
              registrationDeadline: regDeadline,
              description: '',
            };
          });
          setCompetitions(mapped);
        }
      }
      setDbLoading(false);
    };
    fetchComps();
  }, []);

  const ALL_CITIES = useMemo(() => ['Toutes les villes', ...Array.from(new Set(competitions.map(c => c.city).filter(Boolean))).sort()], [competitions]);

  const toggleType = (t: CompType) =>
    setSelectedTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  const toggleStatus = (s: CompStatus) =>
    setSelectedStatuses(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);
  const toggleRegStatus = (r: RegStatus) =>
    setSelectedRegStatuses(prev => prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r]);

  const clearFilters = () => {
    setSearch(''); setSelectedTypes([]); setSelectedStatuses([]);
    setSelectedRegStatuses([]); setSelectedCity('Toutes les villes');
    setDateFrom(''); setDateTo('');
  };

  const activeFilterCount = selectedTypes.length + selectedStatuses.length + selectedRegStatuses.length
    + (selectedCity !== 'Toutes les villes' ? 1 : 0) + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0);

  const filtered = useMemo(() => {
    return competitions.filter(c => {
      if (search && !c.name.toLowerCase().includes(search.toLowerCase()) &&
          !c.city.toLowerCase().includes(search.toLowerCase()) &&
          !c.organizer.toLowerCase().includes(search.toLowerCase())) return false;
      if (selectedTypes.length && !selectedTypes.includes(c.type)) return false;
      if (selectedStatuses.length && !selectedStatuses.includes(c.status)) return false;
      if (selectedRegStatuses.length && !selectedRegStatuses.includes(c.regStatus)) return false;
      if (selectedCity !== 'Toutes les villes' && c.city !== selectedCity) return false;
      if (dateFrom && c.dateStart < dateFrom) return false;
      if (dateTo && c.dateStart > dateTo) return false;
      return true;
    });
  }, [search, selectedTypes, selectedStatuses, selectedRegStatuses, selectedCity, dateFrom, dateTo]);

  const upcoming = filtered.filter(c => c.status === 'à venir' || c.status === 'en cours');
  const past = filtered.filter(c => c.status === 'terminée');

  if (dbLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64 gap-2 text-slate-400">
          <div className="w-6 h-6 border-2 border-slate-200 border-t-orange-500 rounded-full animate-spin" />
          Chargement du calendrier…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-orange-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/3 w-80 h-80 bg-purple-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Globe className="w-4 h-4 text-orange-300" />
                <span className="text-orange-300 text-xs font-600 uppercase tracking-wider">Accès public</span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-800 text-white leading-tight">
                Calendrier des Compétitions
                <span className="block text-gradient-orange">Taekwondo 2026</span>
              </h1>
              <p className="mt-2 text-slate-400 text-sm lg:text-base max-w-xl">
                Découvrez toutes les compétitions Kyorugi, Poomsae et Cassé — inscrivez-vous et suivez les résultats en direct.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-white/10 border border-white/20">
                <div className="text-center">
                  <div className="text-xl font-800 text-white">{competitions.filter(c => c.status !== 'terminée').length}</div>
                  <div className="text-xs text-slate-400">À venir</div>
                </div>
                <div className="w-px h-8 bg-white/20" />
                <div className="text-center">
                  <div className="text-xl font-800 text-orange-400">{competitions.filter(c => c.regStatus === 'ouvertes').length}</div>
                  <div className="text-xs text-slate-400">Inscriptions ouvertes</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* ── Live Stream Section ── */}
        <LiveStreamSection />

        {/* Search + Filter Toggle */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher par nom, ville, organisateur…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-400/40 focus:border-orange-400 transition-all"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={() => setShowFilters(v => !v)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all ${showFilters ? 'bg-orange-500 border-orange-500 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-orange-400'}`}
          >
            <Filter className="w-4 h-4" />
            Filtres
            {activeFilterCount > 0 && (
              <span className={`px-1.5 py-0.5 rounded-full text-xs font-700 ${showFilters ? 'bg-white text-orange-600' : 'bg-orange-500 text-white'}`}>
                {activeFilterCount}
              </span>
            )}
          </button>
          {activeFilterCount > 0 && (
            <button onClick={clearFilters} className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-500 hover:text-red-600 hover:border-red-200 transition-all">
              <X className="w-3.5 h-3.5" />
              Effacer
            </button>
          )}
        </div>

        {/* Filter Panel */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {/* Discipline */}
              <div>
                <p className="text-xs font-700 text-slate-500 uppercase tracking-wider mb-2">Discipline</p>
                <div className="flex flex-col gap-1.5">
                  {ALL_TYPES.map(t => {
                    const cfg = typeConfig[t];
                    const Icon = cfg.icon;
                    const active = selectedTypes.includes(t);
                    return (
                      <button
                        key={t}
                        onClick={() => toggleType(t)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-500 border transition-all ${active ? `${cfg.bg} ${cfg.border} ${cfg.color}` : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {cfg.label}
                        {active && <CheckCircle2 className="w-3.5 h-3.5 ml-auto" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Statut compétition */}
              <div>
                <p className="text-xs font-700 text-slate-500 uppercase tracking-wider mb-2">Statut</p>
                <div className="flex flex-col gap-1.5">
                  {ALL_STATUSES.map(s => {
                    const cfg = statusConfig[s];
                    const Icon = cfg.icon;
                    const active = selectedStatuses.includes(s);
                    return (
                      <button
                        key={s}
                        onClick={() => toggleStatus(s)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-500 border transition-all ${active ? `${cfg.bg} ${cfg.color}` : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {cfg.label}
                        {active && <CheckCircle2 className="w-3.5 h-3.5 ml-auto" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Inscriptions */}
              <div>
                <p className="text-xs font-700 text-slate-500 uppercase tracking-wider mb-2">Inscriptions</p>
                <div className="flex flex-col gap-1.5">
                  {ALL_REG_STATUSES.map(r => {
                    const cfg = regStatusConfig[r];
                    const active = selectedRegStatuses.includes(r);
                    return (
                      <button
                        key={r}
                        onClick={() => toggleRegStatus(r)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-500 border transition-all ${active ? `${cfg.bg} border-current ${cfg.color}` : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${r === 'ouvertes' ? 'bg-green-500' : r === 'bientôt' ? 'bg-amber-500' : 'bg-slate-400'}`} />
                        {cfg.label}
                        {active && <CheckCircle2 className="w-3.5 h-3.5 ml-auto" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ville + Dates */}
              <div className="flex flex-col gap-3">
                <div>
                  <p className="text-xs font-700 text-slate-500 uppercase tracking-wider mb-2">Ville</p>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <select
                      value={selectedCity}
                      onChange={e => setSelectedCity(e.target.value)}
                      className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-400/40 focus:border-orange-400 appearance-none"
                    >
                      {ALL_CITIES.map(city => <option key={city}>{city}</option>)}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <p className="text-xs font-700 text-slate-500 uppercase tracking-wider mb-2">Période</p>
                  <div className="flex flex-col gap-1.5">
                    <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-400/40 focus:border-orange-400" />
                    <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-400/40 focus:border-orange-400" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Results summary */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">
            <span className="font-700 text-slate-800">{filtered.length}</span> compétition{filtered.length !== 1 ? 's' : ''} trouvée{filtered.length !== 1 ? 's' : ''}
          </p>
          {filtered.length !== competitions.length && (
            <span className="text-xs text-orange-600 font-600 bg-orange-50 px-2.5 py-1 rounded-full border border-orange-200">
              Filtres actifs
            </span>
          )}
        </div>

        {/* Upcoming & Ongoing */}
        {upcoming.length > 0 && (
          <section>
            <h2 className="text-base font-700 text-slate-800 mb-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
              Compétitions à venir & en cours
              <span className="ml-1 text-xs font-600 text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{upcoming.length}</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {upcoming.map(c => <CompCard key={c.id} comp={c} expanded={expandedId === c.id} onToggle={() => setExpandedId(expandedId === c.id ? null : c.id)} />)}
            </div>
          </section>
        )}

        {/* Past */}
        {past.length > 0 && (
          <section>
            <h2 className="text-base font-700 text-slate-800 mb-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-slate-400" />
              Compétitions terminées
              <span className="ml-1 text-xs font-600 text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{past.length}</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {past.map(c => <CompCard key={c.id} comp={c} expanded={expandedId === c.id} onToggle={() => setExpandedId(expandedId === c.id ? null : c.id)} />)}
            </div>
          </section>
        )}

        {/* Empty state */}
        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Trophy className="w-12 h-12 text-slate-300 mb-4" />
            <p className="text-slate-600 font-600 text-base">Aucune compétition trouvée</p>
            <p className="text-slate-400 text-sm mt-1">Essayez de modifier vos filtres ou votre recherche.</p>
            <button onClick={clearFilters} className="mt-4 px-4 py-2 rounded-lg bg-orange-500 text-white text-sm font-600 hover:bg-orange-600 transition-colors">
              Réinitialiser les filtres
            </button>
          </div>
        )}

        {/* CTA */}
        <div className="gradient-navy rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <p className="text-white font-700 text-base">Vous êtes athlète ou club ?</p>
            <p className="text-slate-400 text-sm mt-0.5">Créez votre compte pour vous inscrire aux compétitions et suivre vos résultats.</p>
          </div>
          <Link href="/sign-up-login-screen" className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all whitespace-nowrap">
            Accéder à mon espace
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

// ─── Card Component ───────────────────────────────────────────────────────────

function CompCard({ comp, expanded, onToggle }: { comp: Competition; expanded: boolean; onToggle: () => void }) {
  const typeCfg = typeConfig[comp.type];
  const statusCfg = statusConfig[comp.status];
  const regCfg = regStatusConfig[comp.regStatus];
  const TypeIcon = typeCfg.icon;
  const StatusIcon = statusCfg.icon;
  const fillPct = Math.round((comp.participants / comp.capacity) * 100);

  return (
    <div className={`bg-white rounded-2xl border transition-all duration-200 overflow-hidden ${expanded ? 'border-orange-300 shadow-md' : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'}`}>
      {/* Top accent bar */}
      <div className={`h-1 w-full ${typeCfg.accent}`} />

      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 ${typeCfg.bg} ${typeCfg.border} border ${typeCfg.color}`}>
            <TypeIcon className="w-3.5 h-3.5" />
            {typeCfg.label}
          </div>
          <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${statusCfg.bg} ${statusCfg.color}`}>
            <StatusIcon className="w-3 h-3" />
            {statusCfg.label}
          </div>
        </div>

        {/* Name */}
        <h3 className="text-sm font-700 text-slate-800 leading-snug mb-3">{comp.name}</h3>

        {/* Meta */}
        <div className="space-y-1.5 mb-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{comp.dateDisplay}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{comp.city} — {comp.venue}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{comp.participants} / {comp.capacity} participants</span>
          </div>
        </div>

        {/* Fill bar */}
        <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-400">Remplissage</span>
            <span className="text-xs font-600 text-slate-600">{fillPct}%</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${fillPct >= 90 ? 'bg-red-500' : fillPct >= 70 ? 'bg-amber-500' : 'bg-green-500'}`}
              style={{ width: `${fillPct}%` }}
            />
          </div>
        </div>

        {/* Registration badge */}
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 ${regCfg.bg} ${regCfg.color} mb-3`}>
          <span className={`w-1.5 h-1.5 rounded-full ${comp.regStatus === 'ouvertes' ? 'bg-green-500' : comp.regStatus === 'bientôt' ? 'bg-amber-500' : 'bg-slate-400'}`} />
          {regCfg.label}
        </div>

        {/* Expand toggle */}
        <button
          onClick={onToggle}
          className="w-full flex items-center justify-between text-xs font-600 text-slate-500 hover:text-orange-600 transition-colors pt-2 border-t border-slate-100"
        >
          <span>{expanded ? 'Masquer les détails' : 'Voir les détails'}</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>

        {/* Expanded details */}
        {expanded && (
          <div className="mt-3 pt-3 border-t border-slate-100 space-y-3">
            <p className="text-xs text-slate-500 leading-relaxed">{comp.description}</p>
            <div>
              <p className="text-xs font-700 text-slate-600 mb-1.5">Catégories</p>
              <div className="flex flex-wrap gap-1">
                {comp.categories.map(cat => (
                  <span key={cat} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-xs font-500">{cat}</span>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Organisateur</span>
              <span className="font-600 text-slate-700">{comp.organizer}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Niveau</span>
              <span className="font-600 text-slate-700">{comp.level}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Clôture inscriptions</span>
              <span className="font-600 text-slate-700">{comp.registrationDeadline}</span>
            </div>
            {comp.regStatus === 'ouvertes' && (
              <Link
                href="/sign-up-login-screen"
                className="flex items-center justify-center gap-2 w-full py-2 rounded-xl gradient-orange text-white text-xs font-700 hover:opacity-90 transition-all mt-1"
              >
                S'inscrire à cette compétition
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
