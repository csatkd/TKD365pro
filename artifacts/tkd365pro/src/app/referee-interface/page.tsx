'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { Shield, Play, Pause, RotateCcw, Plus, Minus, AlertTriangle, Flag, X, RefreshCw, Wifi, WifiOff, CheckCircle2, Zap, Crown, Timer, Target, ArrowRight, Radio, Layers, Star } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'bye';
type Side = 'red' | 'blue';
type Winner = 'red' | 'blue' | 'draw' | null;

interface Competition { id: string; name: string; }

interface BracketMatch {
  id: string;
  competition_id: string;
  ring_number: number;
  match_order: number;
  category_name: string | null;
  round_name: string | null;
  red_athlete: string;
  red_club: string | null;
  blue_athlete: string;
  blue_club: string | null;
  match_status: MatchStatus;
  red_score: number;
  blue_score: number;
  red_warnings: number;
  blue_warnings: number;
  red_advantages: number;
  blue_advantages: number;
  winner: Winner;
  next_match_id: string | null;
  advanced_at: string | null;
}

interface RingSync {
  id: string;
  competition_id: string;
  ring_number: number;
  current_match_id: string | null;
  red_athlete: string | null;
  blue_athlete: string | null;
  red_score: number;
  blue_score: number;
  red_warnings: number;
  blue_warnings: number;
  red_advantages: number;
  blue_advantages: number;
  timer_secs: number;
  timer_running: boolean;
  match_status: string;
  synced_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const ROUND_COLORS: Record<string, string> = {
  'Finale': 'bg-amber-100 text-amber-800 border-amber-300',
  'Demi-finale': 'bg-purple-100 text-purple-800 border-purple-300',
  'Quart de finale': 'bg-blue-100 text-blue-800 border-blue-300',
  'default': 'bg-slate-100 text-slate-700 border-slate-200',
};

function RoundBadge({ round }: { round: string | null }) {
  const cls = round ? (ROUND_COLORS[round] ?? ROUND_COLORS.default) : ROUND_COLORS.default;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {round ?? 'Match'}
    </span>
  );
}

// ─── Score Button ─────────────────────────────────────────────────────────────
function ScoreBtn({ label, onClick, color, disabled = false, size = 'md' }: {
  label: React.ReactNode; onClick: () => void; color: string; disabled?: boolean; size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = { sm: 'h-10 w-10 text-sm', md: 'h-14 w-14 text-xl', lg: 'h-18 w-18 text-2xl' };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${sizes[size]} rounded-2xl font-black flex items-center justify-center transition-all active:scale-90 shadow-md disabled:opacity-40 disabled:cursor-not-allowed select-none touch-manipulation ${color}`}
    >
      {label}
    </button>
  );
}

// ─── Bracket Card ─────────────────────────────────────────────────────────────
function BracketCard({
  match, isActive, onSelect,
}: {
  match: BracketMatch; isActive: boolean; onSelect: () => void;
}) {
  const statusColors: Record<MatchStatus, string> = {
    pending: 'border-slate-200 bg-white',
    in_progress: 'border-[#1e3a5f] bg-blue-50 ring-2 ring-[#1e3a5f]/20',
    completed: 'border-green-200 bg-green-50',
    bye: 'border-slate-100 bg-slate-50 opacity-60',
  };

  return (
    <button
      onClick={onSelect}
      className={`w-full text-left rounded-2xl border-2 p-3 transition-all hover:shadow-md ${statusColors[match.match_status]} ${isActive ? 'ring-2 ring-[#1e3a5f]' : ''}`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <RoundBadge round={match.round_name} />
          {match.category_name && (
            <span className="text-xs text-slate-500 truncate max-w-[100px]">{match.category_name}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {match.match_status === 'in_progress' && (
            <span className="flex items-center gap-1 text-xs font-semibold text-[#1e3a5f]">
              <Radio size={10} className="animate-pulse" /> En cours
            </span>
          )}
          {match.match_status === 'completed' && match.winner && (
            <Crown size={13} className={match.winner === 'red' ? 'text-red-500' : 'text-blue-500'} />
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {/* Red athlete */}
        <div className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 ${match.winner === 'red' ? 'bg-red-100' : 'bg-red-50'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0" />
            <span className="text-xs font-semibold text-slate-800 truncate">{match.red_athlete || '—'}</span>
          </div>
          <span className="text-base font-black text-red-600 ml-2">{match.red_score}</span>
        </div>
        {/* Blue athlete */}
        <div className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 ${match.winner === 'blue' ? 'bg-blue-100' : 'bg-blue-50'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-2.5 h-2.5 rounded-full bg-blue-500 flex-shrink-0" />
            <span className="text-xs font-semibold text-slate-800 truncate">{match.blue_athlete || '—'}</span>
          </div>
          <span className="text-base font-black text-blue-600 ml-2">{match.blue_score}</span>
        </div>
      </div>

      {match.match_status === 'completed' && match.winner && (
        <div className="mt-2 flex items-center gap-1 text-xs text-green-700 font-semibold">
          <CheckCircle2 size={11} />
          Avancé au tour suivant
        </div>
      )}
    </button>
  );
}

// ─── Confirm Winner Modal ─────────────────────────────────────────────────────
function ConfirmWinnerModal({
  match, winner, onConfirm, onCancel, saving,
}: {
  match: BracketMatch; winner: Winner; onConfirm: () => void; onCancel: () => void; saving: boolean;
}) {
  const winnerName = winner === 'red' ? match.red_athlete : winner === 'blue' ? match.blue_athlete : 'Match nul';
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
              <Flag size={18} className="text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Confirmer le vainqueur</h3>
              <p className="text-xs text-slate-500">Cette action avancera le vainqueur au tour suivant</p>
            </div>
          </div>
          <button onClick={onCancel} className="p-2.5 rounded-xl hover:bg-slate-100 text-slate-400 min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl p-4">
            <div className="text-center">
              <div className="text-xs font-semibold text-red-600 mb-1">🔴 {match.red_athlete}</div>
              <div className="text-3xl font-black text-red-600">{match.red_score}</div>
              {match.red_warnings > 0 && <div className="text-xs text-amber-500 mt-0.5">⚠ {match.red_warnings}</div>}
            </div>
            <div className="flex items-center justify-center">
              <span className="text-2xl font-black text-slate-300">—</span>
            </div>
            <div className="text-center">
              <div className="text-xs font-semibold text-blue-600 mb-1">🔵 {match.blue_athlete}</div>
              <div className="text-3xl font-black text-blue-600">{match.blue_score}</div>
              {match.blue_warnings > 0 && <div className="text-xs text-amber-500 mt-0.5">⚠ {match.blue_warnings}</div>}
            </div>
          </div>
          <div className={`rounded-xl p-3 text-center border ${winner === 'red' ? 'bg-red-50 border-red-200' : winner === 'blue' ? 'bg-blue-50 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
            <div className="flex items-center justify-center gap-2">
              <Crown size={16} className={winner === 'red' ? 'text-red-500' : winner === 'blue' ? 'text-blue-500' : 'text-slate-400'} />
              <span className={`font-bold text-sm ${winner === 'red' ? 'text-red-700' : winner === 'blue' ? 'text-blue-700' : 'text-slate-600'}`}>
                Vainqueur : {winnerName}
              </span>
            </div>
          </div>
          {match.next_match_id && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-700">
              <ArrowRight size={15} />
              Le vainqueur sera automatiquement avancé au match suivant
            </div>
          )}
        </div>
        <div className="flex gap-3 p-5 pt-0">
          <button onClick={onCancel} className="flex-1 py-3.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 min-h-[52px]">
            Annuler
          </button>
          <button onClick={onConfirm} disabled={saving}
            className="flex-1 py-3.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold hover:bg-[#2d5a8e] disabled:opacity-50 flex items-center justify-center gap-2 min-h-[52px]">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            Confirmer & Avancer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function RefereeInterfacePage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard();
  const { toasts, addToast, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [rings, setRings] = useState<number[]>([]);
  const [selectedRing, setSelectedRing] = useState<number>(1);
  const [bracketQueue, setBracketQueue] = useState<BracketMatch[]>([]);
  const [activeMatch, setActiveMatch] = useState<BracketMatch | null>(null);
  const [ringSync, setRingSync] = useState<RingSync | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [pendingWinner, setPendingWinner] = useState<Winner>(null);
  const [mobileView, setMobileView] = useState<'bracket' | 'scoring'>('bracket');
  const [showBracketPanel, setShowBracketPanel] = useState(true);

  // Local score state
  const [localRed, setLocalRed] = useState(0);
  const [localBlue, setLocalBlue] = useState(0);
  const [localRedWarn, setLocalRedWarn] = useState(0);
  const [localBlueWarn, setLocalBlueWarn] = useState(0);
  const [localRedAdv, setLocalRedAdv] = useState(0);
  const [localBlueAdv, setLocalBlueAdv] = useState(0);
  const [timerSecs, setTimerSecs] = useState(120);
  const [timerRunning, setTimerRunning] = useState(false);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const realtimeRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const syncDebounceRef = useRef<NodeJS.Timeout | null>(null);

  const userName = profile?.fullName ?? user?.email ?? 'Arbitre';

  // ─── Online detection ──────────────────────────────────────────────────────
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      setIsOnline(navigator.onLine);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      }
    };
  }, []);

  // ─── Sync active competition ───────────────────────────────────────────────
  useEffect(() => {
    if (activeCompetition?.id && activeCompetition.id !== selectedComp) {
      setSelectedComp(activeCompetition.id);
    }
  }, [activeCompetition]);

  // ─── Fetch competitions ────────────────────────────────────────────────────
  useEffect(() => {
    supabase.from('competitions').select('id, name').order('date_start', { ascending: false })
      .then(({ data }) => { if (data) setCompetitions(data as Competition[]); });
  }, []);

  // ─── Fetch bracket queue ───────────────────────────────────────────────────
  const fetchQueue = useCallback(async () => {
    if (!selectedComp) { setBracketQueue([]); setRings([]); return; }
    setLoading(true);
    const { data, error } = await supabase
      .from('referee_bracket_queue')
      .select('*')
      .eq('competition_id', selectedComp)
      .order('ring_number')
      .order('match_order');
    if (error) addToast({ type: 'error', message: error.message });
    else {
      const matches = (data as BracketMatch[]) || [];
      setBracketQueue(matches);
      const uniqueRings = [...new Set(matches.map(m => m.ring_number))].sort((a, b) => a - b);
      if (uniqueRings.length > 0) {
        setRings(uniqueRings);
        if (!uniqueRings.includes(selectedRing)) setSelectedRing(uniqueRings[0]);
      }
    }
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchQueue(); }, [fetchQueue]);

  // ─── Fetch ring sync ───────────────────────────────────────────────────────
  const fetchRingSync = useCallback(async () => {
    if (!selectedComp) return;
    const { data } = await supabase
      .from('referee_ring_sync')
      .select('*')
      .eq('competition_id', selectedComp)
      .eq('ring_number', selectedRing)
      .maybeSingle();
    if (data) setRingSync(data as RingSync);
  }, [selectedComp, selectedRing]);

  useEffect(() => { fetchRingSync(); }, [fetchRingSync]);

  // ─── Realtime subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (realtimeRef.current) supabase.removeChannel(realtimeRef.current);
    if (!selectedComp) return;
    const ch = supabase.channel(`referee-interface-${selectedComp}-ring${selectedRing}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bracket_queue',
        filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchQueue();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_ring_sync',
        filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchRingSync();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();
    realtimeRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, selectedRing]);

  // ─── Timer ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (timerRunning) {
      timerRef.current = setInterval(() => {
        setTimerSecs(prev => {
          if (prev <= 0) { setTimerRunning(false); if (timerRef.current) clearInterval(timerRef.current); return 0; }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [timerRunning]);

  // ─── Load active match scores ──────────────────────────────────────────────
  useEffect(() => {
    if (activeMatch) {
      setLocalRed(activeMatch.red_score);
      setLocalBlue(activeMatch.blue_score);
      setLocalRedWarn(activeMatch.red_warnings);
      setLocalBlueWarn(activeMatch.blue_warnings);
      setLocalRedAdv(activeMatch.red_advantages);
      setLocalBlueAdv(activeMatch.blue_advantages);
      setTimerSecs(120);
      setTimerRunning(false);
    }
  }, [activeMatch?.id]);

  // ─── Debounced ring sync push ──────────────────────────────────────────────
  const pushRingSync = useCallback(async (
    red: number, blue: number, redW: number, blueW: number, redA: number, blueA: number,
    tSecs: number, tRunning: boolean, status: string
  ) => {
    if (!selectedComp || !activeMatch) return;
    await supabase.from('referee_ring_sync').upsert({
      competition_id: selectedComp,
      ring_number: selectedRing,
      current_match_id: activeMatch.id,
      red_athlete: activeMatch.red_athlete,
      blue_athlete: activeMatch.blue_athlete,
      red_score: red, blue_score: blue,
      red_warnings: redW, blue_warnings: blueW,
      red_advantages: redA, blue_advantages: blueA,
      timer_secs: tSecs, timer_running: tRunning,
      match_status: status,
      synced_at: new Date().toISOString(),
    }, { onConflict: 'competition_id,ring_number' });
  }, [selectedComp, selectedRing, activeMatch]);

  // ─── Score event logger ────────────────────────────────────────────────────
  const logScoreEvent = useCallback(async (
    eventType: string, side: Side | null, delta: number,
    red: number, blue: number, redW: number, blueW: number, redA: number, blueA: number
  ) => {
    if (!activeMatch || !selectedComp) return;
    await supabase.from('referee_score_events').insert({
      queue_match_id: activeMatch.id,
      competition_id: selectedComp,
      ring_number: selectedRing,
      event_type: eventType,
      athlete_side: side,
      delta,
      new_red_score: red, new_blue_score: blue,
      new_red_warnings: redW, new_blue_warnings: blueW,
      new_red_advantages: redA, new_blue_advantages: blueA,
      recorded_by: user?.id,
    });
  }, [activeMatch, selectedComp, selectedRing, user?.id]);

  // ─── Score actions ─────────────────────────────────────────────────────────
  const addPoint = useCallback(async (side: Side) => {
    if (!activeMatch || activeMatch.match_status === 'completed') return;
    const newRed = side === 'red' ? localRed + 1 : localRed;
    const newBlue = side === 'blue' ? localBlue + 1 : localBlue;
    setLocalRed(newRed);
    setLocalBlue(newBlue);
    await logScoreEvent('point', side, 1, newRed, newBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv);
    if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
    syncDebounceRef.current = setTimeout(() => pushRingSync(newRed, newBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, timerRunning, 'in_progress'), 300);
  }, [activeMatch, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, timerRunning, logScoreEvent, pushRingSync]);

  const removePoint = useCallback(async (side: Side) => {
    if (!activeMatch || activeMatch.match_status === 'completed') return;
    const newRed = side === 'red' ? Math.max(0, localRed - 1) : localRed;
    const newBlue = side === 'blue' ? Math.max(0, localBlue - 1) : localBlue;
    setLocalRed(newRed);
    setLocalBlue(newBlue);
    await logScoreEvent('deduction', side, -1, newRed, newBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv);
    if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
    syncDebounceRef.current = setTimeout(() => pushRingSync(newRed, newBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, timerRunning, 'in_progress'), 300);
  }, [activeMatch, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, timerRunning, logScoreEvent, pushRingSync]);

  const addWarning = useCallback(async (side: Side) => {
    if (!activeMatch || activeMatch.match_status === 'completed') return;
    const newRedW = side === 'red' ? localRedWarn + 1 : localRedWarn;
    const newBlueW = side === 'blue' ? localBlueWarn + 1 : localBlueWarn;
    setLocalRedWarn(newRedW);
    setLocalBlueWarn(newBlueW);
    await logScoreEvent('warning', side, 1, localRed, localBlue, newRedW, newBlueW, localRedAdv, localBlueAdv);
    if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
    syncDebounceRef.current = setTimeout(() => pushRingSync(localRed, localBlue, newRedW, newBlueW, localRedAdv, localBlueAdv, timerSecs, timerRunning, 'in_progress'), 300);
  }, [activeMatch, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, timerRunning, logScoreEvent, pushRingSync]);

  const addAdvantage = useCallback(async (side: Side) => {
    if (!activeMatch || activeMatch.match_status === 'completed') return;
    const newRedA = side === 'red' ? localRedAdv + 1 : localRedAdv;
    const newBlueA = side === 'blue' ? localBlueAdv + 1 : localBlueAdv;
    setLocalRedAdv(newRedA);
    setLocalBlueAdv(newBlueA);
    await logScoreEvent('advantage', side, 1, localRed, localBlue, localRedWarn, localBlueWarn, newRedA, newBlueA);
    if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
    syncDebounceRef.current = setTimeout(() => pushRingSync(localRed, localBlue, localRedWarn, localBlueWarn, newRedA, newBlueA, timerSecs, timerRunning, 'in_progress'), 300);
  }, [activeMatch, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, timerRunning, logScoreEvent, pushRingSync]);

  // ─── Start match ───────────────────────────────────────────────────────────
  const startMatch = useCallback(async (match: BracketMatch) => {
    if (!selectedComp) return;
    setSaving(true);
    const { error } = await supabase.from('referee_bracket_queue')
      .update({ match_status: 'in_progress', updated_at: new Date().toISOString() })
      .eq('id', match.id);
    if (error) { addToast({ type: 'error', message: error.message }); setSaving(false); return; }
    setActiveMatch({ ...match, match_status: 'in_progress' });
    setMobileView('scoring');
    await pushRingSync(match.red_score, match.blue_score, match.red_warnings, match.blue_warnings, match.red_advantages, match.blue_advantages, 120, false, 'in_progress');
    await logScoreEvent('timer_reset', null, 0, match.red_score, match.blue_score, match.red_warnings, match.blue_warnings, match.red_advantages, match.blue_advantages);
    addToast({ type: 'success', message: 'Match démarré' });
    setSaving(false);
    fetchQueue();
  }, [selectedComp, pushRingSync, logScoreEvent, fetchQueue]);

  // ─── Declare winner & auto-advance ────────────────────────────────────────
  const declareWinner = useCallback(async () => {
    if (!activeMatch || !pendingWinner || !selectedComp) return;
    setSaving(true);
    const { error } = await supabase.from('referee_bracket_queue')
      .update({
        match_status: 'completed',
        winner: pendingWinner,
        red_score: localRed, blue_score: localBlue,
        red_warnings: localRedWarn, blue_warnings: localBlueWarn,
        red_advantages: localRedAdv, blue_advantages: localBlueAdv,
        advanced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', activeMatch.id);
    if (error) { addToast({ type: 'error', message: error.message }); setSaving(false); return; }

    // Auto-advance winner to next match if exists
    if (activeMatch.next_match_id) {
      const winnerName = pendingWinner === 'red' ? activeMatch.red_athlete : activeMatch.blue_athlete;
      const winnerClub = pendingWinner === 'red' ? activeMatch.red_club : activeMatch.blue_club;
      // Determine if winner goes to red or blue slot in next match
      const { data: nextMatch } = await supabase
        .from('referee_bracket_queue').select('red_athlete').eq('id', activeMatch.next_match_id).maybeSingle();
      if (nextMatch) {
        const slot = nextMatch.red_athlete ? 'blue_athlete' : 'red_athlete';
        const clubSlot = slot === 'red_athlete' ? 'red_club' : 'blue_club';
        await supabase.from('referee_bracket_queue')
          .update({ [slot]: winnerName, [clubSlot]: winnerClub, updated_at: new Date().toISOString() })
          .eq('id', activeMatch.next_match_id);
      }
    }

    await logScoreEvent('match_complete', null, 0, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv);
    await pushRingSync(localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, false, 'completed');

    setTimerRunning(false);
    setShowConfirmModal(false);
    setPendingWinner(null);
    setActiveMatch(null);
    setMobileView('bracket');
    addToast({ type: 'success', message: `Vainqueur confirmé${activeMatch.next_match_id ? ' — avancé au tour suivant' : ''}` });
    setSaving(false);
    fetchQueue();
  }, [activeMatch, pendingWinner, selectedComp, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, logScoreEvent, pushRingSync, fetchQueue]);

  // ─── Timer controls ────────────────────────────────────────────────────────
  const toggleTimer = useCallback(async () => {
    const newRunning = !timerRunning;
    setTimerRunning(newRunning);
    await logScoreEvent(newRunning ? 'timer_start' : 'timer_stop', null, 0, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv);
    await pushRingSync(localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, newRunning, 'in_progress');
  }, [timerRunning, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, timerSecs, logScoreEvent, pushRingSync]);

  const resetTimer = useCallback(async () => {
    setTimerRunning(false);
    setTimerSecs(120);
    await logScoreEvent('timer_reset', null, 0, localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv);
    await pushRingSync(localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, 120, false, 'in_progress');
  }, [localRed, localBlue, localRedWarn, localBlueWarn, localRedAdv, localBlueAdv, logScoreEvent, pushRingSync]);

  // ─── Derived ───────────────────────────────────────────────────────────────
  const ringMatches = bracketQueue.filter(m => m.ring_number === selectedRing);
  const pendingMatches = ringMatches.filter(m => m.match_status === 'pending');
  const completedMatches = ringMatches.filter(m => m.match_status === 'completed');
  const isMatchActive = activeMatch !== null && activeMatch.match_status === 'in_progress';

  const timerPct = Math.max(0, (timerSecs / 120) * 100);
  const timerColor = timerSecs > 60 ? '#22c55e' : timerSecs > 30 ? '#f59e0b' : '#ef4444';

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <RefreshCw size={28} className="animate-spin text-[#1e3a5f]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ─── Header ─────────────────────────────────────────────────────────── */}
      <div className="bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white px-4 py-4 shadow-lg">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                <Shield size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold leading-tight">Interface Arbitre</h1>
                <p className="text-xs text-blue-200">Temps réel · Saisie scores · Avancement bracket</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {/* Online indicator */}
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${isOnline ? 'bg-green-500/20 text-green-200' : 'bg-red-500/20 text-red-200'}`}>
                {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
                {isOnline ? 'En ligne' : 'Hors ligne'}
              </div>
              {/* Realtime pulse */}
              {realtimePulse && (
                <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-400/20 text-amber-200 text-xs font-semibold">
                  <Zap size={10} className="animate-pulse" /> Sync
                </div>
              )}
            </div>
          </div>

          {/* Competition selector */}
          <div className="flex gap-2 flex-wrap">
            <select
              value={selectedComp}
              onChange={e => { setSelectedComp(e.target.value); setActiveMatch(null); }}
              className="flex-1 min-w-0 bg-white/10 border border-white/20 text-white text-sm rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-white/30 placeholder-blue-200"
            >
              <option value="" className="text-slate-800">— Sélectionner une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id} className="text-slate-800">{c.name}</option>
              ))}
            </select>

            {/* Ring selector */}
            {rings.length > 0 && (
              <div className="flex gap-1">
                {rings.map(r => (
                  <button
                    key={r}
                    onClick={() => setSelectedRing(r)}
                    className={`px-3 py-2 rounded-xl text-sm font-bold transition-all ${selectedRing === r ? 'bg-white text-[#1e3a5f]' : 'bg-white/10 text-white hover:bg-white/20'}`}
                  >
                    Ring {r}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── Mobile tab switcher ─────────────────────────────────────────────── */}
      <div className="lg:hidden flex border-b border-slate-200 bg-white sticky top-0 z-10">
        <button
          onClick={() => setMobileView('bracket')}
          className={`flex-1 py-3 text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${mobileView === 'bracket' ? 'text-[#1e3a5f] border-b-2 border-[#1e3a5f]' : 'text-slate-500'}`}
        >
          <Layers size={15} /> Bracket ({ringMatches.length})
        </button>
        <button
          onClick={() => setMobileView('scoring')}
          className={`flex-1 py-3 text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${mobileView === 'scoring' ? 'text-[#1e3a5f] border-b-2 border-[#1e3a5f]' : 'text-slate-500'}`}
        >
          <Target size={15} /> Saisie {isMatchActive && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />}
        </button>
      </div>

      <div className="flex-1 max-w-7xl mx-auto w-full px-4 py-4 lg:py-6">
        <div className="flex gap-5 h-full">

          {/* ─── LEFT: Bracket Panel ─────────────────────────────────────────── */}
          <div className={`${mobileView === 'bracket' ? 'flex' : 'hidden'} lg:flex flex-col w-full lg:w-80 xl:w-96 flex-shrink-0 gap-4`}>

            {/* Ring sync status */}
            {ringSync && (
              <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Radio size={13} className="text-[#1e3a5f] animate-pulse" />
                    <span className="text-xs font-bold text-slate-700">Sync Ring {selectedRing}</span>
                  </div>
                  <span className="text-xs text-slate-400">{new Date(ringSync.synced_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-red-50 rounded-xl p-2">
                    <div className="text-xs text-red-500 font-semibold truncate">{ringSync.red_athlete ?? '—'}</div>
                    <div className="text-xl font-black text-red-600">{ringSync.red_score}</div>
                  </div>
                  <div className="flex flex-col items-center justify-center">
                    <div className="text-xs text-slate-400 font-mono">{formatTime(ringSync.timer_secs)}</div>
                    <div className={`text-xs font-semibold mt-0.5 ${ringSync.timer_running ? 'text-green-600' : 'text-slate-400'}`}>
                      {ringSync.timer_running ? '▶ En cours' : '⏸ Arrêté'}
                    </div>
                  </div>
                  <div className="bg-blue-50 rounded-xl p-2">
                    <div className="text-xs text-blue-500 font-semibold truncate">{ringSync.blue_athlete ?? '—'}</div>
                    <div className="text-xl font-black text-blue-600">{ringSync.blue_score}</div>
                  </div>
                </div>
              </div>
            )}

            {/* Stats bar */}
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white rounded-xl border border-slate-200 p-2.5 text-center shadow-sm">
                <div className="text-lg font-black text-[#1e3a5f]">{ringMatches.length}</div>
                <div className="text-xs text-slate-500">Total</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-2.5 text-center shadow-sm">
                <div className="text-lg font-black text-amber-600">{pendingMatches.length}</div>
                <div className="text-xs text-slate-500">En attente</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-2.5 text-center shadow-sm">
                <div className="text-lg font-black text-green-600">{completedMatches.length}</div>
                <div className="text-xs text-slate-500">Terminés</div>
              </div>
            </div>

            {/* Match list */}
            <div className="flex-1 overflow-y-auto space-y-2.5 min-h-0 max-h-[calc(100vh-380px)] lg:max-h-none">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <RefreshCw size={22} className="animate-spin text-[#1e3a5f]" />
                </div>
              ) : ringMatches.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <Layers size={36} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-medium">Aucun match pour ce ring</p>
                  <p className="text-xs mt-1">Sélectionnez une compétition ou un autre ring</p>
                </div>
              ) : (
                ringMatches.map(match => (
                  <BracketCard
                    key={match.id}
                    match={match}
                    isActive={activeMatch?.id === match.id}
                    onSelect={() => {
                      if (match.match_status === 'pending') {
                        setActiveMatch(match);
                        setMobileView('scoring');
                      } else if (match.match_status === 'in_progress') {
                        setActiveMatch(match);
                        setMobileView('scoring');
                      }
                    }}
                  />
                ))
              )}
            </div>
          </div>

          {/* ─── RIGHT: Scoring Panel ────────────────────────────────────────── */}
          <div className={`${mobileView === 'scoring' ? 'flex' : 'hidden'} lg:flex flex-col flex-1 gap-4`}>

            {!activeMatch ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-16 bg-white rounded-2xl border border-slate-200 shadow-sm">
                <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
                  <Target size={28} className="text-slate-400" />
                </div>
                <h3 className="text-base font-bold text-slate-700 mb-1">Aucun match actif</h3>
                <p className="text-sm text-slate-400 max-w-xs">Sélectionnez un match dans le bracket pour commencer la saisie des scores</p>
                <button
                  onClick={() => setMobileView('bracket')}
                  className="mt-4 lg:hidden px-4 py-2.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-semibold"
                >
                  Voir le bracket
                </button>
              </div>
            ) : (
              <>
                {/* Match header */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <RoundBadge round={activeMatch.round_name} />
                      {activeMatch.category_name && (
                        <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{activeMatch.category_name}</span>
                      )}
                      <span className="text-xs text-slate-400">Ring {activeMatch.ring_number}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeMatch.match_status === 'in_progress' && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-green-600 bg-green-50 px-2 py-1 rounded-full border border-green-200">
                          <Radio size={10} className="animate-pulse" /> En cours
                        </span>
                      )}
                      {activeMatch.match_status === 'pending' && (
                        <button
                          onClick={() => startMatch(activeMatch)}
                          disabled={saving}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1e3a5f] text-white text-xs font-bold hover:bg-[#2d5a8e] disabled:opacity-50 min-h-[36px]"
                        >
                          {saving ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
                          Démarrer
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Athletes */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-red-50 rounded-xl p-3 border border-red-100">
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-3 h-3 rounded-full bg-red-500" />
                        <span className="text-xs font-bold text-red-700 uppercase tracking-wide">Rouge</span>
                      </div>
                      <div className="font-bold text-slate-800 text-sm leading-tight">{activeMatch.red_athlete}</div>
                      {activeMatch.red_club && <div className="text-xs text-slate-500 mt-0.5">{activeMatch.red_club}</div>}
                    </div>
                    <div className="bg-blue-50 rounded-xl p-3 border border-blue-100">
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-3 h-3 rounded-full bg-blue-500" />
                        <span className="text-xs font-bold text-blue-700 uppercase tracking-wide">Bleu</span>
                      </div>
                      <div className="font-bold text-slate-800 text-sm leading-tight">{activeMatch.blue_athlete}</div>
                      {activeMatch.blue_club && <div className="text-xs text-slate-500 mt-0.5">{activeMatch.blue_club}</div>}
                    </div>
                  </div>
                </div>

                {/* ─── Timer ──────────────────────────────────────────────────── */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Timer size={15} className="text-slate-500" />
                      <span className="text-sm font-bold text-slate-700">Chronomètre</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={toggleTimer}
                        disabled={activeMatch.match_status !== 'in_progress'}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold min-h-[36px] transition-all disabled:opacity-40 ${timerRunning ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-green-100 text-green-700 border border-green-200'}`}
                      >
                        {timerRunning ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Démarrer</>}
                      </button>
                      <button
                        onClick={resetTimer}
                        disabled={activeMatch.match_status !== 'in_progress'}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200 min-h-[36px] disabled:opacity-40"
                      >
                        <RotateCcw size={12} /> Reset
                      </button>
                    </div>
                  </div>
                  {/* Timer display */}
                  <div className="relative">
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
                      <div
                        className="h-full rounded-full transition-all duration-1000"
                        style={{ width: `${timerPct}%`, backgroundColor: timerColor }}
                      />
                    </div>
                    <div className="text-center">
                      <span className="text-4xl font-black font-mono" style={{ color: timerColor }}>
                        {formatTime(timerSecs)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* ─── Live Scoreboard ─────────────────────────────────────────── */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                  <div className="flex items-center gap-2 mb-4">
                    <Star size={15} className="text-slate-500" />
                    <span className="text-sm font-bold text-slate-700">Scores en direct</span>
                    {realtimePulse && <Zap size={12} className="text-amber-500 animate-pulse" />}
                  </div>

                  {/* Score display */}
                  <div className="grid grid-cols-3 gap-3 mb-4">
                    {/* Red score */}
                    <div className="bg-red-50 rounded-2xl p-3 border border-red-100 text-center">
                      <div className="text-xs font-bold text-red-600 mb-2 uppercase tracking-wide">Rouge</div>
                      <div className="text-5xl font-black text-red-600 leading-none mb-2">{localRed}</div>
                      <div className="flex justify-center gap-2">
                        <ScoreBtn label={<Plus size={14} />} onClick={() => addPoint('red')} color="bg-red-500 text-white hover:bg-red-600 active:bg-red-700" disabled={activeMatch.match_status !== 'in_progress'} size="sm" />
                        <ScoreBtn label={<Minus size={14} />} onClick={() => removePoint('red')} color="bg-red-100 text-red-600 hover:bg-red-200" disabled={activeMatch.match_status !== 'in_progress' || localRed === 0} size="sm" />
                      </div>
                    </div>

                    {/* VS */}
                    <div className="flex flex-col items-center justify-center">
                      <span className="text-2xl font-black text-slate-200">VS</span>
                      {localRed !== localBlue && (
                        <div className={`mt-1 text-xs font-bold ${localRed > localBlue ? 'text-red-500' : 'text-blue-500'}`}>
                          {localRed > localBlue ? '🔴 Mène' : '🔵 Mène'}
                        </div>
                      )}
                    </div>

                    {/* Blue score */}
                    <div className="bg-blue-50 rounded-2xl p-3 border border-blue-100 text-center">
                      <div className="text-xs font-bold text-blue-600 mb-2 uppercase tracking-wide">Bleu</div>
                      <div className="text-5xl font-black text-blue-600 leading-none mb-2">{localBlue}</div>
                      <div className="flex justify-center gap-2">
                        <ScoreBtn label={<Plus size={14} />} onClick={() => addPoint('blue')} color="bg-blue-500 text-white hover:bg-blue-600 active:bg-blue-700" disabled={activeMatch.match_status !== 'in_progress'} size="sm" />
                        <ScoreBtn label={<Minus size={14} />} onClick={() => removePoint('blue')} color="bg-blue-100 text-blue-600 hover:bg-blue-200" disabled={activeMatch.match_status !== 'in_progress' || localBlue === 0} size="sm" />
                      </div>
                    </div>
                  </div>

                  {/* Warnings & Advantages */}
                  <div className="grid grid-cols-2 gap-3">
                    {/* Warnings */}
                    <div className="bg-amber-50 rounded-xl p-3 border border-amber-100">
                      <div className="flex items-center gap-1.5 mb-2">
                        <AlertTriangle size={13} className="text-amber-600" />
                        <span className="text-xs font-bold text-amber-700">Avertissements</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="text-center">
                          <div className="text-xs text-red-500 font-semibold mb-1">Rouge</div>
                          <div className="text-xl font-black text-amber-700">{localRedWarn}</div>
                          <button
                            onClick={() => addWarning('red')}
                            disabled={activeMatch.match_status !== 'in_progress'}
                            className="mt-1 w-full py-1 rounded-lg bg-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-300 disabled:opacity-40 min-h-[28px]"
                          >+1</button>
                        </div>
                        <div className="text-center">
                          <div className="text-xs text-blue-500 font-semibold mb-1">Bleu</div>
                          <div className="text-xl font-black text-amber-700">{localBlueWarn}</div>
                          <button
                            onClick={() => addWarning('blue')}
                            disabled={activeMatch.match_status !== 'in_progress'}
                            className="mt-1 w-full py-1 rounded-lg bg-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-300 disabled:opacity-40 min-h-[28px]"
                          >+1</button>
                        </div>
                      </div>
                    </div>

                    {/* Advantages */}
                    <div className="bg-purple-50 rounded-xl p-3 border border-purple-100">
                      <div className="flex items-center gap-1.5 mb-2">
                        <Zap size={13} className="text-purple-600" />
                        <span className="text-xs font-bold text-purple-700">Avantages</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="text-center">
                          <div className="text-xs text-red-500 font-semibold mb-1">Rouge</div>
                          <div className="text-xl font-black text-purple-700">{localRedAdv}</div>
                          <button
                            onClick={() => addAdvantage('red')}
                            disabled={activeMatch.match_status !== 'in_progress'}
                            className="mt-1 w-full py-1 rounded-lg bg-purple-200 text-purple-800 text-xs font-bold hover:bg-purple-300 disabled:opacity-40 min-h-[28px]"
                          >+1</button>
                        </div>
                        <div className="text-center">
                          <div className="text-xs text-blue-500 font-semibold mb-1">Bleu</div>
                          <div className="text-xl font-black text-purple-700">{localBlueAdv}</div>
                          <button
                            onClick={() => addAdvantage('blue')}
                            disabled={activeMatch.match_status !== 'in_progress'}
                            className="mt-1 w-full py-1 rounded-lg bg-purple-200 text-purple-800 text-xs font-bold hover:bg-purple-300 disabled:opacity-40 min-h-[28px]"
                          >+1</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ─── Winner Declaration ──────────────────────────────────────── */}
                {activeMatch.match_status === 'in_progress' && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <Crown size={15} className="text-slate-500" />
                      <span className="text-sm font-bold text-slate-700">Déclarer le vainqueur</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        onClick={() => { setPendingWinner('red'); setShowConfirmModal(true); }}
                        className="py-3 rounded-xl bg-red-500 text-white text-sm font-bold hover:bg-red-600 active:scale-95 transition-all flex flex-col items-center gap-1 min-h-[60px]"
                      >
                        <Crown size={14} />
                        <span>🔴 Rouge</span>
                      </button>
                      <button
                        onClick={() => { setPendingWinner('draw'); setShowConfirmModal(true); }}
                        className="py-3 rounded-xl bg-slate-200 text-slate-700 text-sm font-bold hover:bg-slate-300 active:scale-95 transition-all flex flex-col items-center gap-1 min-h-[60px]"
                      >
                        <Flag size={14} />
                        <span>Nul</span>
                      </button>
                      <button
                        onClick={() => { setPendingWinner('blue'); setShowConfirmModal(true); }}
                        className="py-3 rounded-xl bg-blue-500 text-white text-sm font-bold hover:bg-blue-600 active:scale-95 transition-all flex flex-col items-center gap-1 min-h-[60px]"
                      >
                        <Crown size={14} />
                        <span>🔵 Bleu</span>
                      </button>
                    </div>
                    {activeMatch.next_match_id && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-green-700 bg-green-50 rounded-xl px-3 py-2 border border-green-200">
                        <ArrowRight size={12} />
                        Le vainqueur sera automatiquement avancé au tour suivant
                      </div>
                    )}
                  </div>
                )}

                {/* Completed state */}
                {activeMatch.match_status === 'completed' && (
                  <div className="bg-green-50 rounded-2xl border border-green-200 p-4 text-center">
                    <CheckCircle2 size={28} className="text-green-600 mx-auto mb-2" />
                    <div className="font-bold text-green-800 text-sm">Match terminé</div>
                    <div className="text-xs text-green-600 mt-1">
                      Vainqueur : {activeMatch.winner === 'red' ? `🔴 ${activeMatch.red_athlete}` : activeMatch.winner === 'blue' ? `🔵 ${activeMatch.blue_athlete}` : 'Match nul'}
                    </div>
                    {activeMatch.advanced_at && (
                      <div className="flex items-center justify-center gap-1 text-xs text-green-600 mt-1">
                        <ArrowRight size={11} /> Avancé au tour suivant
                      </div>
                    )}
                    <button
                      onClick={() => { setActiveMatch(null); setMobileView('bracket'); }}
                      className="mt-3 px-4 py-2 rounded-xl bg-green-600 text-white text-xs font-bold hover:bg-green-700"
                    >
                      Match suivant
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ─── Confirm Winner Modal ─────────────────────────────────────────────── */}
      {showConfirmModal && activeMatch && pendingWinner && (
        <ConfirmWinnerModal
          match={{ ...activeMatch, red_score: localRed, blue_score: localBlue, red_warnings: localRedWarn, blue_warnings: localBlueWarn }}
          winner={pendingWinner}
          onConfirm={declareWinner}
          onCancel={() => { setShowConfirmModal(false); setPendingWinner(null); }}
          saving={saving}
        />
      )}
    </div>
  );
}
