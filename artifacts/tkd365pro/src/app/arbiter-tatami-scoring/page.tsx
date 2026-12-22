'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { Shield, Play, Pause, RotateCcw, Plus, Minus, Trophy, AlertTriangle, Clock, Flag, X, Save, RefreshCw, Wifi, WifiOff, ChevronLeft, CheckCircle2, Monitor, Zap, Lock, Unlock, Crown, Timer, Target } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type MatchDecision = 'points' | 'gam_jeom' | 'withdrawal' | 'disqualification' | 'superiority' | 'knockout';
type BoutStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
type BoutWinner = 'red' | 'blue' | 'draw' | 'none';
type ArbiterRole = 'arbitre' | 'federation' | 'ligue' | 'super_admin';

interface Competition { id: string; name: string; }

interface TatamiSlot {
  id: string;
  competition_id: string;
  tatami_number: number;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  scheduled_time: string;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  called_at?: string | null;
}

interface RefereeBout {
  id: string;
  competition_id: string | null;
  bout_type: 'kyorugi' | 'poomsae';
  bout_status: BoutStatus;
  tatami_number: number;
  tatami_name: string | null;
  category_name: string | null;
  round_name: string | null;
  red_athlete_name: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete_name: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  winner: BoutWinner;
  duration_secs: number;
  time_remaining_secs: number;
  is_running: boolean;
  referee_name: string | null;
  notes: string | null;
}

interface ScoreSubmission {
  bout_id: string;
  submitted_by: string;
  submitted_by_role: string;
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  winner: BoutWinner;
  decision_type: MatchDecision;
  notes: string;
  validated: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const DECISION_LABELS: Record<MatchDecision, string> = {
  points: 'Points',
  gam_jeom: 'Gam-Jeom',
  withdrawal: 'Abandon',
  disqualification: 'Disqualif.',
  superiority: 'Supériorité',
  knockout: 'KO / Blessure',
};

const DECISION_COLORS: Record<MatchDecision, string> = {
  points: 'bg-blue-50 border-blue-200 text-blue-700',
  gam_jeom: 'bg-amber-50 border-amber-200 text-amber-700',
  withdrawal: 'bg-slate-50 border-slate-200 text-slate-600',
  disqualification: 'bg-red-50 border-red-200 text-red-700',
  superiority: 'bg-purple-50 border-purple-200 text-purple-700',
  knockout: 'bg-orange-50 border-orange-200 text-orange-700',
};

const ROLE_PERMISSIONS: Record<string, { canSubmit: boolean; canValidate: boolean; canOverride: boolean; label: string }> = {
  arbitre: { canSubmit: true, canValidate: false, canOverride: false, label: 'Arbitre' },
  federation: { canSubmit: true, canValidate: true, canOverride: true, label: 'Fédération' },
  ligue: { canSubmit: true, canValidate: true, canOverride: false, label: 'Ligue' },
  super_admin: { canSubmit: true, canValidate: true, canOverride: true, label: 'Super Admin' },
};

// ─── Score Button — touch-optimised ──────────────────────────────────────────
function ScoreBtn({ label, onClick, color, disabled = false, size = 'md' }: {
  label: React.ReactNode; onClick: () => void; color: string; disabled?: boolean; size?: 'sm' | 'md' | 'lg';
}) {
  // Larger tap targets for touch devices
  const sizes = {
    sm: 'h-11 w-11 text-sm min-h-[44px] min-w-[44px]',
    md: 'h-16 w-16 text-2xl min-h-[64px] min-w-[64px]',
    lg: 'h-20 w-20 text-3xl min-h-[80px] min-w-[80px] sm:h-24 sm:w-24',
  };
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

// ─── Role Badge ───────────────────────────────────────────────────────────────
function RoleBadge({ role }: { role: string }) {
  const cfg = ROLE_PERMISSIONS[role] ?? { label: role, canSubmit: false, canValidate: false, canOverride: false };
  const colors: Record<string, string> = {
    arbitre: 'bg-blue-50 text-blue-700 border-blue-200',
    federation: 'bg-purple-50 text-purple-700 border-purple-200',
    ligue: 'bg-teal-50 text-teal-700 border-teal-200',
    super_admin: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${colors[role] ?? 'bg-slate-50 text-slate-600 border-slate-200'}`}>
      <Shield size={11} />
      {cfg.label}
    </span>
  );
}

// ─── Confirmation Modal ───────────────────────────────────────────────────────
function ConfirmDecisionModal({
  bout, submission, onConfirm, onCancel, saving, userRole,
}: {
  bout: RefereeBout;
  submission: Partial<ScoreSubmission>;
  onConfirm: () => void;
  onCancel: () => void;
  saving: boolean;
  userRole: string;
}) {
  const perms = ROLE_PERMISSIONS[userRole] ?? ROLE_PERMISSIONS.arbitre;
  const winnerName = submission.winner === 'red' ? (bout.red_athlete_name || 'Rouge') :
    submission.winner === 'blue' ? (bout.blue_athlete_name || 'Bleu') : 'Match nul';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      {/* Bottom sheet on mobile, centered modal on tablet+ */}
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
              <Flag size={18} className="text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Confirmer la décision</h3>
              <p className="text-xs text-slate-500">Soumission finale du résultat</p>
            </div>
          </div>
          <button onClick={onCancel} className="p-2.5 rounded-xl hover:bg-slate-100 text-slate-400 min-h-[44px] min-w-[44px] flex items-center justify-center touch-manipulation"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4">
          {/* Score summary */}
          <div className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl p-4">
            <div className="text-center">
              <div className="text-xs font-semibold text-red-600 mb-1">🔴 {bout.red_athlete_name || 'Rouge'}</div>
              <div className="text-3xl font-black text-red-600">{submission.red_score ?? bout.red_score}</div>
              {(submission.red_gam_jeom ?? 0) > 0 && (
                <div className="text-xs text-red-400 mt-0.5">GJ: {submission.red_gam_jeom}</div>
              )}
            </div>
            <div className="flex items-center justify-center">
              <span className="text-2xl font-black text-slate-300">—</span>
            </div>
            <div className="text-center">
              <div className="text-xs font-semibold text-blue-600 mb-1">🔵 {bout.blue_athlete_name || 'Bleu'}</div>
              <div className="text-3xl font-black text-blue-600">{submission.blue_score ?? bout.blue_score}</div>
              {(submission.blue_gam_jeom ?? 0) > 0 && (
                <div className="text-xs text-blue-400 mt-0.5">GJ: {submission.blue_gam_jeom}</div>
              )}
            </div>
          </div>

          {/* Winner */}
          <div className={`rounded-xl p-3 text-center border ${submission.winner === 'red' ? 'bg-red-50 border-red-200' : submission.winner === 'blue' ? 'bg-blue-50 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
            <div className="flex items-center justify-center gap-2">
              <Crown size={16} className={submission.winner === 'red' ? 'text-red-500' : submission.winner === 'blue' ? 'text-blue-500' : 'text-slate-400'} />
              <span className={`font-bold text-sm ${submission.winner === 'red' ? 'text-red-700' : submission.winner === 'blue' ? 'text-blue-700' : 'text-slate-600'}`}>
                Vainqueur: {winnerName}
              </span>
            </div>
            {submission.decision_type && (
              <div className="text-xs text-slate-500 mt-1">Décision: {DECISION_LABELS[submission.decision_type]}</div>
            )}
          </div>

          {/* Validation status */}
          <div className={`flex items-center gap-2 p-3 rounded-xl border text-sm ${perms.canValidate ? 'bg-green-50 border-green-200 text-green-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
            {perms.canValidate ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            {perms.canValidate
              ? 'Votre rôle permet la validation directe de ce résultat.' :'Ce résultat sera soumis pour validation par un superviseur.'}
          </div>

          {submission.notes && (
            <div className="bg-slate-50 rounded-xl p-3 text-xs text-slate-600 border border-slate-200">
              <span className="font-semibold">Notes: </span>{submission.notes}
            </div>
          )}
        </div>

        <div className="flex gap-3 p-5 pt-0">
          <button onClick={onCancel} className="flex-1 py-3.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 min-h-[52px] touch-manipulation">
            Annuler
          </button>
          <button onClick={onConfirm} disabled={saving}
            className="flex-1 py-3.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold hover:bg-[#2d5a8e] disabled:opacity-50 flex items-center justify-center gap-2 min-h-[52px] touch-manipulation">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            Soumettre
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ArbiterTatamiScoringPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [tatamiSlots, setTatamiSlots] = useState<TatamiSlot[]>([]);
  const [activeBout, setActiveBout] = useState<RefereeBout | null>(null);
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmingSlotId, setConfirmingSlotId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [selectedTatami, setSelectedTatami] = useState<number | null>(null);
  const [filterTatami, setFilterTatami] = useState<number | 'all'>('all');
  const [queueAutomationError, setQueueAutomationError] = useState('');
  // Mobile: show slot list or scoring panel
  const [mobileView, setMobileView] = useState<'list' | 'scoring'>('list');

  // Score state (local, synced to DB)
  const [localRed, setLocalRed] = useState(0);
  const [localBlue, setLocalBlue] = useState(0);
  const [localRedGJ, setLocalRedGJ] = useState(0);
  const [localBlueGJ, setLocalBlueGJ] = useState(0);
  const [localTime, setLocalTime] = useState(120);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedWinner, setSelectedWinner] = useState<BoutWinner>('none');
  const [selectedDecision, setSelectedDecision] = useState<MatchDecision>('points');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [pendingSubmission, setPendingSubmission] = useState<Partial<ScoreSubmission> | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const syncRef = useRef<NodeJS.Timeout | null>(null);
  const realtimeRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const autoOpeningSlotRef = useRef<string | null>(null);

  const userRole = profile?.role ?? 'arbitre';
  const perms = ROLE_PERMISSIONS[userRole] ?? ROLE_PERMISSIONS.arbitre;
  const userName = profile?.fullName ?? user?.email ?? 'Arbitre';

  // ─── Online detection ────────────────────────────────────────────────────────
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    setIsOnline(navigator.onLine);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  // ─── Sync active competition ─────────────────────────────────────────────────
  useEffect(() => {
    if (activeCompetition?.id && activeCompetition.id !== selectedComp) {
      setSelectedComp(activeCompetition.id);
      setActiveBout(null);
      setActiveSlotId(null);
      autoOpeningSlotRef.current = null;
    }
  }, [activeCompetition]);

  // ─── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    supabase.from('competitions').select('id, name').order('date_start', { ascending: false })
      .then(({ data }) => { if (data) setCompetitions(data as Competition[]); });
  }, []);

  // ─── Fetch tatami slots ──────────────────────────────────────────────────────
  const fetchSlots = useCallback(async () => {
    if (!selectedComp) { setTatamiSlots([]); return; }
    setLoading(true);
    let q = supabase.from('tatami_match_slots').select('*')
      .eq('competition_id', selectedComp)
      .order('tatami_number').order('scheduled_time');
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setTatamiSlots((data as TatamiSlot[]) || []);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchSlots(); }, [fetchSlots]);

  // ─── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    if (realtimeRef.current) supabase.removeChannel(realtimeRef.current);
    if (!selectedComp) return;
    const ch = supabase.channel(`arbiter-tatami-rt-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_match_slots' }, () => {
        fetchSlots();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts' }, () => {
        if (activeBout) {
          supabase.from('referee_bouts').select('*').eq('id', activeBout.id).single()
            .then(({ data }) => {
              if (data) {
                const b = data as RefereeBout;
                if (!isRunning) {
                  setLocalRed(b.red_score);
                  setLocalBlue(b.blue_score);
                  setLocalRedGJ(b.red_gam_jeom);
                  setLocalBlueGJ(b.blue_gam_jeom);
                  setLocalTime(b.time_remaining_secs);
                }
                setActiveBout(b);
              }
            });
        }
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions',
        filter: `competition_id=eq.${selectedComp}` }, () => {
        // Tatami status changed (e.g. coordinator opened/closed a tatami) — refresh slots
        fetchSlots();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_score_summary',
        filter: `competition_id=eq.${selectedComp}` }, () => {
        // Score validated or status updated by supervisor — refresh slots and active bout
        fetchSlots();
        if (activeBout) {
          supabase.from('referee_bouts').select('*').eq('id', activeBout.id).single()
            .then(({ data }) => {
              if (data) setActiveBout(data as RefereeBout);
            });
        }
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_progressions',
        filter: `competition_id=eq.${selectedComp}` }, () => {
        // Bracket advanced to next round — refresh slots to show new matchups
        fetchSlots();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_final_results',
        filter: `competition_id=eq.${selectedComp}` }, () => {
        // Final results / medal assignments published — refresh slots
        fetchSlots();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();
    realtimeRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, activeBout?.id, isRunning]);

  // Keep the queue moving when a planned time arrives, even if no score was just submitted.
  const queueTatamiKey = [...new Set(tatamiSlots.map(slot => slot.tatami_number))]
    .sort((a, b) => a - b)
    .join(',');
  useEffect(() => {
    if (!selectedComp || !user?.id || !isOnline || !queueTatamiKey) return;
    let cancelled = false;
    let disabledAfterError = false;
    const tatamiNumbers = queueTatamiKey.split(',').map(Number).filter(Number.isFinite);
    const advanceDueQueues = async () => {
      if (cancelled || disabledAfterError) return;
      for (const tatamiNumber of tatamiNumbers) {
        const { error } = await supabase.rpc('call_next_tatami_match', {
          p_competition_id: selectedComp,
          p_tatami_number: tatamiNumber,
        });
        if (cancelled) return;
        if (error) {
          const isMissingMigration = error.code === '42883' || /call_next_tatami_match/i.test(error.message);
          disabledAfterError = isMissingMigration || error.code === '42501';
          setQueueAutomationError(isMissingMigration
            ? 'Les appels à confirmer attendent l’application du correctif Supabase.'
            : 'La file d’appels est indisponible pour ce compte ou cette compétition.');
          return;
        }
      }
      if (cancelled) return;
      setQueueAutomationError('');
      await fetchSlots();
    };

    void advanceDueQueues();
    const interval = window.setInterval(() => { void advanceDueQueues(); }, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [selectedComp, user?.id, isOnline, queueTatamiKey, fetchSlots]);

  // ─── Timer ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (isRunning) {
      timerRef.current = setInterval(() => {
        setLocalTime(prev => {
          if (prev <= 0) {
            setIsRunning(false);
            if (timerRef.current) clearInterval(timerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isRunning]);

  // ─── Periodic DB sync (every 5s when running) ────────────────────────────────
  useEffect(() => {
    if (!activeBout || !isRunning) return;
    syncRef.current = setInterval(async () => {
      await supabase.from('referee_bouts').update({
        red_score: localRed, blue_score: localBlue,
        red_gam_jeom: localRedGJ, blue_gam_jeom: localBlueGJ,
        time_remaining_secs: localTime, is_running: isRunning,
        bout_status: 'in_progress',
      }).eq('id', activeBout.id);
    }, 5000);
    return () => { if (syncRef.current) clearInterval(syncRef.current); };
  }, [activeBout?.id, isRunning, localRed, localBlue, localRedGJ, localBlueGJ, localTime]);

  // ─── Open bout from slot ─────────────────────────────────────────────────────
  const openSlotBout = async (slot: TatamiSlot): Promise<boolean> => {
    setSelectedTatami(slot.tatami_number);
    const boutClient = supabase.from('referee_bouts');
    const { data: stableBout, error: stableBoutError } = await boutClient
      .select('*')
      .eq('id', slot.id)
      .maybeSingle();
    if (stableBoutError) {
      addToast({ type: 'error', message: stableBoutError.message });
      return false;
    }

    let existing = stableBout;
    if (!existing) {
      const { data: legacyBout, error: legacyBoutError } = await supabase.from('referee_bouts')
        .select('*')
        .eq('competition_id', slot.competition_id)
        .eq('tatami_number', slot.tatami_number)
        .eq('category_name', slot.category_name)
        .eq('red_athlete_name', slot.red_athlete)
        .eq('blue_athlete_name', slot.blue_athlete)
        .in('bout_status', ['pending', 'in_progress', 'paused'])
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (legacyBoutError) {
        addToast({ type: 'error', message: legacyBoutError.message });
        return false;
      }
      existing = legacyBout;
    }

    if (existing) {
      const b = existing as RefereeBout;
      if (
        b.competition_id !== slot.competition_id ||
        b.tatami_number !== slot.tatami_number ||
        b.red_athlete_name !== slot.red_athlete ||
        b.blue_athlete_name !== slot.blue_athlete ||
        (slot.slot_status === 'in_progress' && b.bout_status === 'completed')
      ) {
        addToast({ type: 'error', message: 'Le créneau et le score enregistré ne correspondent pas. Vérifiez ce combat avant de poursuivre.' });
        return false;
      }
      setActiveBout(b);
      setActiveSlotId(slot.id);
      setLocalRed(b.red_score);
      setLocalBlue(b.blue_score);
      setLocalRedGJ(b.red_gam_jeom);
      setLocalBlueGJ(b.blue_gam_jeom);
      setLocalTime(b.time_remaining_secs);
      setIsRunning(b.is_running);
      setSelectedWinner(b.winner);
    } else {
      const payload = {
        id: slot.id,
        competition_id: slot.competition_id,
        bout_type: 'kyorugi' as const,
        bout_status: 'pending' as BoutStatus,
        tatami_number: slot.tatami_number,
        tatami_name: `Tatami ${slot.tatami_number}`,
        category_name: slot.category_name,
        round_name: slot.round_name,
        red_athlete_name: slot.red_athlete,
        red_club: null,
        red_score: 0, red_gam_jeom: 0,
        blue_athlete_name: slot.blue_athlete,
        blue_club: null,
        blue_score: 0, blue_gam_jeom: 0,
        winner: 'none' as BoutWinner,
        duration_secs: 120,
        time_remaining_secs: 120,
        is_running: false,
        referee_name: userName,
      };
      const { data: created, error } = await supabase.from('referee_bouts').insert(payload).select().single();
      if (error) {
        // Another referee screen may have opened the same stable slot at the same time.
        const { data: racedBout } = await supabase.from('referee_bouts').select('*').eq('id', slot.id).maybeSingle();
        if (!racedBout) {
          addToast({ type: 'error', message: error.message });
          return false;
        }
        const b = racedBout as RefereeBout;
        if (
          b.competition_id !== slot.competition_id ||
          b.tatami_number !== slot.tatami_number ||
          b.red_athlete_name !== slot.red_athlete ||
          b.blue_athlete_name !== slot.blue_athlete
        ) {
          addToast({ type: 'error', message: 'Un conflit empêche d’ouvrir ce combat. Le créneau n’a pas été remplacé.' });
          return false;
        }
        setActiveBout(b);
        setActiveSlotId(slot.id);
        setLocalRed(b.red_score); setLocalBlue(b.blue_score);
        setLocalRedGJ(b.red_gam_jeom); setLocalBlueGJ(b.blue_gam_jeom);
        setLocalTime(b.time_remaining_secs); setIsRunning(b.is_running);
        setSelectedWinner(b.winner);
        setDecisionNotes('');
        setSelectedDecision('points');
        setMobileView('scoring');
        return true;
      }
      const b = created as RefereeBout;
      setActiveBout(b);
      setActiveSlotId(slot.id);
      setLocalRed(0); setLocalBlue(0); setLocalRedGJ(0); setLocalBlueGJ(0);
      setLocalTime(120); setIsRunning(false); setSelectedWinner('none');
    }
    setDecisionNotes('');
    setSelectedDecision('points');
    // On mobile, switch to scoring view after selecting a bout
    setMobileView('scoring');
    return true;
  };

  const confirmTatamiCall = async (slot: TatamiSlot) => {
    if (userRole !== 'arbitre' && !profile?.isSuperAdmin) {
      addToast({ type: 'error', message: 'Seul l’arbitre autorisé peut confirmer le départ.' });
      return;
    }
    if (!slot.called_at || slot.slot_status !== 'scheduled') {
      addToast({ type: 'error', message: 'Cet appel n’est plus en attente de confirmation.' });
      await fetchSlots();
      return;
    }

    setConfirmingSlotId(slot.id);
    const { data, error } = await supabase.rpc('confirm_tatami_match_start', { p_slot_id: slot.id });
    if (error) {
      addToast({ type: 'error', message: error.message });
      setConfirmingSlotId(null);
      await fetchSlots();
      return;
    }
    if (data !== slot.id) {
      addToast({ type: 'error', message: 'Le créneau n’a pas été confirmé; vérifiez son état avant de poursuivre.' });
      setConfirmingSlotId(null);
      await fetchSlots();
      return;
    }

    autoOpeningSlotRef.current = slot.id;
    const opened = await openSlotBout({ ...slot, slot_status: 'in_progress' });
    if (!opened) autoOpeningSlotRef.current = null;
    setConfirmingSlotId(null);
    await fetchSlots();
  };

  // Confirmation changes the slot to in-progress; only then does the scoring panel open.
  useEffect(() => {
    const activeTatamiNumbers = [...new Set(
      tatamiSlots.filter(slot => slot.slot_status === 'in_progress').map(slot => slot.tatami_number),
    )];
    const tatamiToOpen = filterTatami !== 'all'
      ? filterTatami
      : selectedTatami ?? (activeTatamiNumbers.length === 1 ? activeTatamiNumbers[0] : null);
    if (!tatamiToOpen) return;
    const nextSlot = tatamiSlots.find(slot =>
      slot.tatami_number === tatamiToOpen && slot.slot_status === 'in_progress',
    );
    if (!nextSlot || activeSlotId === nextSlot.id) return;
    if (activeBout && activeBout.bout_status !== 'completed' && activeSlotId !== nextSlot.id) return;
    if (autoOpeningSlotRef.current === nextSlot.id) return;

    autoOpeningSlotRef.current = nextSlot.id;
    void openSlotBout(nextSlot).then(opened => {
      if (!opened) autoOpeningSlotRef.current = null;
    });
  }, [filterTatami, selectedTatami, tatamiSlots, activeSlotId, activeBout?.bout_status]);

  // ─── Score actions ───────────────────────────────────────────────────────────
  const adjustScore = (side: 'red' | 'blue', delta: number) => {
    if (!activeBout || activeBout.bout_status === 'completed') return;
    if (side === 'red') setLocalRed(prev => Math.max(0, prev + delta));
    else setLocalBlue(prev => Math.max(0, prev + delta));
  };

  const adjustGJ = (side: 'red' | 'blue', delta: number) => {
    if (!activeBout || activeBout.bout_status === 'completed') return;
    if (side === 'red') setLocalRedGJ(prev => Math.max(0, prev + delta));
    else setLocalBlueGJ(prev => Math.max(0, prev + delta));
  };

  const toggleTimer = async () => {
    if (!activeBout) return;
    const newRunning = !isRunning;
    setIsRunning(newRunning);
    const newStatus: BoutStatus = newRunning ? 'in_progress' : 'paused';
    const update: Record<string, unknown> = {
      is_running: newRunning, bout_status: newStatus,
      red_score: localRed, blue_score: localBlue,
      red_gam_jeom: localRedGJ, blue_gam_jeom: localBlueGJ,
      time_remaining_secs: localTime,
    };
    if (newRunning && activeBout.bout_status === 'pending') update.started_at = new Date().toISOString();
    const { error } = await supabase.from('referee_bouts').update(update).eq('id', activeBout.id);
    if (error) addToast({ type: 'error', message: error.message });
    else setActiveBout(prev => prev ? { ...prev, bout_status: newStatus, is_running: newRunning } : null);
  };

  const resetBout = async () => {
    if (!activeBout) return;
    setIsRunning(false);
    setLocalRed(0); setLocalBlue(0); setLocalRedGJ(0); setLocalBlueGJ(0);
    setLocalTime(activeBout.duration_secs);
    setSelectedWinner('none');
    const { error } = await supabase.from('referee_bouts').update({
      red_score: 0, blue_score: 0, red_gam_jeom: 0, blue_gam_jeom: 0,
      time_remaining_secs: activeBout.duration_secs,
      is_running: false, bout_status: 'pending', winner: 'none',
    }).eq('id', activeBout.id);
    if (error) addToast({ type: 'error', message: error.message });
    else addToast({ type: 'success', message: 'Combat réinitialisé' });
  };

  // ─── Prepare submission ──────────────────────────────────────────────────────
  const prepareSubmission = () => {
    if (!activeBout) return;
    if (!perms.canSubmit) {
      addToast({ type: 'error', message: 'Votre rôle ne permet pas de soumettre des résultats.' });
      return;
    }
    if (selectedWinner === 'none') {
      addToast({ type: 'error', message: 'Veuillez désigner un vainqueur avant de soumettre.' });
      return;
    }
    setPendingSubmission({
      bout_id: activeBout.id,
      submitted_by: userName,
      submitted_by_role: userRole,
      red_score: localRed,
      blue_score: localBlue,
      red_gam_jeom: localRedGJ,
      blue_gam_jeom: localBlueGJ,
      winner: selectedWinner,
      decision_type: selectedDecision,
      notes: decisionNotes,
      validated: perms.canValidate,
    });
    setShowConfirmModal(true);
  };

  // ─── Submit final result ─────────────────────────────────────────────────────
  const submitResult = async () => {
    if (!activeBout || !pendingSubmission) return;
    setSaving(true);
    setIsRunning(false);

    const { error: boutErr } = await supabase.from('referee_bouts').update({
      red_score: pendingSubmission.red_score,
      blue_score: pendingSubmission.blue_score,
      red_gam_jeom: pendingSubmission.red_gam_jeom,
      blue_gam_jeom: pendingSubmission.blue_gam_jeom,
      winner: pendingSubmission.winner,
      bout_status: 'completed',
      is_running: false,
      notes: pendingSubmission.notes || null,
      ended_at: new Date().toISOString(),
    }).eq('id', activeBout.id);

    if (boutErr) {
      addToast({ type: 'error', message: boutErr.message });
      setSaving(false);
      return;
    }

    await supabase.from('match_score_summary').insert({
      competition_id: selectedComp || null,
      bout_id: activeBout.id,
      tatami_number: activeBout.tatami_number,
      category_name: activeBout.category_name,
      red_athlete: activeBout.red_athlete_name,
      blue_athlete: activeBout.blue_athlete_name,
      red_score: pendingSubmission.red_score,
      blue_score: pendingSubmission.blue_score,
      winner: pendingSubmission.winner,
      decision_type: pendingSubmission.decision_type,
      submitted_by: pendingSubmission.submitted_by,
      submitted_by_role: pendingSubmission.submitted_by_role,
      validated: pendingSubmission.validated,
      notes: pendingSubmission.notes || null,
    }).select();

    let slotCompleted = false;
    if (selectedComp && activeSlotId) {
      const { data: completedSlot, error: slotError } = await supabase.from('tatami_match_slots')
        .update({ slot_status: 'completed' })
        .eq('id', activeSlotId)
        .eq('competition_id', selectedComp)
        .eq('slot_status', 'in_progress')
        .select('id')
        .maybeSingle();
      if (slotError) {
        addToast({ type: 'error', message: `Le score est enregistré, mais la file du tatami n’a pas pu avancer : ${slotError.message}` });
      } else if (completedSlot) {
        slotCompleted = true;
      } else {
        const { data: slotState } = await supabase.from('tatami_match_slots')
          .select('slot_status')
          .eq('id', activeSlotId)
          .eq('competition_id', selectedComp)
          .maybeSingle();
        slotCompleted = slotState?.slot_status === 'completed';
        if (!slotCompleted) {
          addToast({ type: 'error', message: 'Le score est enregistré, mais le créneau a changé en parallèle. Vérifiez le statut du combat avant de continuer.' });
        }
      }
    } else if (selectedComp) {
      addToast({ type: 'error', message: 'Le score est enregistré, mais le créneau du tatami n’est pas identifié; la file n’a pas avancé.' });
    }

    // ── Auto-advance winner through bracket ───────────────────────────────────
    if (
      slotCompleted &&
      pendingSubmission.winner &&
      pendingSubmission.winner !== 'none' &&
      pendingSubmission.winner !== 'draw' &&
      selectedComp
    ) {
      try {
        await fetch('/api/competition/auto-advance-bracket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            competition_id: selectedComp,
            bout_id: activeBout.id,
            winner: pendingSubmission.winner,
            red_athlete_name: activeBout.red_athlete_name,
            blue_athlete_name: activeBout.blue_athlete_name,
            category_name: activeBout.category_name,
            round_name: activeBout.round_name,
          }),
        });
      } catch {
        // Bracket advancement is best-effort — do not block scoring
      }
    }

    // ── Send match result email alert ────────────────────────────────────────
    if (pendingSubmission.winner && pendingSubmission.winner !== 'none') {
      const activeCompObj = competitions.find(c => c.id === selectedComp);
      fetch('/api/email/match-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitionName: activeCompObj?.name ?? 'Compétition',
          categoryName: activeBout.category_name ?? undefined,
          roundName: activeBout.round_name ?? undefined,
          redAthleteName: activeBout.red_athlete_name ?? 'Rouge',
          redScore: pendingSubmission.red_score ?? activeBout.red_score,
          redGamJeom: pendingSubmission.red_gam_jeom ?? activeBout.red_gam_jeom,
          blueAthleteName: activeBout.blue_athlete_name ?? 'Bleu',
          blueScore: pendingSubmission.blue_score ?? activeBout.blue_score,
          blueGamJeom: pendingSubmission.blue_gam_jeom ?? activeBout.blue_gam_jeom,
          winner: pendingSubmission.winner,
          victoryType: pendingSubmission.decision_type ?? undefined,
          recordedBy: pendingSubmission.submitted_by ?? user?.email ?? 'Arbitre',
        }),
      }).catch(() => {}); // non-blocking
    }

    setSaving(false);
    setShowConfirmModal(false);
    setPendingSubmission(null);

    const winnerName = pendingSubmission.winner === 'red'
      ? (activeBout.red_athlete_name || 'Rouge')
      : pendingSubmission.winner === 'blue'
        ? (activeBout.blue_athlete_name || 'Bleu')
        : 'Match nul';

    addToast({
      type: 'success',
      message: `Résultat soumis — Vainqueur: ${winnerName}${pendingSubmission.validated ? ' (validé)' : ' (en attente de validation)'}`,
    });

    setActiveBout(prev => prev ? { ...prev, bout_status: 'completed', winner: pendingSubmission.winner ?? 'none', is_running: false } : null);
    fetchSlots();
  };

  // ─── Derived ─────────────────────────────────────────────────────────────────
  const tatamiNumbers = [...new Set(tatamiSlots.map(s => s.tatami_number))].sort((a, b) => a - b);
  const filteredSlots = filterTatami === 'all' ? tatamiSlots : tatamiSlots.filter(s => s.tatami_number === filterTatami);
  const pendingSlots = tatamiSlots.filter(s => s.slot_status === 'scheduled').length;
  const calledSlots = tatamiSlots.filter(s => s.slot_status === 'scheduled' && Boolean(s.called_at)).length;
  const inProgressSlots = tatamiSlots.filter(s => s.slot_status === 'in_progress').length;
  const completedSlots = tatamiSlots.filter(s => s.slot_status === 'completed').length;

  const timerPct = activeBout ? Math.max(0, (localTime / activeBout.duration_secs) * 100) : 100;
  const timerCritical = localTime <= 10 && isRunning;
  const timerLow = localTime <= 30 && isRunning;
  const timerColor = timerCritical ? 'text-red-400 animate-pulse' : timerLow ? 'text-amber-400' : 'text-white';
  const timerBarColor = timerCritical ? 'bg-red-500' : timerLow ? 'bg-amber-500' : 'bg-green-500';

  const isCompleted = activeBout?.bout_status === 'completed';
  const redLeads = localRed > localBlue;
  const blueLeads = localBlue > localRed;

  // ─── Guard ───────────────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <RefreshCw size={28} className="animate-spin text-slate-400" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#0f1923]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {showConfirmModal && activeBout && pendingSubmission && (
        <ConfirmDecisionModal
          bout={activeBout}
          submission={pendingSubmission}
          onConfirm={submitResult}
          onCancel={() => { setShowConfirmModal(false); setPendingSubmission(null); }}
          saving={saving}
          userRole={userRole}
        />
      )}

      {/* ── Header ── */}
      <div className="bg-gradient-to-r from-[#0f1923] via-[#1e3a5f] to-[#0f1923] border-b border-white/10">
        <div className="max-w-screen-2xl mx-auto px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="p-2 sm:p-2.5 rounded-xl bg-red-500/20 border border-red-500/30 shrink-0">
                <Shield size={18} className="text-red-300 sm:w-[22px] sm:h-[22px]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-xl lg:text-2xl font-black text-white tracking-tight">
                    Interface Arbitre
                  </h1>
                  {selectedComp && (
                    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border transition-all ${realtimePulse ? 'bg-orange-400/30 text-orange-200 border-orange-400/50 scale-110' : 'bg-white/10 text-white/60 border-white/20'}`}>
                      <Zap size={9} /> Live
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                  <RoleBadge role={userRole} />
                  <span className="text-white/50 text-xs truncate max-w-[120px] sm:max-w-none">{userName}</span>
                  {perms.canValidate ? (
                    <span className="flex items-center gap-1 text-xs text-green-400">
                      <Unlock size={10} /> Validation directe
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-amber-400">
                      <Lock size={10} /> Supervisée
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border ${isOnline ? 'bg-green-500/20 text-green-300 border-green-500/30' : 'bg-red-500/20 text-red-300 border-red-500/30'}`}>
                {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
              <select value={selectedComp} onChange={e => {
                setSelectedComp(e.target.value);
                setActiveBout(null);
                setActiveSlotId(null);
                autoOpeningSlotRef.current = null;
                setQueueAutomationError('');
                setMobileView('list');
              }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[160px] sm:min-w-[180px] touch-manipulation">
                <option value="">Sélectionner une compétition</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-slate-800 bg-white">{c.name}</option>)}
              </select>
              <ActiveCompetitionBadge className="hidden sm:flex" />
            </div>
          </div>

          {/* KPI strip */}
          {selectedComp && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 mt-3 sm:mt-4">
              {[
                { label: 'Planifiés', value: pendingSlots, color: 'text-blue-300', bg: 'bg-blue-500/10 border-blue-500/20' },
                { label: 'Appel à confirmer', value: calledSlots, color: 'text-amber-300', bg: 'bg-amber-500/10 border-amber-500/20' },
                { label: 'En cours', value: inProgressSlots, color: 'text-green-300', bg: 'bg-green-500/10 border-green-500/20' },
                { label: 'Terminés', value: completedSlots, color: 'text-slate-300', bg: 'bg-white/5 border-white/10' },
              ].map(kpi => (
                <div key={kpi.label} className={`rounded-xl border p-2.5 sm:p-3 text-center ${kpi.bg}`}>
                  <div className={`text-xl sm:text-2xl font-black ${kpi.color}`}>{kpi.value}</div>
                  <div className="text-xs text-white/40 mt-0.5">{kpi.label}</div>
                </div>
              ))}
            </div>
          )}
          {selectedComp && queueAutomationError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{queueAutomationError}</span>
            </div>
          )}
        </div>
      </div>

      {/* ── No competition selected ── */}
      {!selectedComp && (
        <div className="flex flex-col items-center justify-center min-h-[50vh] text-center px-4">
          <Monitor size={48} className="text-white/20 mb-4" />
          <h2 className="text-xl font-bold text-white/60 mb-2">Sélectionnez une compétition</h2>
          <p className="text-white/30 text-sm max-w-sm">Choisissez une compétition dans le menu ci-dessus pour accéder aux combats de tatami.</p>
        </div>
      )}

      {/* ── Main layout ── */}
      {selectedComp && (
        <div className="max-w-screen-2xl mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-5">

          {/* ── Mobile tab switcher (visible on small screens only) ── */}
          <div className="flex xl:hidden mb-4 bg-white/5 rounded-2xl p-1 border border-white/10">
            <button
              onClick={() => setMobileView('list')}
              className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all touch-manipulation ${mobileView === 'list' ? 'bg-white text-[#1e3a5f]' : 'text-white/60 hover:text-white/80'}`}
            >
              📋 Combats ({filteredSlots.length})
            </button>
            <button
              onClick={() => setMobileView('scoring')}
              className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all touch-manipulation ${mobileView === 'scoring' ? 'bg-white text-[#1e3a5f]' : 'text-white/60 hover:text-white/80'}`}
            >
              🥊 Scoring {activeBout ? '●' : ''}
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-4 sm:gap-5">

            {/* ── Left: Slot list ── */}
            <div className={`space-y-3 ${mobileView === 'scoring' ? 'hidden xl:block' : 'block'}`}>
              {/* Tatami filter */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-white/50 uppercase tracking-wide">Tatami:</span>
                <div className="flex rounded-xl overflow-hidden border border-white/10 flex-wrap">
                  <button onClick={() => setFilterTatami('all')}
                    className={`px-3 py-2 text-xs font-semibold transition-all min-h-[36px] touch-manipulation ${filterTatami === 'all' ? 'bg-white text-[#1e3a5f]' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}>
                    Tous
                  </button>
                  {tatamiNumbers.map(n => (
                    <button key={n} onClick={() => setFilterTatami(n)}
                      className={`px-3 py-2 text-xs font-semibold transition-all min-h-[36px] touch-manipulation ${filterTatami === n ? 'bg-white text-[#1e3a5f]' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}>
                      T{n}
                    </button>
                  ))}
                </div>
                <button onClick={fetchSlots} className="p-2 rounded-lg bg-white/10 text-white/60 hover:bg-white/20 min-h-[36px] min-w-[36px] flex items-center justify-center touch-manipulation">
                  <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                </button>
              </div>

              {loading && (
                <div className="flex items-center justify-center py-10">
                  <RefreshCw size={20} className="animate-spin text-white/30" />
                </div>
              )}

              {!loading && filteredSlots.length === 0 && (
                <div className="text-center py-10 bg-white/5 rounded-2xl border border-white/10">
                  <Monitor size={28} className="mx-auto text-white/20 mb-2" />
                  <p className="text-white/40 text-sm">Aucun combat planifié</p>
                  <p className="text-white/25 text-xs mt-1">Les combats apparaîtront ici une fois planifiés</p>
                </div>
              )}

              {filteredSlots.map(slot => {
                const isActive = activeSlotId === slot.id;
                const isCalled = slot.slot_status === 'scheduled' && Boolean(slot.called_at);
                const statusColors = {
                  scheduled: 'border-blue-500/30 bg-blue-500/5',
                  in_progress: 'border-green-500/40 bg-green-500/10',
                  completed: 'border-white/10 bg-white/3 opacity-60',
                  cancelled: 'border-red-500/20 bg-red-500/5 opacity-50',
                };
                const statusLabels = { scheduled: 'Planifié', in_progress: 'En cours', completed: 'Terminé', cancelled: 'Annulé' };
                const statusDot = { scheduled: 'bg-blue-400', in_progress: 'bg-green-400 animate-pulse', completed: 'bg-slate-400', cancelled: 'bg-red-400' };
                const statusLabel = isCalled
                  ? (confirmingSlotId === slot.id ? 'Confirmation…' : 'Appel à confirmer')
                  : statusLabels[slot.slot_status];

                return (
                  <button key={slot.id} aria-label={isCalled ? `Confirmer le départ de ${slot.red_athlete} contre ${slot.blue_athlete}` : `${statusLabel} — ${slot.red_athlete} contre ${slot.blue_athlete}`} onClick={() => {
                    if (isCalled) void confirmTatamiCall(slot);
                    if (slot.slot_status === 'in_progress' || slot.slot_status === 'completed') void openSlotBout(slot);
                    else if (!isCalled && slot.slot_status === 'scheduled') {
                      addToast({ type: 'info', message: 'Ce combat reste dans la file jusqu’à son horaire et la fin de la récupération.' });
                    }
                  }}
                    disabled={slot.slot_status === 'cancelled' || confirmingSlotId === slot.id}
                    className={`w-full text-left rounded-2xl border p-4 transition-all active:scale-[0.98] touch-manipulation ${isActive ? 'border-amber-400/60 bg-amber-400/10 shadow-lg shadow-amber-500/10' : isCalled ? 'border-amber-400/50 bg-amber-400/10' : statusColors[slot.slot_status]} ${slot.slot_status === 'cancelled' ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white/40 bg-white/10 px-2 py-0.5 rounded-lg">T{slot.tatami_number}</span>
                        <span className="flex items-center gap-1 text-xs font-semibold text-white/60">
                          <span className={`w-1.5 h-1.5 rounded-full ${isCalled ? 'bg-amber-400 animate-pulse' : statusDot[slot.slot_status]}`} />
                          {statusLabel}
                        </span>
                      </div>
                      {isActive && <span className="text-xs font-bold text-amber-400 flex items-center gap-1"><Target size={10} /> Actif</span>}
                    </div>
                    <div className="text-xs font-semibold text-white/50 mb-1.5">{slot.category_name} · {slot.round_name}</div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-red-300 truncate flex-1">{slot.red_athlete}</span>
                      <span className="text-white/30 text-xs font-bold shrink-0">vs</span>
                      <span className="text-sm font-bold text-blue-300 truncate flex-1 text-right">{slot.blue_athlete}</span>
                    </div>
                    {slot.scheduled_time && (
                      <div className="flex items-center gap-1 mt-1.5 text-xs text-white/30">
                        <Clock size={10} />
                        {slot.scheduled_time}
                      </div>
                    )}
                    {isCalled && (
                      <div className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/10 px-2.5 py-2 text-xs font-semibold text-amber-200">
                        Confirmez le départ pour ouvrir le combat. Le chronomètre reste arrêté jusqu’à votre action.
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* ── Right: Scoring panel ── */}
            <div className={`${mobileView === 'list' ? 'hidden xl:block' : 'block'}`}>
              {!activeBout ? (
                <div className="flex flex-col items-center justify-center min-h-[300px] sm:min-h-[400px] bg-white/5 rounded-2xl border border-white/10">
                  <Shield size={40} className="text-white/15 mb-3" />
                  <p className="text-white/40 font-semibold">Sélectionnez un combat</p>
                  <p className="text-white/25 text-sm mt-1 text-center px-4">Cliquez sur un combat dans la liste pour commencer la saisie</p>
                  <button
                    onClick={() => setMobileView('list')}
                    className="xl:hidden mt-4 px-4 py-2.5 rounded-xl bg-white/10 text-white/60 text-sm font-semibold touch-manipulation"
                  >
                    Voir les combats
                  </button>
                </div>
              ) : (
                <div className="space-y-3 sm:space-y-4">
                  {/* Bout header */}
                  <div className="bg-white/5 rounded-2xl border border-white/10 p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className="text-xs font-bold text-white/40 bg-white/10 px-2 py-0.5 rounded-lg">Tatami {activeBout.tatami_number}</span>
                          <span className="text-xs text-white/50">{activeBout.category_name}</span>
                          <span className="text-xs text-white/30">·</span>
                          <span className="text-xs text-white/50">{activeBout.round_name}</span>
                        </div>
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                          isCompleted ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' :
                          activeBout.bout_status === 'in_progress' ? 'bg-green-500/20 text-green-300 border-green-500/30' :
                          activeBout.bout_status === 'paused' ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' : 'bg-white/10 text-white/50 border-white/20'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${isCompleted ? 'bg-blue-400' : activeBout.bout_status === 'in_progress' ? 'bg-green-400 animate-pulse' : activeBout.bout_status === 'paused' ? 'bg-amber-400' : 'bg-white/30'}`} />
                          {isCompleted ? 'Terminé' : activeBout.bout_status === 'in_progress' ? 'En cours' : activeBout.bout_status === 'paused' ? 'Pause' : 'En attente'}
                        </div>
                      </div>
                      <button
                        onClick={() => { setActiveBout(null); setIsRunning(false); setMobileView('list'); }}
                        className="flex items-center gap-1.5 text-xs text-white/40 hover:text-white/70 transition-colors min-h-[36px] px-2 touch-manipulation"
                      >
                        <ChevronLeft size={14} /> Retour
                      </button>
                    </div>
                  </div>

                  {/* ── Main scoreboard ── */}
                  <div className="bg-[#0a1520] rounded-2xl border border-white/10 overflow-hidden">
                    {/* Timer bar */}
                    <div className="h-2 bg-white/10">
                      <div className={`h-full transition-all duration-1000 ${timerBarColor} ${timerCritical ? 'animate-pulse' : ''}`}
                        style={{ width: `${timerPct}%` }} />
                    </div>

                    {/* Portrait layout: stacked on mobile, side-by-side on tablet+ */}
                    <div className="grid grid-cols-[1fr_auto_1fr]">
                      {/* Red side */}
                      <div className={`p-3 sm:p-5 lg:p-8 ${redLeads && !isCompleted ? 'bg-red-900/20' : ''}`}>
                        <div className="text-center mb-2 sm:mb-4">
                          <div className="text-red-400 text-xs font-bold uppercase tracking-widest mb-1">🔴 Rouge</div>
                          <div className="text-white text-xs sm:text-sm font-semibold truncate">{activeBout.red_athlete_name || '—'}</div>
                          {activeBout.red_club && <div className="text-white/30 text-xs truncate hidden sm:block">{activeBout.red_club}</div>}
                        </div>

                        {/* Score display — larger on mobile for readability */}
                        <div className={`text-center text-6xl sm:text-7xl lg:text-8xl font-black font-mono mb-1 sm:mb-2 ${redLeads ? 'text-red-400' : 'text-white/80'}`}>
                          {localRed}
                        </div>
                        {localRedGJ > 0 && (
                          <div className="text-center text-amber-400 text-xs sm:text-sm font-bold mb-2 sm:mb-3">GJ: {localRedGJ}</div>
                        )}

                        {/* Score controls — touch-optimised */}
                        {!isCompleted && (
                          <div className="flex flex-col items-center gap-2 sm:gap-3 mt-2 sm:mt-4">
                            {/* Main score buttons */}
                            <div className="flex items-center gap-2 sm:gap-2">
                              <ScoreBtn label={<Minus size={16} />} onClick={() => adjustScore('red', -1)} color="bg-red-900/60 text-red-300 hover:bg-red-800/60 border border-red-700/40" disabled={localRed === 0} size="md" />
                              <ScoreBtn label={<Plus size={20} />} onClick={() => adjustScore('red', 1)} color="bg-red-500 text-white hover:bg-red-600 shadow-red-500/30" size="lg" />
                              <ScoreBtn label={<span className="text-sm font-black">+2</span>} onClick={() => adjustScore('red', 2)} color="bg-red-600/80 text-white hover:bg-red-700 border border-red-500/40" size="md" />
                            </div>
                            {/* GJ controls */}
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-white/30 font-semibold">GJ:</span>
                              <ScoreBtn label={<Minus size={12} />} onClick={() => adjustGJ('red', -1)} color="bg-amber-900/40 text-amber-400 hover:bg-amber-900/60 border border-amber-700/30" disabled={localRedGJ === 0} size="sm" />
                              <ScoreBtn label={<Plus size={12} />} onClick={() => adjustGJ('red', 1)} color="bg-amber-600/60 text-amber-200 hover:bg-amber-600/80 border border-amber-500/40" size="sm" />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Center: Timer */}
                      <div className="flex flex-col items-center justify-center px-2 sm:px-4 lg:px-8 py-4 sm:py-6 bg-[#060d14] min-w-[90px] sm:min-w-[120px] lg:min-w-[160px]">
                        <div className={`text-3xl sm:text-4xl lg:text-5xl font-black font-mono mb-2 ${timerColor}`}>
                          {formatTime(localTime)}
                        </div>
                        {!isCompleted && (
                          <div className="flex flex-col items-center gap-2 mt-2 sm:mt-3 w-full px-1">
                            {/* Large touch-friendly timer button */}
                            <button
                              onClick={toggleTimer}
                              className={`flex items-center justify-center gap-1.5 sm:gap-2 w-full px-2 sm:px-4 py-3 rounded-xl font-bold text-xs sm:text-sm transition-all min-h-[48px] touch-manipulation ${isRunning ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-green-500 text-white hover:bg-green-600'}`}
                            >
                              {isRunning ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Start</>}
                            </button>
                            <button
                              onClick={resetBout}
                              className="flex items-center justify-center gap-1 w-full px-2 py-2 rounded-xl text-xs font-semibold text-white/40 hover:text-white/70 hover:bg-white/10 transition-all min-h-[36px] touch-manipulation"
                            >
                              <RotateCcw size={11} /> Reset
                            </button>
                          </div>
                        )}
                        {isCompleted && (
                          <div className="flex items-center gap-1.5 mt-2 text-blue-400 text-xs font-bold">
                            <CheckCircle2 size={14} /> Terminé
                          </div>
                        )}
                      </div>

                      {/* Blue side */}
                      <div className={`p-3 sm:p-5 lg:p-8 ${blueLeads && !isCompleted ? 'bg-blue-900/20' : ''}`}>
                        <div className="text-center mb-2 sm:mb-4">
                          <div className="text-blue-400 text-xs font-bold uppercase tracking-widest mb-1">🔵 Bleu</div>
                          <div className="text-white text-xs sm:text-sm font-semibold truncate">{activeBout.blue_athlete_name || '—'}</div>
                          {activeBout.blue_club && <div className="text-white/30 text-xs truncate hidden sm:block">{activeBout.blue_club}</div>}
                        </div>

                        <div className={`text-center text-6xl sm:text-7xl lg:text-8xl font-black font-mono mb-1 sm:mb-2 ${blueLeads ? 'text-blue-400' : 'text-white/80'}`}>
                          {localBlue}
                        </div>
                        {localBlueGJ > 0 && (
                          <div className="text-center text-amber-400 text-xs sm:text-sm font-bold mb-2 sm:mb-3">GJ: {localBlueGJ}</div>
                        )}

                        {!isCompleted && (
                          <div className="flex flex-col items-center gap-2 sm:gap-3 mt-2 sm:mt-4">
                            <div className="flex items-center gap-2 sm:gap-2">
                              <ScoreBtn label={<span className="text-sm font-black">+2</span>} onClick={() => adjustScore('blue', 2)} color="bg-blue-600/80 text-white hover:bg-blue-700 border border-blue-500/40" size="md" />
                              <ScoreBtn label={<Plus size={20} />} onClick={() => adjustScore('blue', 1)} color="bg-blue-500 text-white hover:bg-blue-600 shadow-blue-500/30" size="lg" />
                              <ScoreBtn label={<Minus size={16} />} onClick={() => adjustScore('blue', -1)} color="bg-blue-900/60 text-blue-300 hover:bg-blue-800/60 border border-blue-700/40" disabled={localBlue === 0} size="md" />
                            </div>
                            <div className="flex items-center gap-2">
                              <ScoreBtn label={<Plus size={12} />} onClick={() => adjustGJ('blue', 1)} color="bg-amber-600/60 text-amber-200 hover:bg-amber-600/80 border border-amber-500/40" size="sm" />
                              <ScoreBtn label={<Minus size={12} />} onClick={() => adjustGJ('blue', -1)} color="bg-amber-900/40 text-amber-400 hover:bg-amber-900/60 border border-amber-700/30" disabled={localBlueGJ === 0} size="sm" />
                              <span className="text-xs text-white/30 font-semibold">:GJ</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ── Decision panel ── */}
                  {!isCompleted && (
                    <div className="bg-white/5 rounded-2xl border border-white/10 p-4 sm:p-5 space-y-4">
                      <h3 className="text-sm font-bold text-white/70 uppercase tracking-wide flex items-center gap-2">
                        <Flag size={14} className="text-amber-400" /> Décision finale
                      </h3>

                      {/* Winner selection — full-width touch buttons */}
                      <div>
                        <label className="block text-xs font-semibold text-white/40 mb-2">Vainqueur *</label>
                        <div className="grid grid-cols-3 gap-2">
                          {([
                            { value: 'red', label: activeBout.red_athlete_name || 'Rouge', color: selectedWinner === 'red' ? 'bg-red-500 text-white border-red-400' : 'bg-red-900/30 text-red-300 border-red-700/30 hover:bg-red-900/50' },
                            { value: 'draw', label: 'Nul', color: selectedWinner === 'draw' ? 'bg-slate-500 text-white border-slate-400' : 'bg-white/5 text-white/50 border-white/10 hover:bg-white/10' },
                            { value: 'blue', label: activeBout.blue_athlete_name || 'Bleu', color: selectedWinner === 'blue' ? 'bg-blue-500 text-white border-blue-400' : 'bg-blue-900/30 text-blue-300 border-blue-700/30 hover:bg-blue-900/50' },
                          ] as const).map(opt => (
                            <button key={opt.value} onClick={() => setSelectedWinner(opt.value as BoutWinner)}
                              className={`py-3 sm:py-2.5 px-2 sm:px-3 rounded-xl border text-xs font-bold transition-all truncate min-h-[48px] touch-manipulation ${opt.color}`}>
                              {opt.value === 'red' ? '🔴 ' : opt.value === 'blue' ? '🔵 ' : ''}{opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Decision type — 2-col grid on mobile */}
                      <div>
                        <label className="block text-xs font-semibold text-white/40 mb-2">Type de décision</label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {(Object.entries(DECISION_LABELS) as [MatchDecision, string][]).map(([key, label]) => (
                            <button key={key} onClick={() => setSelectedDecision(key)}
                              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all min-h-[44px] touch-manipulation ${selectedDecision === key ? DECISION_COLORS[key] : 'bg-white/5 text-white/40 border-white/10 hover:bg-white/10'}`}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Notes */}
                      <div>
                        <label className="block text-xs font-semibold text-white/40 mb-2">Notes / Observations</label>
                        <textarea value={decisionNotes} onChange={e => setDecisionNotes(e.target.value)} rows={2}
                          placeholder="Observations de l'arbitre (facultatif)..."
                          className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/80 text-sm placeholder-white/20 focus:outline-none focus:ring-2 focus:ring-white/20 resize-none" />
                      </div>

                      {/* Role-based validation notice */}
                      <div className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${perms.canValidate ? 'bg-green-500/10 border-green-500/20 text-green-300' : 'bg-amber-500/10 border-amber-500/20 text-amber-300'}`}>
                        {perms.canValidate ? <CheckCircle2 size={14} className="shrink-0 mt-0.5" /> : <AlertTriangle size={14} className="shrink-0 mt-0.5" />}
                        <span>
                          {perms.canValidate
                            ? `En tant que ${ROLE_PERMISSIONS[userRole]?.label}, votre soumission sera directement validée.`
                            : `En tant qu'arbitre, votre soumission sera transmise pour validation par un superviseur.`}
                        </span>
                      </div>

                      {/* Submit button — large touch target */}
                      <button onClick={prepareSubmission} disabled={!perms.canSubmit || selectedWinner === 'none'}
                        className="w-full py-4 rounded-xl bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white font-bold text-sm hover:from-[#2d5a8e] hover:to-[#1e3a5f] disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-lg min-h-[56px] touch-manipulation">
                        <Trophy size={16} />
                        Soumettre le résultat
                        {!perms.canValidate && <span className="text-xs opacity-70">(supervisée)</span>}
                      </button>
                    </div>
                  )}

                  {/* ── Completed result display ── */}
                  {isCompleted && (
                    <div className="bg-blue-900/20 rounded-2xl border border-blue-500/30 p-4 sm:p-5">
                      <div className="flex items-center gap-2 mb-3">
                        <CheckCircle2 size={18} className="text-blue-400" />
                        <h3 className="text-sm font-bold text-blue-300">Résultat enregistré</h3>
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-center">
                        <div>
                          <div className="text-xs text-red-400 font-semibold mb-1">Rouge</div>
                          <div className="text-3xl font-black text-red-300">{localRed}</div>
                        </div>
                        <div className="flex items-center justify-center">
                          {activeBout.winner !== 'none' && (
                            <div className="flex flex-col items-center gap-1">
                              <Crown size={20} className={activeBout.winner === 'red' ? 'text-red-400' : activeBout.winner === 'blue' ? 'text-blue-400' : 'text-slate-400'} />
                              <span className="text-xs text-white/50 font-semibold">
                                {activeBout.winner === 'red' ? (activeBout.red_athlete_name || 'Rouge') :
                                 activeBout.winner === 'blue' ? (activeBout.blue_athlete_name || 'Bleu') : 'Nul'}
                              </span>
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-xs text-blue-400 font-semibold mb-1">Bleu</div>
                          <div className="text-3xl font-black text-blue-300">{localBlue}</div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
