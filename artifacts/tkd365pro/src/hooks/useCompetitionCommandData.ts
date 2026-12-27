'use client';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { inspectCompetitionLocalQueues, OFFLINE_QUEUE_CHANGED_EVENT, type OfflineQueueChangedDetail } from '@/lib/offlineQueueIntegrity';
import {
  readCommandRows, readCommandCount, sameCommandScope, validCommandSession,
  validCommandSlot, validCommandCategory, type CommandScope, type CommandSnapshot,
  type CommandSession, type CommandSlot, type CommandCategory,
} from '@/lib/competitionCommandCenter';

type State = {
  scope: CommandScope;
  snapshot: CommandSnapshot | null;
  refreshing: boolean;
  online: boolean;
  realtime: boolean;
  readWarning?: string;
};

// Only read the selected competition, for the current authenticated account.
export function useCompetitionCommandData(scope: CommandScope | null) {
  const ownerId = scope?.ownerId;
  const competitionId = scope?.competitionId;
  const [state, setState] = useState<State | null>(null);
  const requestRef = useRef<{ scope: CommandScope; request: () => void } | null>(null);

  useEffect(() => {
    if (!ownerId || !competitionId) return;
    const currentScope = { ownerId, competitionId };
    const client = createClient();
    let alive = true;
    let activeController: AbortController | null = null;
    let networkGeneration = 0;
    let inFlight = false;
    let pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastStarted = 0;
    const update = (patch: Partial<State>) => {
      if (alive) setState(previous => previous && sameCommandScope(previous.scope, currentScope)
        ? { ...previous, ...patch } : previous);
    };
    setState({ scope: currentScope, snapshot: null, refreshing: false, online: navigator.onLine, realtime: false });

    async function run() {
      if (!alive || !navigator.onLine) return;
      inFlight = true;
      const generation = networkGeneration;
      const abortController = new AbortController();
      activeController = abortController;
      const deadline = setTimeout(() => {
        if (!alive || activeController !== abortController || generation !== networkGeneration) return;
        update({ readWarning: 'Délai de lecture dépassé. Dernier relevé conservé ; actualisez avant toute décision.' });
        abortController.abort();
      }, 20000);
      lastStarted = Date.now();
      const readStartedAt = inspectCompetitionLocalQueues(currentScope.ownerId, currentScope.competitionId).status === 'clear' ? lastStarted : undefined;
      update({ refreshing: true });
      try {
        const [sessions, slots, categories, medicalOpen, protestsOpen] = await Promise.all([
          readCommandRows<CommandSession>((from, to) => client.from('tatami_sessions').select('*', { count: 'exact' })
            .eq('competition_id', currentScope.competitionId).order('id').range(from, to).abortSignal(abortController.signal), row => validCommandSession(row, competitionId!)),
          // All four statuses are necessary to calculate progress accurately.
          readCommandRows<CommandSlot>((from, to) => client.from('tatami_match_slots').select('*', { count: 'exact' })
            .eq('competition_id', currentScope.competitionId).order('id').range(from, to).abortSignal(abortController.signal), row => validCommandSlot(row, competitionId!)),
          readCommandRows<CommandCategory>((from, to) => client.from('competition_categories').select('id,competition_id,name,comp_type', { count: 'exact' })
            .eq('competition_id', currentScope.competitionId).order('id').range(from, to).abortSignal(abortController.signal), row => validCommandCategory(row, competitionId!)),
          // Counts only: no medical or protest details leave these modules.
          readCommandCount(() => client.from('medical_incidents').select('id', { count: 'exact', head: true })
            .eq('competition_id', currentScope.competitionId).in('incident_status', ['reported', 'medical_notified', 'bracket_advanced']).abortSignal(abortController.signal)),
          readCommandCount(() => client.from('match_protests').select('id', { count: 'exact', head: true })
            .eq('competition_id', currentScope.competitionId).in('protest_status', ['submitted', 'under_review']).abortSignal(abortController.signal)),
        ]);
        if (alive && navigator.onLine && generation === networkGeneration && !abortController.signal.aborted) update({ readWarning: undefined, snapshot: {
          ...currentScope, readStartedAt: inspectCompetitionLocalQueues(currentScope.ownerId, currentScope.competitionId).status === 'clear' ? readStartedAt : undefined, observedAt: new Date().toISOString(), sessions, slots, categories, medicalOpen, protestsOpen,
        } });
      } catch {
        if (alive && generation === networkGeneration && !abortController.signal.aborted) {
          update({ readWarning: 'Lecture interrompue. Dernier relevé conservé ; actualisez avant toute décision.' });
        }
      } finally {
        clearTimeout(deadline);
        if (activeController === abortController) activeController = null;
        inFlight = false;
        update({ refreshing: false });
        if (pending) request();
      }
    }

    // Coalesce bursts of events, avoid overlapping requests and periodically
    // read even when realtime is unavailable or tables have no publication.
    function request() {
      if (!alive || !navigator.onLine) return;
      pending = true;
      if (inFlight || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        pending = false;
        void run();
      }, Math.max(0, 5000 - (Date.now() - lastStarted)));
    }
    function networkChange() {
      networkGeneration++;
      activeController?.abort();
      clearTimeout(timer);
      timer = undefined;
      pending = false;
      const connected = navigator.onLine;
      update({ online: connected, realtime: false, readWarning: connected
        ? 'Reconnexion : nouveau relevé serveur nécessaire.'
        : 'Connexion interrompue : dernier relevé conservé.' });
      if (connected) request();
    }
    function localQueueChanged(event: Event) {
      const detail = (event as CustomEvent<OfflineQueueChangedDetail>).detail;
      if (detail?.ownerId === currentScope.ownerId
        && inspectCompetitionLocalQueues(currentScope.ownerId, currentScope.competitionId).status === 'clear') request();
    }
    requestRef.current = { scope: currentScope, request };
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, localQueueChanged);
    window.addEventListener('online', networkChange);
    window.addEventListener('offline', networkChange);
    const channel = client.channel('command-center-' + ownerId + '-' + competitionId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions', filter: 'competition_id=eq.' + competitionId }, request)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_match_slots', filter: 'competition_id=eq.' + competitionId }, request)
      .subscribe(status => {
        update({ realtime: status === 'SUBSCRIBED' && navigator.onLine });
        if (status === 'SUBSCRIBED') request();
      });
    const interval = setInterval(request, 30000);
    request();
    return () => {
      alive = false;
      activeController?.abort();
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, localQueueChanged);
      window.removeEventListener('online', networkChange);
      window.removeEventListener('offline', networkChange);
      void client.removeChannel(channel);
      if (sameCommandScope(requestRef.current?.scope ?? null, currentScope)) requestRef.current = null;
    };
  }, [ownerId, competitionId]);

  const current = state && sameCommandScope(state.scope, scope) ? state : null;
  return { ...current, snapshot: current?.snapshot ?? null, refreshing: current?.refreshing ?? false,
    online: current?.online ?? true, realtime: current?.realtime ?? false,
    refresh: () => {
      const entry = requestRef.current;
      if (entry && sameCommandScope(entry.scope, scope)) entry.request();
    },
  };
}
