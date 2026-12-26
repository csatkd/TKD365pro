'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useUnsavedWork } from '@/lib/unsavedWorkRegistry';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { QrCode, Search, CheckCircle2, XCircle, AlertTriangle, RefreshCw, ChevronDown, User, Scale, Wifi, WifiOff, Clock, Download, ScanLine, X, Save, Loader2, CloudOff, CloudUpload, CheckCheck } from 'lucide-react';
import { readCompetitionSnapshot, writeCompetitionSnapshot } from '@/lib/competitionOfflineStore';
import { offlineQueueKey, parseAccountOfflineQueue } from '@/lib/offlineQueueIntegrity';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type AttendanceStatus = 'present' | 'absent' | 'disqualified';
type WeighInStatus = 'pending' | 'passed' | 'failed' | 'absent';
type Discipline = 'kyorugi' | 'poomsae' | 'all';
type ActiveTab = 'checkin' | 'weighin' | 'offline';

interface Competition {
  id: string;
  name: string;
  date_start?: string;
  comp_type?: string;
}

interface AthleteEntry {
  id: string;
  discipline: 'kyorugi' | 'poomsae';
  competition_id: string;
  athlete_name: string;
  athlete_license: string;
  club_name: string;
  age_category?: string;
  weight_category?: string;
  belt_grade?: string;
  registration_status: string;
  attendance_status: AttendanceStatus;
  attendance_checked_at?: string;
  serverAttendanceStatus?: string | null;
  serverAttendanceCheckedAt?: string | null;
  // weigh-in data (joined or separate)
  weigh_in_status?: WeighInStatus;
  declared_weight?: number | null;
  measured_weight?: number | null;
  category_confirmed?: boolean;
  weighInRecordExists?: boolean;
  serverWeighIn?: {
    status: string | null;
    measuredWeight: number | null;
    categoryConfirmed: boolean | null;
  };
}

interface KyorugiRegistrationRow {
  id: string;
  competition_id: string;
  athlete_name: string | null;
  athlete_license: string | null;
  club_name: string | null;
  age_category: string | null;
  weight_category: string | null;
  belt_grade: string | null;
  registration_status: string;
  attendance_status: string | null;
  attendance_checked_at: string | null;
}

interface PoomsaeRegistrationRow extends Omit<KyorugiRegistrationRow, 'weight_category'> {}

interface WeighInRow {
  license_no: string;
  weigh_in_status: string | null;
  declared_weight: number | null;
  measured_weight: number | null;
  category_confirmed: boolean | null;
  weigh_in_time?: string | null;
}

type OfflineActionStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict';

interface OfflineAction {
  id: string;
  userId: string;
  type: 'checkin' | 'weighin';
  entryId: string;
  athleteName: string;
  athleteLicense: string;
  competitionId: string;
  payload: Record<string, unknown>;
  timestamp: string;
  status: OfflineActionStatus;
  attempts: number;
  errorMessage?: string;
  base: {
    attendanceStatus?: string | null;
    attendanceCheckedAt?: string | null;
    weighInExists?: boolean;
    weighInStatus?: string | null;
    measuredWeight?: number | null;
    categoryConfirmed?: boolean | null;
  };
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ATTENDANCE_CONFIG: Record<AttendanceStatus, { label: string; color: string; bg: string; border: string }> = {
  present:      { label: 'Présent',     color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-300' },
  absent:       { label: 'Absent',      color: 'text-slate-600',   bg: 'bg-slate-100',   border: 'border-slate-300' },
  disqualified: { label: 'Disqualifié', color: 'text-red-700',     bg: 'bg-red-50',      border: 'border-red-300' },
};

const WEIGHIN_CONFIG: Record<WeighInStatus, { label: string; color: string; bg: string }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50' },
  passed:  { label: 'Validé',     color: 'text-emerald-700', bg: 'bg-emerald-50' },
  failed:  { label: 'Hors cat.', color: 'text-red-700',     bg: 'bg-red-50' },
  absent:  { label: 'Absent',     color: 'text-slate-500',   bg: 'bg-slate-100' },
};

const LEGACY_OFFLINE_KEY = 'tkd365_unified_checkin_offline';

function checkinQueueKey(userId: string): string {
  return offlineQueueKey('checkinActions', userId);
}

function createActionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

class OfflineCheckinConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OfflineCheckinConflictError';
  }
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function UnifiedCheckinPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  // ── Core state ─────────────────────────────────────────────────────────────
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [discipline, setDiscipline] = useState<Discipline>('all');
  const [entries, setEntries] = useState<AthleteEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('checkin');
  const [searchQuery, setSearchQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [snapshotState, setSnapshotState] = useState<{ savedAt: string; stale: boolean } | null>(null);
  const [dataWarning, setDataWarning] = useState('');

  // ── QR state ───────────────────────────────────────────────────────────────
  const [qrMode, setQrMode] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const qrInputRef = useRef<HTMLInputElement>(null);

  // ── Weigh-in modal ─────────────────────────────────────────────────────────
  const [weighModal, setWeighModal] = useState<AthleteEntry | null>(null);
  const [measuredWeight, setMeasuredWeight] = useState('');
  const [weighNotes, setWeighNotes] = useState('');
  const [weighBaseline, setWeighBaseline] = useState<{ entryId: string | null; measuredWeight: string; notes: string }>({
    entryId: null,
    measuredWeight: '',
    notes: '',
  });
  const hasUnsavedWeighIn = Boolean(
    weighModal
    && weighBaseline.entryId === weighModal.id
    && (measuredWeight !== weighBaseline.measuredWeight || weighNotes !== weighBaseline.notes),
  );
  useUnsavedWork('unified-checkin-weigh-in', 'Pesée en cours non enregistrée', hasUnsavedWeighIn);

  const openWeighModal = (entry: AthleteEntry) => {
    const initialWeight = entry.measured_weight?.toString() || '';
    setWeighBaseline({ entryId: entry.id, measuredWeight: initialWeight, notes: '' });
    setWeighModal(entry);
    setMeasuredWeight(initialWeight);
    setWeighNotes('');
  };

  // ── Offline queue ──────────────────────────────────────────────────────────
  const [localQueue, setLocalQueue] = useState<{ owner: string; actions: OfflineAction[] }>({ owner: '', actions: [] });
  const queueOwner = localQueue.owner;
  const offlineQueue = queueOwner === user?.id ? localQueue.actions : [];
  const [hasLegacyOfflineQueue, setHasLegacyOfflineQueue] = useState(false);
  const [queueStorageError, setQueueStorageError] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // ── Stats ──────────────────────────────────────────────────────────────────
  const [stats, setStats] = useState({ total: 0, present: 0, absent: 0, weighPassed: 0, weighPending: 0 });

  // ── Online detection ───────────────────────────────────────────────────────
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  // ── Load this account's offline queue ─────────────────────────────────────
  useEffect(() => {
    if (!user?.id) {
      setLocalQueue({ owner: '', actions: [] });
      setHasLegacyOfflineQueue(false);
      setQueueStorageError(false);
      return;
    }
    let queueFailed = false;
    try {
      const raw = localStorage.getItem(checkinQueueKey(user.id));
      setLocalQueue({ owner: user.id, actions: parseAccountOfflineQueue<OfflineAction>(raw, user.id, 'checkinActions') });
    } catch {
      queueFailed = true;
      setDataWarning('La file locale est illisible; aucune action en attente n’a été supprimée. Les nouvelles actions sont bloquées pour protéger les données.');
      setLocalQueue({ owner: user.id, actions: [] });
    }
    setQueueStorageError(queueFailed);
    try {
      const legacyRaw = localStorage.getItem(LEGACY_OFFLINE_KEY);
      const legacy = legacyRaw ? JSON.parse(legacyRaw) : [];
      setHasLegacyOfflineQueue(Array.isArray(legacy) && legacy.some((item: { synced?: boolean }) => !item.synced));
    } catch {
      setDataWarning('Une ancienne file locale est illisible; elle n’a pas été supprimée.');
    }
  }, [user?.id]);

  const persistQueue = (queue: OfflineAction[]) => {
    if (queueStorageError) throw new Error('La file locale existante est illisible et conservée. Les écritures sont suspendues pour éviter de perdre des actions.');
    if (!user?.id || queueOwner !== user.id || queue.some(action => action.userId !== user.id)) {
      throw new Error('La file locale ne correspond pas au compte connecté.');
    }
    try {
      parseAccountOfflineQueue(localStorage.getItem(checkinQueueKey(user.id)), user.id, 'checkinActions');
    } catch {
      setQueueStorageError(true);
      throw new Error('La file locale existante est illisible et conservée. Les écritures sont suspendues.');
    }
    try {
      const serialized = JSON.stringify(queue);
      parseAccountOfflineQueue(serialized, user.id, 'checkinActions');
      localStorage.setItem(checkinQueueKey(user.id), serialized);
    } catch {
      throw new Error('Le navigateur n’a pas pu enregistrer l’action hors ligne. Libérez de l’espace et réessayez.');
    }
    setLocalQueue({ owner: user.id, actions: queue });
  };

  const queueOfflineAction = (action: OfflineAction): boolean => {
    try {
      persistQueue([...offlineQueue, action]);
      return true;
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Impossible de conserver cette action hors ligne.', 'error');
      return false;
    }
  };

  const adoptLegacyOfflineQueue = () => {
    if (queueStorageError) {
      addToast('La file actuelle est illisible et conservée; impossible d’y rattacher d’anciennes actions.', 'error');
      return;
    }
    if (!user?.id || !window.confirm('Les anciennes actions ne contiennent pas leur état serveur de référence. Les rattacher à ce compte peut les synchroniser seulement si le serveur n’a pas changé; les conflits resteront bloqués. Continuer ?')) return;
    try {
      const raw = localStorage.getItem(LEGACY_OFFLINE_KEY);
      const legacy = raw ? JSON.parse(raw) : [];
      const now = new Date().toISOString();
      const migrated: OfflineAction[] = (Array.isArray(legacy) ? legacy : [])
        .filter((item: { synced?: boolean; type?: string; competitionId?: string; entryId?: string }) =>
          !item.synced && (item.type === 'checkin' || item.type === 'weighin') && item.competitionId && item.entryId,
        )
        .map((item: any) => ({
          id: createActionId(),
          userId: user.id,
          type: item.type,
          entryId: item.entryId,
          athleteName: String(item.athleteName ?? 'Participant'),
          athleteLicense: String(item.athleteLicense ?? ''),
          competitionId: item.competitionId,
          payload: item.payload ?? {},
          timestamp: item.timestamp || now,
          status: 'pending',
          attempts: 0,
          base: {
            attendanceStatus: null,
            attendanceCheckedAt: null,
            weighInExists: false,
            weighInStatus: null,
            measuredWeight: null,
            categoryConfirmed: null,
          },
        }));
      persistQueue([...offlineQueue, ...migrated]);
      localStorage.removeItem(LEGACY_OFFLINE_KEY);
      setHasLegacyOfflineQueue(false);
      addToast(`${migrated.length} ancienne(s) action(s) rattachée(s). Les conflits seront conservés sans écrasement.`, 'success');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Impossible de récupérer l’ancienne file; elle a été conservée.', 'error');
    }
  };

  const persistOptimisticEntries = (updated: AthleteEntry[]) => {
    setEntries(updated);
    computeStats(updated);
    if (user?.id && selectedComp) {
      try {
        const savedAt = writeCompetitionSnapshot(
          user.id,
          'unified-checkin-entries',
          `${selectedComp}:${discipline}`,
          updated,
        );
        setSnapshotState({ savedAt, stale: false });
      } catch (error) {
        setDataWarning(error instanceof Error ? error.message : 'La mise à jour locale ne sera pas disponible après rechargement.');
      }
    }
  };

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      if (!user?.id) return;
      try {
        const { data, error } = await supabase
          .from('competitions')
          .select('id, name, date_start, comp_type')
          .order('date_start', { ascending: false })
          .limit(30);
        if (error) throw error;
        const competitions = data ?? [];
        setCompetitions(competitions);
        if (competitions.length > 0) {
          try { writeCompetitionSnapshot(user.id, 'unified-checkin-competitions', 'all', competitions); }
          catch (error) {
            setDataWarning(error instanceof Error ? error.message : 'La liste des compétitions ne sera pas disponible hors ligne.');
          }
          const savedSelection = readCompetitionSnapshot<string>(user.id, 'unified-checkin-selection', 'active')?.data;
          setSelectedComp(savedSelection && competitions.some((competition: Competition) => competition.id === savedSelection)
            ? savedSelection
            : competitions[0].id);
        }
      } catch {
        const cached = readCompetitionSnapshot<Competition[]>(user.id, 'unified-checkin-competitions', 'all');
        if (cached?.data?.length) {
          setCompetitions(cached.data);
          const savedSelection = readCompetitionSnapshot<string>(user.id, 'unified-checkin-selection', 'active')?.data;
          setSelectedComp(savedSelection && cached.data.some(competition => competition.id === savedSelection)
            ? savedSelection
            : cached.data[0].id);
          setSnapshotState({ savedAt: cached.savedAt, stale: cached.stale });
          setDataWarning(cached.stale ? 'Liste des compétitions en cache depuis plus de 24 h.' : '');
        } else {
          setCompetitions([]);
          setDataWarning('Aucune copie récente des compétitions. Connectez-vous au réseau avant de continuer.');
        }
      }
    };
    fetchComps();
  }, [user?.id]);

  // ── Fetch athlete entries ──────────────────────────────────────────────────
  const fetchEntries = useCallback(async () => {
    if (!selectedComp || !user?.id) return;
    setLoading(true);
    setDataWarning('');
    try {
      const results: AthleteEntry[] = [];
      const issues: string[] = [];

      if (discipline === 'all' || discipline === 'kyorugi') {
        const { data, error } = await supabase
          .from('kyorugi_registrations')
          .select('id, competition_id, athlete_name, athlete_license, club_name, age_category, weight_category, belt_grade, registration_status, attendance_status, attendance_checked_at')
          .eq('competition_id', selectedComp)
          .in('registration_status', ['approved', 'pending'])
          .order('athlete_name');
        if (error) issues.push(`inscriptions Kyorugi: ${error.message}`);
        if (data) {
           results.push(...(data as KyorugiRegistrationRow[]).map(r => ({
            ...r,
             athlete_name: r.athlete_name ?? '',
             athlete_license: r.athlete_license ?? '',
             club_name: r.club_name ?? '',
             age_category: r.age_category ?? undefined,
             weight_category: r.weight_category ?? undefined,
             belt_grade: r.belt_grade ?? undefined,
             attendance_checked_at: r.attendance_checked_at ?? undefined,
              serverAttendanceStatus: r.attendance_status,
              serverAttendanceCheckedAt: r.attendance_checked_at,
            discipline: 'kyorugi' as const,
            attendance_status: (r.attendance_status as AttendanceStatus) || 'absent',
            weigh_in_status: 'pending' as WeighInStatus,
            weighInRecordExists: false,
            serverWeighIn: undefined,
          })));
        }
      }

      if (discipline === 'all' || discipline === 'poomsae') {
        const { data, error } = await supabase
          .from('poomsae_registrations')
          .select('id, competition_id, athlete_name, athlete_license, club_name, age_category, belt_grade, registration_status, attendance_status, attendance_checked_at')
          .eq('competition_id', selectedComp)
          .in('registration_status', ['approved', 'pending'])
          .order('athlete_name');
        if (error) issues.push(`inscriptions Poomsae: ${error.message}`);
        if (data) {
           results.push(...(data as PoomsaeRegistrationRow[]).map(r => ({
            ...r,
             athlete_name: r.athlete_name ?? '',
             athlete_license: r.athlete_license ?? '',
             club_name: r.club_name ?? '',
             age_category: r.age_category ?? undefined,
             belt_grade: r.belt_grade ?? undefined,
             attendance_checked_at: r.attendance_checked_at ?? undefined,
              serverAttendanceStatus: r.attendance_status,
              serverAttendanceCheckedAt: r.attendance_checked_at,
            discipline: 'poomsae' as const,
            attendance_status: (r.attendance_status as AttendanceStatus) || 'absent',
            weigh_in_status: 'pending' as WeighInStatus,
          })));
        }
      }

      // Merge weigh-in data for kyorugi athletes
      const kyorugiLicenses = results.filter(r => r.discipline === 'kyorugi').map(r => r.athlete_license).filter(Boolean);
      if (kyorugiLicenses.length > 0) {
        const { data: wiData, error: wiError } = await supabase
          .from('athlete_weigh_ins')
          .select('license_no, weigh_in_status, declared_weight, measured_weight, category_confirmed, weigh_in_time')
          .eq('competition_id', selectedComp)
          .in('license_no', kyorugiLicenses);
        if (wiError) issues.push(`pesées: ${wiError.message}`);
        if (wiData) {
           const wiRows = wiData as WeighInRow[];
           const wiMap = new Map(wiRows.map(w => [w.license_no, w] as const));
          results.forEach(r => {
            if (r.discipline === 'kyorugi' && wiMap.has(r.athlete_license)) {
              const wi = wiMap.get(r.athlete_license)!;
               r.weighInRecordExists = true;
               r.serverWeighIn = {
                 status: wi.weigh_in_status,
                 measuredWeight: wi.measured_weight,
                 categoryConfirmed: wi.category_confirmed,
               };
              r.weigh_in_status = wi.weigh_in_status as WeighInStatus;
              r.declared_weight = wi.declared_weight;
              r.measured_weight = wi.measured_weight;
              r.category_confirmed = wi.category_confirmed ?? undefined;
            }
          });
        }
      }

      if (issues.length > 0) {
        const cached = readCompetitionSnapshot<AthleteEntry[]>(
          user.id,
          'unified-checkin-entries',
          `${selectedComp}:${discipline}`,
        );
        if (cached) {
          setEntries(cached.data);
          computeStats(cached.data);
          setSnapshotState({ savedAt: cached.savedAt, stale: cached.stale });
          setDataWarning(`Données en cache${cached.stale ? ' anciennes de plus de 24 h' : ''}; le serveur n’a pas confirmé l’actualisation.`);
          return;
        }
        setDataWarning(`Chargement incomplet (${issues.join(' ; ')}). Aucune copie fiable n’est disponible.`);
      }

      setEntries(results);
      computeStats(results);
      if (issues.length === 0) {
        try {
          const savedAt = writeCompetitionSnapshot(
            user.id,
            'unified-checkin-entries',
            `${selectedComp}:${discipline}`,
            results,
          );
          setSnapshotState({ savedAt, stale: false });
        } catch (error) {
          setSnapshotState(null);
          setDataWarning(error instanceof Error ? error.message : 'La liste ne sera pas disponible hors ligne.');
        }
      } else {
        setSnapshotState(null);
      }
    } catch (error) {
      const cached = readCompetitionSnapshot<AthleteEntry[]>(
        user.id,
        'unified-checkin-entries',
        `${selectedComp}:${discipline}`,
      );
      if (cached) {
        setEntries(cached.data);
        computeStats(cached.data);
        setSnapshotState({ savedAt: cached.savedAt, stale: cached.stale });
        setDataWarning(`Mode hors ligne : copie ${cached.stale ? 'ancienne' : 'locale'} chargée. Les changements restent à synchroniser.`);
      } else {
        setEntries([]);
        setSnapshotState(null);
        setDataWarning('Impossible de charger les inscriptions; aucune copie locale exploitable n’est disponible.');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedComp, discipline, user?.id, supabase]);

  useEffect(() => { fetchEntries(); }, [fetchEntries]);

  const computeStats = (data: AthleteEntry[]) => {
    setStats({
      total: data.length,
      present: data.filter(e => e.attendance_status === 'present').length,
      absent: data.filter(e => e.attendance_status === 'absent').length,
      weighPassed: data.filter(e => e.weigh_in_status === 'passed').length,
      weighPending: data.filter(e => e.weigh_in_status === 'pending' && e.discipline === 'kyorugi').length,
    });
  };

  // ── Update attendance status ───────────────────────────────────────────────
  const updateAttendance = async (entry: AthleteEntry, newStatus: AttendanceStatus) => {
    setSubmitting(entry.id);
    const table = entry.discipline === 'kyorugi' ? 'kyorugi_registrations' : 'poomsae_registrations';
    const now = new Date().toISOString();
    const payload = {
      attendance_status: newStatus,
      attendance_checked_at: now,
      attendance_checked_by: user?.id,
    };
    if (!user?.id) {
      addToast('Connectez-vous pour enregistrer le pointage.', 'error');
      setSubmitting(null);
      return;
    }
    const action: OfflineAction = {
      id: createActionId(),
      userId: user.id,
      type: 'checkin',
      entryId: entry.id,
      athleteName: entry.athlete_name,
      athleteLicense: entry.athlete_license,
      competitionId: entry.competition_id,
      payload: { table, ...payload },
      timestamp: now,
      status: 'pending',
      attempts: 0,
      base: {
        attendanceStatus: entry.serverAttendanceStatus ?? null,
        attendanceCheckedAt: entry.serverAttendanceCheckedAt ?? null,
      },
    };
    const applyLocal = () => {
      const updated = entries.map(e => e.id === entry.id
        ? { ...e, attendance_status: newStatus, attendance_checked_at: now }
        : e);
      persistOptimisticEntries(updated);
    };
    if (!online) {
      if (queueOfflineAction(action)) {
        applyLocal();
        addToast(`[Hors ligne] ${entry.athlete_name} — ${ATTENDANCE_CONFIG[newStatus].label} conservé localement.`, 'success');
      }
      setSubmitting(null);
      return;
    }
    try {
      const { error } = await supabase.from(table).update(payload).eq('id', entry.id);
      if (error) throw error;
      const updated = entries.map(e => e.id === entry.id
        ? { ...e, attendance_status: newStatus, attendance_checked_at: now, serverAttendanceStatus: newStatus, serverAttendanceCheckedAt: now }
        : e);
      persistOptimisticEntries(updated);
      addToast(`${entry.athlete_name} — ${ATTENDANCE_CONFIG[newStatus].label}`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : '';
      const networkFailure = !navigator.onLine || ['failed to fetch', 'networkerror', 'network request failed', 'load failed'].some(part => message.includes(part));
      if (networkFailure && queueOfflineAction(action)) {
        applyLocal();
        addToast(`${entry.athlete_name} — pointage conservé en attente de synchronisation.`, 'success');
      } else {
        addToast(error instanceof Error ? `Échec du pointage : ${error.message}` : 'Erreur lors de la mise à jour.', 'error');
      }
    } finally {
      setSubmitting(null);
    }
  };

  // ── Save weigh-in ──────────────────────────────────────────────────────────
  const saveWeighIn = async () => {
    if (!weighModal) return;
    const measured = parseFloat(measuredWeight);
    if (isNaN(measured) || measured <= 0) {
      addToast('Poids mesuré invalide', 'error');
      return;
    }

    const declared = weighModal.declared_weight || 0;
    const diff = Math.abs(measured - declared);
    const status: WeighInStatus = diff <= 0.5 ? 'passed' : 'failed';

    const payload = {
      competition_id: selectedComp,
      athlete_name: weighModal.athlete_name,
      license_no: weighModal.athlete_license,
      club: weighModal.club_name,
      declared_weight: declared || null,
      measured_weight: measured,
      category_name: weighModal.weight_category || '',
      category_confirmed: status === 'passed',
      weigh_in_status: status,
      weigh_in_time: new Date().toISOString(),
      official_name: user?.email || '',
      notes: weighNotes,
    };
    if (!user?.id) {
      addToast('Connectez-vous pour enregistrer la pesée.', 'error');
      return;
    }
    const now = String(payload.weigh_in_time);
    const action: OfflineAction = {
      id: createActionId(),
      userId: user.id,
      type: 'weighin',
      entryId: weighModal.id,
      athleteName: weighModal.athlete_name,
      athleteLicense: weighModal.athlete_license,
      competitionId: selectedComp,
      payload,
      timestamp: now,
      status: 'pending',
      attempts: 0,
      base: {
        weighInExists: Boolean(weighModal.weighInRecordExists),
        weighInStatus: weighModal.serverWeighIn?.status ?? null,
        measuredWeight: weighModal.serverWeighIn?.measuredWeight ?? null,
        categoryConfirmed: weighModal.serverWeighIn?.categoryConfirmed ?? null,
      },
    };
    const applyLocal = () => {
      const updated = entries.map(e => e.id === weighModal.id ? {
        ...e,
        weigh_in_status: status,
        measured_weight: measured,
        category_confirmed: status === 'passed',
      } : e);
      persistOptimisticEntries(updated);
    };
    const closeModal = () => {
      setWeighModal(null);
      setMeasuredWeight('');
      setWeighNotes('');
      setWeighBaseline({ entryId: null, measuredWeight: '', notes: '' });
    };
    if (!online) {
      if (queueOfflineAction(action)) {
        applyLocal();
        addToast(`[Hors ligne] Pesée ${weighModal.athlete_name} — ${WEIGHIN_CONFIG[status].label} conservée localement.`, 'success');
        closeModal();
      }
      return;
    }

    setSubmitting(weighModal.id);
    try {
      // Upsert by license + competition
      const { error } = await supabase.from('athlete_weigh_ins').upsert(payload, { onConflict: 'license_no,competition_id' });
      if (error) throw error;
      const updated = entries.map(e => e.id === weighModal.id ? {
        ...e,
        weigh_in_status: status,
        measured_weight: measured,
        category_confirmed: status === 'passed',
        weighInRecordExists: true,
        serverWeighIn: { status, measuredWeight: measured, categoryConfirmed: status === 'passed' },
      } : e);
      persistOptimisticEntries(updated);
      addToast(`Pesée enregistrée — ${WEIGHIN_CONFIG[status].label}`, 'success');
      closeModal();
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : '';
      const networkFailure = !navigator.onLine || ['failed to fetch', 'networkerror', 'network request failed', 'load failed'].some(part => message.includes(part));
      if (networkFailure && queueOfflineAction(action)) {
        applyLocal();
        addToast(`Pesée de ${weighModal.athlete_name} conservée en attente de synchronisation.`, 'success');
        closeModal();
      } else {
        addToast(error instanceof Error ? `Échec de la pesée : ${error.message}` : 'Erreur lors de l’enregistrement de la pesée.', 'error');
      }
    } finally {
      setSubmitting(null);
    }
  };

  // ── QR scan handler ────────────────────────────────────────────────────────
  const handleQrScan = useCallback((raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    let found: AthleteEntry | undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.id) found = entries.find(e => e.id === parsed.id);
      if (!found && parsed.license) found = entries.find(e => e.athlete_license === parsed.license);
      if (!found && parsed.athlete_license) found = entries.find(e => e.athlete_license === parsed.athlete_license);
    } catch {
      found = entries.find(e =>
        e.athlete_license?.toLowerCase() === trimmed.toLowerCase() ||
        e.athlete_name?.toLowerCase().includes(trimmed.toLowerCase())
      );
    }

    if (found) {
      updateAttendance(found, 'present');
      setSearchQuery(found.athlete_name);
      addToast(`✓ QR — ${found.athlete_name} marqué Présent`, 'success');
    } else {
      addToast(`QR non reconnu : "${trimmed}"`, 'error');
    }
    setQrInput('');
  }, [entries]);

  const handleQrKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleQrScan(qrInput);
  };

  // ── Offline sync ───────────────────────────────────────────────────────────
  const syncOfflineQueue = async () => {
    if (!online || !user?.id || queueOwner !== user.id || queueStorageError || offlineQueue.every(a => a.status !== 'pending' && a.status !== 'failed')) return;
    setSyncing(true);
    let updated = [...offlineQueue];
    let successCount = 0;
    let conflictCount = 0;

    const same = (left: unknown, right: unknown) =>
      (left == null && right == null) || String(left) === String(right);
    const filterExpected = (query: any, field: string, value: unknown) =>
      value == null ? query.is(field, null) : query.eq(field, value);

    const syncCheckin = async (action: OfflineAction) => {
      const { table, ...payload } = action.payload as { table: string; [key: string]: unknown };
      const { data: current, error: readError } = await supabase
        .from(table)
        .select('id, attendance_status, attendance_checked_at')
        .eq('id', action.entryId)
        .maybeSingle();
      if (readError) throw readError;
      if (!current) throw new OfflineCheckinConflictError('Cette inscription n’existe plus. Le pointage local est conservé.');
      if (current.attendance_status === payload.attendance_status) return;
      if (
        !same(current.attendance_status, action.base.attendanceStatus)
        || !same(current.attendance_checked_at, action.base.attendanceCheckedAt)
      ) {
        throw new OfflineCheckinConflictError('Le pointage a changé sur le serveur. Le statut local reste conservé pour vérification.');
      }

      let update = supabase.from(table).update(payload).eq('id', action.entryId);
      update = filterExpected(update, 'attendance_status', current.attendance_status);
      update = filterExpected(update, 'attendance_checked_at', current.attendance_checked_at);
      const { data, error } = await update.select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new OfflineCheckinConflictError('Le pointage a changé pendant la synchronisation. Le statut local reste conservé.');
    };

    const syncWeighIn = async (action: OfflineAction) => {
      const { data: current, error: readError } = await supabase
        .from('athlete_weigh_ins')
        .select('license_no, weigh_in_status, measured_weight, category_confirmed')
        .eq('competition_id', action.competitionId)
        .eq('license_no', action.athleteLicense)
        .maybeSingle();
      if (readError) throw readError;
      const payload = action.payload as Record<string, unknown>;
      const targetMatches = current
        && same(current.weigh_in_status, payload.weigh_in_status)
        && same(current.measured_weight, payload.measured_weight)
        && same(current.category_confirmed, payload.category_confirmed);
      if (targetMatches) return;

      const baseMatches = action.base.weighInExists
        ? current
          && same(current.weigh_in_status, action.base.weighInStatus)
          && same(current.measured_weight, action.base.measuredWeight)
          && same(current.category_confirmed, action.base.categoryConfirmed)
        : !current;
      if (!baseMatches) {
        throw new OfflineCheckinConflictError('La pesée a changé sur le serveur. La pesée locale reste conservée pour vérification.');
      }

      if (!current) {
        const { error } = await supabase.from('athlete_weigh_ins').insert(payload);
        if (error) {
          const { data: afterError, error: verifyError } = await supabase
            .from('athlete_weigh_ins')
            .select('license_no, weigh_in_status, measured_weight, category_confirmed')
            .eq('competition_id', action.competitionId)
            .eq('license_no', action.athleteLicense)
            .maybeSingle();
          if (verifyError) throw verifyError;
          if (
            afterError
            && same(afterError.weigh_in_status, payload.weigh_in_status)
            && same(afterError.measured_weight, payload.measured_weight)
            && same(afterError.category_confirmed, payload.category_confirmed)
          ) return;
          throw new OfflineCheckinConflictError(`La pesée n’a pas été créée sans conflit : ${error.message}`);
        }
        return;
      }

      let update = supabase
        .from('athlete_weigh_ins')
        .update(payload)
        .eq('competition_id', action.competitionId)
        .eq('license_no', action.athleteLicense);
      update = filterExpected(update, 'weigh_in_status', current.weigh_in_status);
      update = filterExpected(update, 'measured_weight', current.measured_weight);
      update = filterExpected(update, 'category_confirmed', current.category_confirmed);
      const { data, error } = await update.select('license_no').maybeSingle();
      if (error) throw error;
      if (!data) throw new OfflineCheckinConflictError('La pesée a changé pendant la synchronisation. La version locale reste conservée.');
    };

    try {
      for (const action of offlineQueue) {
        if (action.status !== 'pending' && action.status !== 'failed') continue;
        updated = updated.map(item => item.id === action.id
          ? { ...item, status: 'syncing', attempts: item.attempts + 1, errorMessage: undefined }
          : item);
        persistQueue(updated);
        try {
          if (action.type === 'checkin') await syncCheckin(action);
          else await syncWeighIn(action);
          updated = updated.map(item => item.id === action.id
            ? { ...item, status: 'synced', errorMessage: undefined }
            : item);
          successCount += 1;
        } catch (error) {
          const conflict = error instanceof OfflineCheckinConflictError;
          const message = error instanceof Error ? error.message : 'Échec de synchronisation.';
          updated = updated.map(item => item.id === action.id
            ? { ...item, status: conflict ? 'conflict' : 'failed', errorMessage: message }
            : item);
          if (conflict) conflictCount += 1;
          if (!navigator.onLine) break;
        }
        persistQueue(updated);
      }
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Impossible de mettre à jour la file de synchronisation.', 'error');
    } finally {
      setSyncing(false);
    }

    if (successCount > 0) {
      addToast(`${successCount} action(s) synchronisée(s)`, 'success');
      await fetchEntries();
    }
    if (conflictCount > 0) {
      addToast(`${conflictCount} conflit(s) conservé(s) pour vérification; rien n’a été écrasé.`, 'error');
    }
  };

  // Auto-sync when coming back online
  useEffect(() => {
    if (online && user?.id && queueOwner === user.id && !queueStorageError && offlineQueue.some(a => a.status === 'pending' || a.status === 'failed')) {
      syncOfflineQueue();
    }
    // Length changes catch newly queued actions without retrying the same failed row on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, user?.id, queueOwner, queueStorageError, offlineQueue.length]);

  // ── Filtered entries ───────────────────────────────────────────────────────
  const filtered = entries.filter(e => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.athlete_name?.toLowerCase().includes(q) ||
      e.athlete_license?.toLowerCase().includes(q) ||
      e.club_name?.toLowerCase().includes(q)
    );
  });

  const pendingSync = offlineQueue.filter(a => a.status !== 'synced').length;
  const retryableSync = offlineQueue.some(a => a.status === 'pending' || a.status === 'failed');

  // ── Export CSV ─────────────────────────────────────────────────────────────
  const exportCSV = () => {
    const rows = [
      ['Nom', 'Licence', 'Club', 'Discipline', 'Catégorie', 'Présence', 'Pesée', 'Poids mesuré'],
      ...filtered.map(e => [
        e.athlete_name,
        e.athlete_license,
        e.club_name,
        e.discipline,
        e.weight_category || e.age_category || '',
        ATTENDANCE_CONFIG[e.attendance_status].label,
        e.weigh_in_status ? WEIGHIN_CONFIG[e.weigh_in_status].label : '',
        e.measured_weight?.toString() || '',
      ]),
    ];
    const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `checkin_${selectedComp}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 size={28} className="animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-secondary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-secondary-500/20 border border-secondary-500/30">
                  <ScanLine size={20} className="text-secondary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Check-in Unifié — Jour J</h1>
              </div>
              <p className="text-navy-300 text-sm">Scan QR · Validation du poids · Synchronisation offline — toutes compétitions</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {/* Online indicator */}
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-600 ${online ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'}`}>
                {online ? <Wifi size={12} /> : <WifiOff size={12} />}
                {online ? 'En ligne' : 'Hors ligne'}
              </span>
              {/* Pending sync badge */}
              {pendingSync > 0 && (
                <button onClick={syncOfflineQueue} disabled={!online || syncing || !retryableSync}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-600 bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 transition-all disabled:opacity-50">
                  {syncing ? <Loader2 size={12} className="animate-spin" /> : <CloudUpload size={12} />}
                  {pendingSync} en attente
                </button>
              )}
              {/* Competition selector */}
              <div className="relative">
                <select value={selectedComp} onChange={e => {
                  const next = e.target.value;
                  setSelectedComp(next);
                  if (user?.id && next) {
                    try { writeCompetitionSnapshot(user.id, 'unified-checkin-selection', 'active', next); }
                    catch (error) { setDataWarning(error instanceof Error ? error.message : 'La sélection ne sera pas conservée hors ligne.'); }
                  }
                }}
                  className="appearance-none pl-3 pr-8 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[220px]">
                  <option value="" className="text-navy-800 bg-white">— Compétition —</option>
                  {competitions.map(c => (
                    <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-3 text-white/60 pointer-events-none" />
              </div>
              <button onClick={exportCSV}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-5">

        {(snapshotState || dataWarning || !online) && (
          <div className={`rounded-xl border px-4 py-3 text-sm ${dataWarning || snapshotState?.stale || !online ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            <div className="flex items-start gap-2">
              {!online ? <WifiOff size={16} className="mt-0.5 shrink-0" /> : snapshotState?.stale || dataWarning ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" />}
              <div>
                <p className="font-semibold">
                  {!online ? 'Mode hors ligne' : snapshotState?.stale ? 'Copie locale ancienne' : snapshotState ? 'Copie locale prête' : 'Données non confirmées'}
                </p>
                {snapshotState && <p className="text-xs mt-0.5">Dernière copie : {new Date(snapshotState.savedAt).toLocaleString('fr-FR')}.</p>}
                {dataWarning && <p className="text-xs mt-0.5">{dataWarning}</p>}
                {!online && !snapshotState && <p className="text-xs mt-0.5">Aucune copie récente n’est disponible pour cette compétition.</p>}
              </div>
            </div>
          </div>
        )}

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total inscrits', value: stats.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'Présents', value: stats.present, color: 'text-emerald-700', bg: 'bg-emerald-50' },
            { label: 'Absents', value: stats.absent, color: 'text-slate-600', bg: 'bg-slate-100' },
            { label: 'Pesées validées', value: stats.weighPassed, color: 'text-blue-700', bg: 'bg-blue-50' },
            { label: 'Pesées en attente', value: stats.weighPending, color: 'text-amber-700', bg: 'bg-amber-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-4 text-center`}>
              <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
              <div className="text-xs text-navy-500 mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white rounded-2xl border border-navy-100 p-1 w-fit">
          {([
            { key: 'checkin', label: 'Check-in & Présences', icon: CheckCheck },
            { key: 'weighin', label: 'Pesées', icon: Scale },
            { key: 'offline', label: `File offline${pendingSync > 0 ? ` (${pendingSync})` : ''}`, icon: CloudOff },
          ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map(tab => (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all ${activeTab === tab.key ? 'bg-primary-600 text-white shadow-sm' : 'text-navy-600 hover:bg-navy-50'}`}>
              <tab.icon size={15} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Filters bar ── */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4">
          <div className="flex flex-wrap gap-3">
            {/* Discipline */}
            <div className="relative">
              <select value={discipline} onChange={e => setDiscipline(e.target.value as Discipline)}
                className="appearance-none border border-navy-200 rounded-xl px-3 py-2.5 pr-8 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300">
                <option value="all">Toutes disciplines</option>
                <option value="kyorugi">Kyorugi</option>
                <option value="poomsae">Poomsae</option>
              </select>
              <ChevronDown size={13} className="absolute right-2.5 top-3 text-navy-400 pointer-events-none" />
            </div>

            {/* Search */}
            <div className="relative flex-1 min-w-[220px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                placeholder="Rechercher par nom, licence, club…"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>

            {/* Refresh */}
            <button onClick={fetchEntries} disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2.5 border border-navy-200 rounded-xl text-sm text-navy-600 hover:bg-navy-50 transition-colors disabled:opacity-50">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── QR Scanner Panel ── */}
        <div className={`rounded-2xl border-2 transition-all ${qrMode ? 'border-primary-400 bg-primary-50' : 'border-dashed border-navy-200 bg-white'}`}>
          <button onClick={() => { setQrMode(v => !v); setTimeout(() => qrInputRef.current?.focus(), 100); }}
            className="w-full flex items-center justify-between px-5 py-3.5 text-sm font-600 text-navy-700">
            <span className="flex items-center gap-2">
              <QrCode size={18} className={qrMode ? 'text-primary-600' : 'text-navy-400'} />
              {qrMode ? 'Mode Scan QR actif — Scannez ou saisissez le code' : 'Activer le scan QR'}
            </span>
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-600 ${qrMode ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'}`}>
              {qrMode ? 'Actif' : 'Inactif'}
            </span>
          </button>
          {qrMode && (
            <div className="px-5 pb-5">
              <input ref={qrInputRef} type="text" value={qrInput}
                onChange={e => setQrInput(e.target.value)}
                onKeyDown={handleQrKeyDown}
                placeholder="Pointez le scanner QR ici ou saisissez la licence athlète + Entrée"
                className="w-full border border-primary-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 bg-white"
                autoFocus />
              <p className="text-xs text-primary-600 mt-2">
                Le scan marque automatiquement l'athlète comme <strong>Présent</strong>. Formats acceptés : licence, JSON QR, ou nom.
              </p>
            </div>
          )}
        </div>

        {/* ── CHECK-IN TAB ── */}
        {activeTab === 'checkin' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-16 text-navy-400">
                <Loader2 size={22} className="animate-spin mr-2" /> Chargement…
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                <User size={32} className="mb-2 opacity-40" />
                <p className="text-sm">{selectedComp ? 'Aucun athlète trouvé' : 'Sélectionnez une compétition'}</p>
              </div>
            ) : (
              <>
                {/* Table header */}
                <div className="grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-3 px-5 py-3 bg-navy-50 text-xs font-700 text-navy-500 uppercase tracking-wide border-b border-navy-100">
                  <span>Athlète</span>
                  <span>Catégorie</span>
                  <span>Discipline</span>
                  <span>Statut présence</span>
                  <span className="text-right">Actions</span>
                </div>
                <div className="divide-y divide-navy-50">
                  {filtered.map(entry => {
                    const cfg = ATTENDANCE_CONFIG[entry.attendance_status];
                    const isBusy = submitting === entry.id;
                    return (
                      <div key={entry.id} className="grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-3 px-5 py-3.5 items-center hover:bg-navy-50/50 transition-colors">
                        {/* Athlete */}
                        <div className="min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{entry.athlete_name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-xs text-navy-400 font-500">{entry.athlete_license}</span>
                            {entry.club_name && <span className="text-xs text-navy-400 truncate">· {entry.club_name}</span>}
                          </div>
                        </div>
                        {/* Category */}
                        <div className="text-xs text-navy-600">
                          {entry.weight_category || entry.age_category || '—'}
                        </div>
                        {/* Discipline */}
                        <div>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${entry.discipline === 'kyorugi' ? 'bg-orange-100 text-orange-700' : 'bg-violet-100 text-violet-700'}`}>
                            {entry.discipline === 'kyorugi' ? 'Kyorugi' : 'Poomsae'}
                          </span>
                        </div>
                        {/* Status */}
                        <div>
                          <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-600 border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                            {entry.attendance_status === 'present' && <CheckCircle2 size={11} />}
                            {entry.attendance_status === 'absent' && <Clock size={11} />}
                            {entry.attendance_status === 'disqualified' && <AlertTriangle size={11} />}
                            {cfg.label}
                          </span>
                        </div>
                        {/* Actions */}
                        <div className="flex items-center gap-1 justify-end">
                          {isBusy ? (
                            <Loader2 size={16} className="animate-spin text-navy-400" />
                          ) : (
                            <>
                              <button onClick={() => updateAttendance(entry, 'present')}
                                title="Marquer Présent"
                                className={`p-1.5 rounded-lg transition-colors ${entry.attendance_status === 'present' ? 'bg-emerald-100 text-emerald-700' : 'hover:bg-emerald-50 text-navy-400 hover:text-emerald-600'}`}>
                                <CheckCircle2 size={16} />
                              </button>
                              <button onClick={() => updateAttendance(entry, 'absent')}
                                title="Marquer Absent"
                                className={`p-1.5 rounded-lg transition-colors ${entry.attendance_status === 'absent' ? 'bg-slate-200 text-slate-700' : 'hover:bg-slate-100 text-navy-400 hover:text-slate-600'}`}>
                                <XCircle size={16} />
                              </button>
                              <button onClick={() => updateAttendance(entry, 'disqualified')}
                                title="Disqualifier"
                                className={`p-1.5 rounded-lg transition-colors ${entry.attendance_status === 'disqualified' ? 'bg-red-100 text-red-700' : 'hover:bg-red-50 text-navy-400 hover:text-red-600'}`}>
                                <AlertTriangle size={16} />
                              </button>
                              {entry.discipline === 'kyorugi' && (
                                <button onClick={() => openWeighModal(entry)}
                                  title="Pesée"
                                  className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors">
                                  <Scale size={16} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── WEIGH-IN TAB ── */}
        {activeTab === 'weighin' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-16 text-navy-400">
                <Loader2 size={22} className="animate-spin mr-2" /> Chargement…
              </div>
            ) : (
              <>
                <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-3 px-5 py-3 bg-navy-50 text-xs font-700 text-navy-500 uppercase tracking-wide border-b border-navy-100">
                  <span>Athlète</span>
                  <span>Catégorie poids</span>
                  <span>Poids déclaré</span>
                  <span>Poids mesuré</span>
                  <span>Statut pesée</span>
                  <span className="text-right">Action</span>
                </div>
                <div className="divide-y divide-navy-50">
                  {filtered.filter(e => e.discipline === 'kyorugi').length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                      <Scale size={32} className="mb-2 opacity-40" />
                      <p className="text-sm">Aucun athlète Kyorugi trouvé</p>
                    </div>
                  ) : filtered.filter(e => e.discipline === 'kyorugi').map(entry => {
                    const wiCfg = WEIGHIN_CONFIG[entry.weigh_in_status || 'pending'];
                    return (
                      <div key={entry.id} className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-3 px-5 py-3.5 items-center hover:bg-navy-50/50 transition-colors">
                        <div className="min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{entry.athlete_name}</p>
                          <p className="text-xs text-navy-400">{entry.athlete_license}</p>
                        </div>
                        <div className="text-xs text-navy-600">{entry.weight_category || '—'}</div>
                        <div className="text-xs text-navy-600">{entry.declared_weight ? `${entry.declared_weight} kg` : '—'}</div>
                        <div className="text-xs text-navy-600">{entry.measured_weight ? `${entry.measured_weight} kg` : '—'}</div>
                        <div>
                          <span className={`text-xs px-2.5 py-1 rounded-full font-600 ${wiCfg.bg} ${wiCfg.color}`}>
                            {wiCfg.label}
                          </span>
                        </div>
                        <div className="flex justify-end">
                          <button onClick={() => openWeighModal(entry)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors border border-blue-200">
                            <Scale size={13} /> Peser
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── OFFLINE TAB ── */}
        {activeTab === 'offline' && (
          <div className="space-y-4">
            {hasLegacyOfflineQueue && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
                <p className="text-xs">Une ancienne file de pointage n’est pas liée à un compte. Elle ne sera pas envoyée sans votre confirmation.</p>
                <button onClick={adoptLegacyOfflineQueue} className="rounded-lg border border-amber-400 bg-white px-3 py-2 text-xs font-bold">
                  Rattacher à mon compte
                </button>
              </div>
            )}
            <div className="bg-white rounded-2xl border border-navy-100 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-700 text-navy-800">File de synchronisation offline</h3>
                  <p className="text-xs text-navy-500 mt-0.5">{pendingSync} action(s) non résolue(s) · {offlineQueue.filter(a => a.status === 'synced').length} synchronisée(s) · {offlineQueue.filter(a => a.status === 'conflict').length} conflit(s)</p>
                </div>
                <button onClick={syncOfflineQueue} disabled={!online || syncing || !retryableSync}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all disabled:opacity-40">
                  {syncing ? <Loader2 size={14} className="animate-spin" /> : <CloudUpload size={14} />}
                  Synchroniser maintenant
                </button>
              </div>

              {offlineQueue.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-navy-400">
                  <CheckCheck size={28} className="mb-2 opacity-40" />
                  <p className="text-sm">Aucune action en attente</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {offlineQueue.map(action => (
                    <div key={action.id} className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${action.status === 'synced' ? 'bg-emerald-50 border-emerald-200' : action.status === 'conflict' ? 'bg-red-50 border-red-200' : action.status === 'failed' ? 'bg-orange-50 border-orange-200' : 'bg-amber-50 border-amber-200'}`}>
                      <div className="flex items-center gap-3">
                        {action.type === 'checkin' ? <CheckCircle2 size={16} className={action.status === 'synced' ? 'text-emerald-600' : action.status === 'conflict' || action.status === 'failed' ? 'text-red-600' : 'text-amber-600'} /> : <Scale size={16} className={action.status === 'synced' ? 'text-emerald-600' : action.status === 'conflict' || action.status === 'failed' ? 'text-red-600' : 'text-amber-600'} />}
                        <div>
                          <p className="text-sm font-600 text-navy-800">{action.athleteName}</p>
                          <p className="text-xs text-navy-500">{action.type === 'checkin' ? 'Check-in' : 'Pesée'} · {action.athleteLicense} · {new Date(action.timestamp).toLocaleString('fr-FR')}</p>
                          {action.errorMessage && <p className="mt-1 text-xs text-red-700">{action.errorMessage}</p>}
                        </div>
                      </div>
                      <span className={`shrink-0 text-xs px-2.5 py-1 rounded-full font-600 ${action.status === 'synced' ? 'bg-emerald-100 text-emerald-700' : action.status === 'conflict' ? 'bg-red-100 text-red-700' : action.status === 'failed' ? 'bg-orange-100 text-orange-700' : action.status === 'syncing' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                        {action.status === 'synced' ? 'Synchronisé' : action.status === 'conflict' ? 'Conflit' : action.status === 'failed' ? 'Échec — réessayer' : action.status === 'syncing' ? 'Synchronisation' : 'En attente'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {offlineQueue.some(a => a.status === 'synced') && (
                <button onClick={() => {
                  try { persistQueue(offlineQueue.filter(a => a.status !== 'synced')); }
                  catch (error) { addToast(error instanceof Error ? error.message : 'Impossible de modifier la file locale.', 'error'); }
                }}
                  className="mt-3 text-xs text-navy-400 hover:text-navy-600 transition-colors">
                  Effacer les actions synchronisées
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Weigh-in Modal ── */}
      {weighModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-blue-100">
                  <Scale size={18} className="text-blue-600" />
                </div>
                <div>
                  <h3 className="text-sm font-700 text-navy-800">Enregistrer la pesée</h3>
                  <p className="text-xs text-navy-500">{weighModal.athlete_name}</p>
                </div>
              </div>
              <button onClick={() => setWeighModal(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              {/* Athlete info */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-navy-50 rounded-xl p-3">
                  <p className="text-navy-400 mb-0.5">Licence</p>
                  <p className="font-600 text-navy-700">{weighModal.athlete_license}</p>
                </div>
                <div className="bg-navy-50 rounded-xl p-3">
                  <p className="text-navy-400 mb-0.5">Catégorie</p>
                  <p className="font-600 text-navy-700">{weighModal.weight_category || '—'}</p>
                </div>
                <div className="bg-navy-50 rounded-xl p-3">
                  <p className="text-navy-400 mb-0.5">Club</p>
                  <p className="font-600 text-navy-700 truncate">{weighModal.club_name || '—'}</p>
                </div>
                <div className="bg-navy-50 rounded-xl p-3">
                  <p className="text-navy-400 mb-0.5">Poids déclaré</p>
                  <p className="font-600 text-navy-700">{weighModal.declared_weight ? `${weighModal.declared_weight} kg` : '—'}</p>
                </div>
              </div>

              {/* Measured weight input */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Poids mesuré (kg) *</label>
                <input type="number" step="0.1" min="0" max="200"
                  value={measuredWeight} onChange={e => setMeasuredWeight(e.target.value)}
                  placeholder="Ex: 67.3"
                  className="w-full px-4 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 text-center text-lg font-700" />
                {measuredWeight && weighModal.declared_weight && (
                  <p className={`text-xs mt-1.5 font-600 ${Math.abs(parseFloat(measuredWeight) - weighModal.declared_weight) <= 0.5 ? 'text-emerald-600' : 'text-red-600'}`}>
                    Écart : {(parseFloat(measuredWeight) - weighModal.declared_weight).toFixed(1)} kg
                    {Math.abs(parseFloat(measuredWeight) - weighModal.declared_weight) <= 0.5 ? ' ✓ Dans la tolérance' : ' ✗ Hors catégorie'}
                  </p>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Notes (optionnel)</label>
                <textarea value={weighNotes} onChange={e => setWeighNotes(e.target.value)}
                  rows={2} placeholder="Observations, remarques…"
                  className="w-full px-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
              </div>
            </div>
            <div className="flex gap-3 px-6 pb-5">
              <button onClick={() => setWeighModal(null)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button onClick={saveWeighIn} disabled={!measuredWeight || submitting === weighModal.id}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all disabled:opacity-50">
                {submitting === weighModal.id ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
