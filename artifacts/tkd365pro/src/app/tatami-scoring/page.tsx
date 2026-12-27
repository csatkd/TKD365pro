'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Monitor, Plus, X, Save, RefreshCw, Play, Pause, RotateCcw, ChevronUp, ChevronDown, Shield, Wifi, WifiOff, Zap, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { validateTatamiSessionForm } from '@/lib/validation';
import CompetitionSelectorModal from '@/components/CompetitionSelectorModal';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import {
  planTatamiOfflineReplay,
  resolveTatamiReplayAfterConditionalMiss,
  validTatamiMatchContext,
  isCurrentTatamiReplay,
  countLegacyTatamiSessions,
  queueTatamiOfflineUpdate,
  readTatamiOfflineQueue,
  removeTatamiOfflineAction,
  updateTatamiOfflineAction,
  type TatamiOfflineChanges,
  type TatamiOfflineAction,
  type TatamiOfflineField,
  type TatamiOfflineSession,
} from '@/lib/tatamiOfflineQueue';

interface TatamiSession extends TatamiOfflineSession {
  tatami_number: number;
  tatami_name: string;
  current_match_id: string | null;
  red_athlete: string;
  red_club: string;
  blue_athlete: string;
  blue_club: string;
  round_number: number;
  category_name: string;
  round_name: string;
  referee_name: string;
}

interface Competition {
  id: string;
  name: string;
}

const statusColors = {
  idle:   'bg-navy-100 text-navy-600',
  active: 'bg-green-100 text-green-700',
  break:  'bg-amber-100 text-amber-700',
  closed: 'bg-red-100 text-red-700',
};

const statusLabels = { idle: 'Inactif', active: 'En cours', break: 'Pause', closed: 'Fermé' };
const offlineFieldLabels: Record<TatamiOfflineField, string> = {
  red_score: 'Score rouge',
  red_gam_jeom: 'Gam-jeom rouge',
  blue_score: 'Score bleu',
  blue_gam_jeom: 'Gam-jeom bleu',
  time_remaining_secs: 'Temps restant',
  is_running: 'Chronomètre',
  tatami_status: 'État du tatami',
};

function formatOfflineFieldValue(field: TatamiOfflineField, value: unknown): string {
  if (field === 'is_running') return value ? 'En marche' : 'Arrêté';
  if (field === 'tatami_status' && typeof value === 'string') {
    return statusLabels[value as keyof typeof statusLabels] || value;
  }
  if (field === 'time_remaining_secs' && typeof value === 'number') {
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  }
  return value === undefined || value === null ? 'Inconnu' : String(value);
}

export default function TatamiScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();
  const { activeCompetition, showSelectorModal } = useActiveCompetition();

  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [editingSession, setEditingSession] = useState<Partial<TatamiSession> | null>(null);
  const [activeSession, setActiveSession] = useState<TatamiSession | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [offlinePending, setOfflinePending] = useState(0);
  const [offlineConflicts, setOfflineConflicts] = useState(0);
  const [legacyOfflinePending, setLegacyOfflinePending] = useState(0);
  const [offlineQueueError, setOfflineQueueError] = useState('');
  const [offlineQueueActions, setOfflineQueueActions] = useState<TatamiOfflineAction[]>([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [pssConnected, setPssConnected] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const syncRef = useRef<NodeJS.Timeout | null>(null);
  const replayInProgress = useRef(false);
  const operatorRef = useRef({ id: user?.id, authorized: isAuthorized });
  operatorRef.current = { id: user?.id, authorized: isAuthorized };

  // Online/offline detection
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const refreshOfflineQueueSummary = useCallback(() => {
    if (!isAuthorized || !user?.id) {
      setOfflinePending(0);
      setOfflineConflicts(0);
      setLegacyOfflinePending(0);
      setOfflineQueueError('');
      setOfflineQueueActions([]);
      return;
    }
    const queue = readTatamiOfflineQueue(String(user.id));
    setOfflineQueueActions(queue.actions);
    setOfflinePending(queue.actions.filter(action =>
      action.state === 'pending' || action.state === 'failed' || action.state === 'syncing',
    ).length);
    setOfflineConflicts(queue.actions.filter(action => action.state === 'conflict').length);
    setLegacyOfflinePending(countLegacyTatamiSessions());
    setOfflineQueueError(queue.error || '');
  }, [isAuthorized, user?.id]);

  useEffect(() => {
    refreshOfflineQueueSummary();
  }, [refreshOfflineQueueSummary, isOnline]);

  const queueOfflineUpdate = useCallback((session: TatamiSession, changes: TatamiOfflineChanges) => {
    if (!isAuthorized || !user?.id) {
      addToast({ type: 'error', message: 'Connectez-vous pour conserver les actions hors ligne dans votre compte.' });
      return false;
    }
    const result = queueTatamiOfflineUpdate(String(user.id), session, changes);
    if (!result.ok) {
      addToast({ type: 'error', message: result.error || 'Action hors ligne non enregistrée.' });
      refreshOfflineQueueSummary();
      return false;
    }
    refreshOfflineQueueSummary();
    if (result.warning) addToast({ type: 'warning', message: result.warning });
    return true;
  }, [isAuthorized, user?.id, addToast, refreshOfflineQueueSummary]);

  const fetchData = useCallback(async () => {
    if (!isAuthorized || !user?.id) return;
    const operatorId = user.id;
    setLoading(true);
    const query = supabase.from('tatami_sessions').select('*').order('tatami_number');
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (operatorRef.current.id !== operatorId || !operatorRef.current.authorized) return;
    if (error) addToast({ type: 'error', message: error.message });
    else setSessions((data as TatamiSession[]) || []);
    setLoading(false);
  }, [selectedComp, isAuthorized, user?.id]);

  const syncOfflineData = useCallback(async () => {
    if (!isAuthorized || !user?.id || !isOnline || syncingOffline || replayInProgress.current) return;
    const userId = String(user.id);
    const queue = readTatamiOfflineQueue(userId);
    if (queue.error) {
      setOfflineQueueError(queue.error);
      return;
    }
    const actions = queue.actions.filter(action =>
      action.state === 'pending' || action.state === 'failed' || action.state === 'syncing',
    );
    if (actions.length === 0) return;

    replayInProgress.current = true;
    setSyncingOffline(true);
    const stillAuthorized = () => operatorRef.current.id === userId && operatorRef.current.authorized && navigator.onLine;
    let synced = 0;
    let conflicts = 0;
    let failed = 0;

    try {
      for (const action of actions) {
        if (!stillAuthorized()) break;
        if (!isCurrentTatamiReplay(userId, action)) { failed += 1; continue; }
        if (!updateTatamiOfflineAction(userId, action.id, { state: 'syncing', errorMessage: undefined })) { failed += 1; continue; }

        const { data: serverSession, error: readError } = await supabase
          .from('tatami_sessions')
          .select('*')
          .eq('id', action.sessionId)
          .eq('competition_id', action.competitionId)
          .maybeSingle();

        if (!stillAuthorized()) break;
        if (!isCurrentTatamiReplay(userId, action)) { failed += 1; continue; }
        if (readError) {
          updateTatamiOfflineAction(userId, action.id, { state: 'failed', errorMessage: readError.message });
          failed += 1;
          continue;
        }
        if (!serverSession) {
          updateTatamiOfflineAction(userId, action.id, {
            state: 'conflict',
            errorMessage: 'Le tatami n’existe plus pour cette compétition.',
          });
          conflicts += 1;
          continue;
        }

        const plan = planTatamiOfflineReplay(serverSession, action);
        const fields = Object.keys(action.changes).filter(field => Object.prototype.hasOwnProperty.call(offlineFieldLabels, field)) as TatamiOfflineField[];
        if (plan.decision === 'already_applied') {
          if (removeTatamiOfflineAction(userId, action.id)) synced += 1;
          else failed += 1;
          continue;
        }

        if (plan.decision === 'conflict') {
          const serverSnapshot = Object.fromEntries(fields.map(field => [field, serverSession[field]])) as TatamiOfflineChanges;
          updateTatamiOfflineAction(userId, action.id, {
            state: 'conflict',
            errorMessage: plan.reason,
            serverSnapshot,
          });
          conflicts += 1;
          continue;
        }

        let updateQuery = supabase
          .from('tatami_sessions')
          .update(action.changes)
          .eq('id', action.sessionId)
          .eq('competition_id', action.competitionId)
          .eq('current_match_id', plan.matchContext.matchId)
          .eq('round_number', plan.matchContext.roundNumber);
        for (const field of plan.fields) {
          updateQuery = updateQuery.eq(field, action.base[field]);
        }
        const { data: updatedSession, error: updateError } = await updateQuery.select('id').maybeSingle();

        if (!stillAuthorized()) break;
        if (!isCurrentTatamiReplay(userId, action)) { failed += 1; continue; }
        if (updateError) {
          updateTatamiOfflineAction(userId, action.id, { state: 'failed', errorMessage: updateError.message });
          failed += 1;
        } else if (!updatedSession) {
          const { data: latestSession, error: latestReadError } = await supabase
            .from('tatami_sessions')
            .select('*')
            .eq('id', action.sessionId)
            .eq('competition_id', action.competitionId)
            .maybeSingle();
          if (!stillAuthorized()) break;
          if (!isCurrentTatamiReplay(userId, action)) { failed += 1; continue; }
          // Another terminal may have applied the identical action after our
          // read. Confirm by rereading, never by issuing another write.
          if (resolveTatamiReplayAfterConditionalMiss(latestSession, !latestReadError, action) === 'already_applied') {
            if (removeTatamiOfflineAction(userId, action.id)) synced += 1;
            else failed += 1;
            continue;
          }
          const serverSnapshot = !latestReadError && latestSession
            ? Object.fromEntries(fields.map(field => [field, latestSession[field]])) as TatamiOfflineChanges
            : undefined;
          updateTatamiOfflineAction(userId, action.id, {
            state: 'conflict',
            errorMessage: 'Les données du serveur ont changé pendant la synchronisation. Aucun score n’a été remplacé.',
            serverSnapshot,
          });
          conflicts += 1;
        } else if (removeTatamiOfflineAction(userId, action.id)) {
          synced += 1;
        } else {
          updateTatamiOfflineAction(userId, action.id, {
            state: 'failed',
            errorMessage: 'Le score a été envoyé, mais l’action locale n’a pas pu être retirée.',
          });
          failed += 1;
        }
      }

      if (!stillAuthorized()) return;
      refreshOfflineQueueSummary();
      await fetchData();
      if (!stillAuthorized()) return;
      if (synced > 0) addToast({ type: 'success', message: `${synced} action(s) tatami synchronisée(s) sans conflit.` });
      if (conflicts > 0) addToast({ type: 'warning', message: `${conflicts} conflit(s) conservé(s) pour examen; aucun score serveur n’a été écrasé.` });
      if (failed > 0) addToast({ type: 'error', message: `${failed} action(s) restent à synchroniser.` });
    } finally {
      replayInProgress.current = false;
      setSyncingOffline(false);
      if (operatorRef.current.id === userId) refreshOfflineQueueSummary();
    }
  }, [isAuthorized, user?.id, isOnline, syncingOffline, supabase, refreshOfflineQueueSummary, fetchData, addToast]);

  const discardOfflineAction = useCallback((action: TatamiOfflineAction) => {
    if (!isAuthorized || !user?.id) return;
    const confirmed = window.confirm(
      'Supprimer cette copie locale non synchronisée ? Cette action ne modifiera pas les données du serveur et ne pourra pas être annulée.',
    );
    if (!confirmed) return;
    if (removeTatamiOfflineAction(String(user.id), action.id)) {
      refreshOfflineQueueSummary();
      void fetchData();
      addToast({ type: 'warning', message: 'Copie locale supprimée. Le serveur reste inchangé.' });
    } else {
      addToast({ type: 'error', message: 'La copie locale n’a pas pu être supprimée.' });
    }
  }, [isAuthorized, user?.id, refreshOfflineQueueSummary, fetchData, addToast]);

  useEffect(() => {
    if (!isAuthorized || !user?.id) return;
    const operatorId = user.id;
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name').order('date_start', { ascending: false });
      if (data && operatorRef.current.id === operatorId && operatorRef.current.authorized) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, [isAuthorized, user?.id]);

  // ── Sync active competition from context ────────────────────────────────────
  useEffect(() => {
    if (activeCompetition?.id && activeCompetition.id !== selectedComp) {
      setSelectedComp(activeCompetition.id);
    }
  }, [activeCompetition]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // PSS Daedo realtime sync — listen to pss_data_feeds and propagate to tatami_sessions
  useEffect(() => {
    if (!selectedComp || !isAuthorized || !user?.id) return;
    const operatorId = user.id;
    const pssChannel = supabase.channel(`pss-tatami-${selectedComp}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'pss_data_feeds',
        filter: selectedComp ? `competition_id=eq.${selectedComp}` : undefined,
      }, async (payload) => {
        const feed = payload.new as {
          competition_id: string; tatami_number: number | null;
          red_score: number; blue_score: number;
          red_gam_jeom: number; blue_gam_jeom: number;
          time_remaining_secs: number | null; is_active: boolean;
        };
        if (!operatorRef.current.authorized || operatorRef.current.id !== operatorId ||
          feed.competition_id !== selectedComp || !feed.is_active || !feed.tatami_number) return;
        setPssConnected(true);
        // Auto-sync PSS data into tatami_sessions
        await supabase.from('tatami_sessions').update({
          red_score: feed.red_score,
          blue_score: feed.blue_score,
          red_gam_jeom: feed.red_gam_jeom,
          blue_gam_jeom: feed.blue_gam_jeom,
          ...(feed.time_remaining_secs !== null ? { time_remaining_secs: feed.time_remaining_secs } : {}),
          tatami_status: 'active',
        }).eq('competition_id', feed.competition_id).eq('tatami_number', feed.tatami_number);
        fetchData();
      })
      .subscribe();
    return () => { supabase.removeChannel(pssChannel); };
  }, [selectedComp, isAuthorized, user?.id, fetchData]);

  useEffect(() => {
    if (!selectedComp || !isAuthorized || !user?.id) return;
    const ch = supabase.channel(`tatami-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions', filter: `competition_id=eq.${selectedComp}` }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, isAuthorized, user?.id, fetchData]);

  useEffect(() => {
    if (isAuthorized && activeSession?.is_running) {
      timerRef.current = setInterval(() => {
        setActiveSession(prev => {
          if (!prev || prev.time_remaining_secs <= 0) {
            if (timerRef.current) clearInterval(timerRef.current);
            return prev ? { ...prev, is_running: false } : null;
          }
          return { ...prev, time_remaining_secs: prev.time_remaining_secs - 1 };
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [activeSession?.is_running, isAuthorized]);

  const saveSession = async () => {
    if (!isAuthorized || !user?.id || !editingSession) return;

    // ── Client-side validation ──────────────────────────────────────────────
    const { valid, errors } = validateTatamiSessionForm({
      competition_id: editingSession.competition_id || selectedComp,
      tatami_number: editingSession.tatami_number,
      tatami_name: editingSession.tatami_name,
      red_athlete: editingSession.red_athlete,
      blue_athlete: editingSession.blue_athlete,
      round_number: editingSession.round_number,
      time_remaining_secs: editingSession.time_remaining_secs,
    });
    if (!valid) {
      const firstError = Object.values(errors)[0];
      addToast({ type: 'error', message: firstError || 'Veuillez corriger les erreurs' });
      return;
    }

    setSaving(true);
    const payload = {
      competition_id: editingSession.competition_id || selectedComp || null,
      tatami_number: editingSession.tatami_number || 1,
      tatami_name: editingSession.tatami_name || `Tatami ${editingSession.tatami_number || 1}`,
      tatami_status: editingSession.tatami_status || 'idle',
      red_athlete: editingSession.red_athlete || '',
      red_club: editingSession.red_club || '',
      red_score: editingSession.red_score ?? 0,
      red_gam_jeom: editingSession.red_gam_jeom ?? 0,
      blue_athlete: editingSession.blue_athlete || '',
      blue_club: editingSession.blue_club || '',
      blue_score: editingSession.blue_score ?? 0,
      blue_gam_jeom: editingSession.blue_gam_jeom ?? 0,
      round_number: editingSession.round_number ?? 1,
      time_remaining_secs: editingSession.time_remaining_secs ?? 120,
      is_running: false,
      category_name: editingSession.category_name || '',
      round_name: editingSession.round_name || '',
      referee_name: editingSession.referee_name || '',
    };
    let error: { message: string } | undefined;
    if (editingSession.id) {
      const result = await supabase.from('tatami_sessions').update(payload).eq('id', editingSession.id);
      error = result.error ?? undefined;
    } else {
      const result = await supabase.from('tatami_sessions').insert(payload);
      error = result.error ?? undefined;
    }
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Tatami configuré' }); setShowSetupModal(false); setEditingSession(null); fetchData(); }
  };

  function canChangeSessionOnline(session: TatamiSession) {
    if (!isAuthorized || !user?.id) return false;
    const queue = readTatamiOfflineQueue(String(user.id));
    if (queue.error || queue.actions.some(action => action.sessionId === session.id && action.competitionId === session.competition_id)) {
      addToast({ type: 'warning', message: 'Résolvez les actions hors ligne de ce tatami avant toute nouvelle modification en ligne.' });
      refreshOfflineQueueSummary();
      return false;
    }
    return true;
  }

  const updateScore = async (session: TatamiSession, field: keyof TatamiSession, delta: number) => {
    const current = (session[field] as number) || 0;
    const newVal = Math.max(0, current + delta);
    const update = { [field]: newVal };
    if (isOnline) {
      if (!canChangeSessionOnline(session)) return;
      const { error } = await supabase.from('tatami_sessions').update(update).eq('id', session.id);
      if (error) {
        if (queueOfflineUpdate(session, update as TatamiOfflineChanges)) {
          setSessions(prev => prev.map(item => item.id === session.id ? { ...item, ...update } : item));
          addToast({ type: 'warning', message: 'Score conservé localement; il sera vérifié avant synchronisation.' });
        }
      } else fetchData();
    } else {
      if (queueOfflineUpdate(session, update as TatamiOfflineChanges)) {
        setSessions(prev => prev.map(s => s.id === session.id ? { ...s, [field]: newVal } : s));
      }
    }
  };

  const toggleTimer = async (session: TatamiSession) => {
    const newRunning = !session.is_running;
    const newStatus: TatamiSession['tatami_status'] = newRunning ? 'active' : 'break';
    const update = { is_running: newRunning, tatami_status: newStatus };
    if (isOnline) {
      if (!canChangeSessionOnline(session)) return;
      const { error } = await supabase.from('tatami_sessions').update(update).eq('id', session.id);
      if (error) addToast({ type: 'error', message: error.message });
      else {
        if (activeSession?.id === session.id) {
          setActiveSession(prev => prev ? { ...prev, ...update } : null);
        }
        fetchData();
      }
    } else {
      if (queueOfflineUpdate(session, update)) {
        setSessions(prev => prev.map(s => s.id === session.id ? { ...s, ...update } : s));
        if (activeSession?.id === session.id) setActiveSession(prev => prev ? { ...prev, ...update } : null);
      }
    }
  };

  const resetMatch = async (session: TatamiSession) => {
    const update = {
      red_score: 0, red_gam_jeom: 0, blue_score: 0, blue_gam_jeom: 0,
      time_remaining_secs: 120, is_running: false, tatami_status: 'idle' as const,
    };
    if (isOnline) {
      if (!canChangeSessionOnline(session)) return;
      const { error } = await supabase.from('tatami_sessions').update(update).eq('id', session.id);
      if (error) addToast({ type: 'error', message: error.message });
      else { addToast({ type: 'success', message: 'Match réinitialisé' }); fetchData(); }
    } else {
      if (queueOfflineUpdate(session, update)) {
        setSessions(prev => prev.map(s => s.id === session.id ? { ...s, ...update } : s));
        addToast({ type: 'warning', message: 'Réinitialisation conservée localement; elle sera vérifiée avant synchronisation.' });
      }
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  if (guardLoading || !isAuthorized) {
    return <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-navy-500">Vérification des accès…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/2 w-96 h-96 bg-green-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-green-500/20 border border-green-500/30">
                  <Monitor size={20} className="text-green-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Gestion des Aires de Combat</h1>
              </div>
              <p className="text-navy-300 text-sm">Pilotage tactile des scores — Gam-jeom, chronomètre, sync PSS Daedo en direct</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {/* Online/Offline + PSS status */}
              <div className="flex items-center gap-2">
                <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 ${isOnline ? 'bg-green-500/20 text-green-300 border border-green-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'}`}>
                  {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
                  {isOnline ? 'En ligne' : 'Hors-ligne'}
                </span>
                {pssConnected && (
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    <Zap size={12} />PSS Daedo
                  </span>
                )}
                {offlinePending > 0 && (
                  <button
                    onClick={() => void syncOfflineData()}
                    disabled={!isOnline || syncingOffline}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-60"
                    data-testid="button-sync-tatami-outbox"
                  >
                    <AlertTriangle size={12} />{syncingOffline ? 'Vérification…' : `${offlinePending} action(s) — synchroniser`}
                  </button>
                )}
                {offlineConflicts > 0 && (
                  <span role="status" className="flex items-center gap-1.5 rounded-xl border border-orange-400/40 bg-orange-500/15 px-3 py-1.5 text-xs font-semibold text-orange-200" data-testid="status-tatami-conflicts">
                    <AlertTriangle size={12} />{offlineConflicts} conflit(s) à examiner
                  </span>
                )}
                {legacyOfflinePending > 0 && (
                  <span role="alert" className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100" data-testid="warning-legacy-tatami-queue">
                    <AlertTriangle size={12} />{legacyOfflinePending} ancienne(s) action(s) non liée(s) à un compte; conservée(s), pas de synchronisation automatique
                  </span>
                )}
                {offlineQueueError && (
                  <span role="alert" className="max-w-sm text-xs text-red-200" data-testid="warning-tatami-queue-read">{offlineQueueError}</span>
                )}
              </div>
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <ActiveCompetitionBadge className="hidden sm:flex" />
              <button onClick={() => { setEditingSession({}); setShowSetupModal(true); }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-green-500 text-white text-sm font-700 hover:bg-green-600 transition-all">
                <Plus size={16} /> Nouveau tatami
              </button>
              <button onClick={fetchData} className="p-2.5 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {(offlineQueueError || legacyOfflinePending > 0 || offlineQueueActions.some(action => action.state === 'conflict' || action.state === 'failed')) && (
          <section className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950" role="alert" data-testid="panel-tatami-offline-review">
            <div className="flex items-start gap-3">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div className="min-w-0">
                <h2 className="font-bold">Actions hors ligne à examiner</h2>
                <p className="mt-1 text-sm leading-5">
                  Un conflit bloque toute écriture automatique. Comparez les données locales et serveur avant de ressaisir un score.
                </p>
                {offlineQueueActions.filter(action => action.state === 'conflict' || action.state === 'failed').length > 0 && (
                  <ul className="mt-3 space-y-2 border-t border-amber-200 pt-3 text-sm">
                    {offlineQueueActions.filter(action => action.state === 'conflict' || action.state === 'failed').map(action => (
                      <li key={action.id} data-testid={`item-tatami-offline-${action.id}`}>
                        <span className="font-bold">{action.state === 'conflict' ? 'Conflit' : 'Échec'}</span>
                        {' · '}Compétition {action.competitionId.slice(0, 8)}
                        {' · '}Tatami {action.sessionId.slice(0, 8)}
                        {validTatamiMatchContext(action.matchContext) ? ` · Combat ${action.matchContext.matchId.slice(0, 24)} · Round ${action.matchContext.roundNumber}` : ' · Combat/round non vérifiable'}
                        {action.errorMessage ? ` — ${action.errorMessage}` : ''}
                        <div className="mt-2 space-y-1 pl-3 text-xs">
                          {(Object.keys(action.changes).filter(field => Object.prototype.hasOwnProperty.call(offlineFieldLabels, field)) as TatamiOfflineField[]).map(field => (
                            <p key={field}>
                              <span className="font-semibold">{offlineFieldLabels[field]} :</span>
                              {' '}base {formatOfflineFieldValue(field, action.base[field])}
                              {' '}→ local {formatOfflineFieldValue(field, action.changes[field])}
                              {action.serverSnapshot && (
                                <> · serveur {formatOfflineFieldValue(field, action.serverSnapshot[field])}</>
                              )}
                            </p>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => discardOfflineAction(action)}
                          className="mt-2 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                          data-testid={`button-discard-tatami-action-${action.id}`}
                        >
                          Supprimer la copie locale après examen
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {legacyOfflinePending > 0 && (
                  <p className="mt-3 border-t border-amber-200 pt-3 text-sm" data-testid="text-legacy-tatami-warning">
                    {legacyOfflinePending} ancienne(s) action(s) sans compte associé restent conservées. Elles ne seront jamais synchronisées automatiquement.
                  </p>
                )}
                {offlineQueueError && <p className="mt-2 text-sm" data-testid="text-tatami-queue-error">{offlineQueueError}</p>}
              </div>
            </div>
          </section>
        )}
        {sessions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Monitor size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Aucun tatami configuré</p>
            <p className="text-navy-400 text-sm mt-1">Créez des tatamis pour commencer le pilotage des scores</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {sessions.map(session => (
              <div key={session.id} className="bg-white rounded-2xl border border-navy-100 overflow-hidden shadow-sm hover:shadow-md transition-all">
                {/* Header */}
                <div className="bg-navy-800 px-5 py-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-white font-700 text-lg">{session.tatami_name || `Tatami ${session.tatami_number}`}</h3>
                    {session.category_name && <p className="text-navy-300 text-xs mt-0.5">{session.category_name} · {session.round_name}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-lg text-xs font-600 ${statusColors[session.tatami_status]}`}>
                      {statusLabels[session.tatami_status]}
                    </span>
                    <button onClick={() => { setEditingSession(session); setShowSetupModal(true); }}
                      className="p-2 rounded-lg bg-white/10 text-white hover:bg-white/20">
                      <Shield size={14} />
                    </button>
                  </div>
                </div>

                {/* Timer */}
                <div className="bg-navy-900 py-5 text-center">
                  <div className={`text-5xl font-900 font-mono ${session.time_remaining_secs <= 30 ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                    {formatTime(session.time_remaining_secs)}
                  </div>
                  <div className="flex justify-center gap-3 mt-4">
                    <button onClick={() => toggleTimer(session)}
                      className={`flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-700 transition-all min-w-[120px] justify-center ${session.is_running ? 'bg-amber-500 text-white hover:bg-amber-600 active:scale-95' : 'bg-green-500 text-white hover:bg-green-600 active:scale-95'}`}>
                      {session.is_running ? <><Pause size={16} />Pause</> : <><Play size={16} />Démarrer</>}
                    </button>
                    <button onClick={() => resetMatch(session)}
                      className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 text-white text-sm font-700 hover:bg-white/20 active:scale-95">
                      <RotateCcw size={16} />Reset
                    </button>
                  </div>
                </div>

                {/* Scores — touch-optimized large buttons */}
                <div className="grid grid-cols-2 divide-x divide-navy-100">
                  {/* Red */}
                  <div className="p-5 bg-red-50">
                    <div className="text-center mb-3">
                      <div className="text-xs font-700 text-red-600 uppercase mb-1">🔴 Rouge</div>
                      <div className="font-600 text-navy-800 text-sm truncate">{session.red_athlete || 'Athlète Rouge'}</div>
                      <div className="text-xs text-navy-400">{session.red_club}</div>
                    </div>
                    <div className="text-6xl font-900 text-red-600 text-center mb-4">{session.red_score}</div>
                    {/* Large touch score buttons */}
                    <div className="flex justify-center gap-3 mb-4">
                      <button onClick={() => updateScore(session, 'red_score', 1)}
                        className="w-14 h-14 rounded-2xl bg-red-500 text-white font-900 text-xl hover:bg-red-600 active:scale-95 transition-all flex items-center justify-center shadow-md">
                        <ChevronUp size={24} />
                      </button>
                      <button onClick={() => updateScore(session, 'red_score', -1)}
                        className="w-14 h-14 rounded-2xl bg-red-100 text-red-700 font-900 text-xl hover:bg-red-200 active:scale-95 transition-all flex items-center justify-center shadow-sm">
                        <ChevronDown size={24} />
                      </button>
                    </div>
                    {/* Gam-jeom */}
                    <div className="text-center">
                      <div className="text-xs text-navy-500 mb-2 font-600">Gam-jeom: <span className="font-800 text-red-600 text-base">{session.red_gam_jeom}</span></div>
                      <div className="flex justify-center gap-2">
                        <button onClick={() => updateScore(session, 'red_gam_jeom', 1)}
                          className="px-4 py-2.5 rounded-xl bg-red-200 text-red-700 text-sm font-700 hover:bg-red-300 active:scale-95 transition-all">
                          +GJ
                        </button>
                        <button onClick={() => updateScore(session, 'red_gam_jeom', -1)}
                          className="px-4 py-2.5 rounded-xl bg-navy-100 text-navy-600 text-sm font-700 hover:bg-navy-200 active:scale-95 transition-all">
                          -GJ
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Blue */}
                  <div className="p-5 bg-blue-50">
                    <div className="text-center mb-3">
                      <div className="text-xs font-700 text-blue-600 uppercase mb-1">🔵 Bleu</div>
                      <div className="font-600 text-navy-800 text-sm truncate">{session.blue_athlete || 'Athlète Bleu'}</div>
                      <div className="text-xs text-navy-400">{session.blue_club}</div>
                    </div>
                    <div className="text-6xl font-900 text-blue-600 text-center mb-4">{session.blue_score}</div>
                    {/* Large touch score buttons */}
                    <div className="flex justify-center gap-3 mb-4">
                      <button onClick={() => updateScore(session, 'blue_score', 1)}
                        className="w-14 h-14 rounded-2xl bg-blue-500 text-white font-900 text-xl hover:bg-blue-600 active:scale-95 transition-all flex items-center justify-center shadow-md">
                        <ChevronUp size={24} />
                      </button>
                      <button onClick={() => updateScore(session, 'blue_score', -1)}
                        className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-700 font-900 text-xl hover:bg-blue-200 active:scale-95 transition-all flex items-center justify-center shadow-sm">
                        <ChevronDown size={24} />
                      </button>
                    </div>
                    {/* Gam-jeom */}
                    <div className="text-center">
                      <div className="text-xs text-navy-500 mb-2 font-600">Gam-jeom: <span className="font-800 text-blue-600 text-base">{session.blue_gam_jeom}</span></div>
                      <div className="flex justify-center gap-2">
                        <button onClick={() => updateScore(session, 'blue_gam_jeom', 1)}
                          className="px-4 py-2.5 rounded-xl bg-blue-200 text-blue-700 text-sm font-700 hover:bg-blue-300 active:scale-95 transition-all">
                          +GJ
                        </button>
                        <button onClick={() => updateScore(session, 'blue_gam_jeom', -1)}
                          className="px-4 py-2.5 rounded-xl bg-navy-100 text-navy-600 text-sm font-700 hover:bg-navy-200 active:scale-95 transition-all">
                          -GJ
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {session.referee_name && (
                  <div className="px-4 py-2.5 bg-navy-50 border-t border-navy-100 text-xs text-navy-500 text-center font-500">
                    Arbitre: <span className="font-700">{session.referee_name}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Setup Modal */}
      {showSetupModal && editingSession !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">Configuration Tatami</h2>
              <button onClick={() => { setShowSetupModal(false); setEditingSession(null); }} className="p-2 rounded-xl hover:bg-navy-50">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <select value={editingSession.competition_id || selectedComp || ''} onChange={e => setEditingSession(p => ({ ...p, competition_id: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Tatami</label>
                <input type="number" value={editingSession.tatami_number || ''} onChange={e => setEditingSession(p => ({ ...p, tatami_number: parseInt(e.target.value) }))} className={inputClass} placeholder="1" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom Tatami</label>
                <input value={editingSession.tatami_name || ''} onChange={e => setEditingSession(p => ({ ...p, tatami_name: e.target.value }))} className={inputClass} placeholder="Ex: Tatami A" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
                <input value={editingSession.category_name || ''} onChange={e => setEditingSession(p => ({ ...p, category_name: e.target.value }))} className={inputClass} placeholder="Ex: Senior H -80kg" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Tour / Round</label>
                <input value={editingSession.round_name || ''} onChange={e => setEditingSession(p => ({ ...p, round_name: e.target.value }))} className={inputClass} placeholder="Ex: Finale" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Durée (secondes)</label>
                <input type="number" value={editingSession.time_remaining_secs || 120} onChange={e => setEditingSession(p => ({ ...p, time_remaining_secs: parseInt(e.target.value) }))} className={inputClass} placeholder="120" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Athlète Rouge</label>
                <input value={editingSession.red_athlete || ''} onChange={e => setEditingSession(p => ({ ...p, red_athlete: e.target.value }))} className={inputClass} placeholder="Nom athlète rouge" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club Rouge</label>
                <input value={editingSession.red_club || ''} onChange={e => setEditingSession(p => ({ ...p, red_club: e.target.value }))} className={inputClass} placeholder="Club" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Athlète Bleu</label>
                <input value={editingSession.blue_athlete || ''} onChange={e => setEditingSession(p => ({ ...p, blue_athlete: e.target.value }))} className={inputClass} placeholder="Nom athlète bleu" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club Bleu</label>
                <input value={editingSession.blue_club || ''} onChange={e => setEditingSession(p => ({ ...p, blue_club: e.target.value }))} className={inputClass} placeholder="Club" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Arbitre</label>
                <input value={editingSession.referee_name || ''} onChange={e => setEditingSession(p => ({ ...p, referee_name: e.target.value }))} className={inputClass} placeholder="Nom de l'arbitre central" />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowSetupModal(false); setEditingSession(null); }} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={saveSession} disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-green-500 text-white text-sm font-600 hover:bg-green-600 disabled:opacity-60">
                <Save size={14} />{saving ? 'Sauvegarde...' : 'Configurer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSelectorModal && <CompetitionSelectorModal onSelect={comp => setSelectedComp(comp.id)} />}
    </div>
  );
}
