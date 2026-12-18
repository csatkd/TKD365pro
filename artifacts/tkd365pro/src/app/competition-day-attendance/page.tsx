'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Search, CheckCircle2, XCircle, AlertTriangle, RefreshCw, ChevronDown, User, Tag, Building2, Scale, Shield, ScanLine, Wifi, WifiOff } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { getLastCompetitionForUser, readCompetitionSnapshot, setLastCompetitionForUser, writeCompetitionSnapshot } from '@/lib/competitionOfflineStore';

// ─── Types ────────────────────────────────────────────────────────────────────

type AttendanceStatus = 'present' | 'absent' | 'disqualified';
type Discipline = 'kyorugi' | 'poomsae';

interface Competition {
  id: string;
  name: string;
  date_start?: string;
}

interface AthleteEntry {
  id: string;
  discipline: Discipline;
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
  poomsae_pattern?: string;
}

const STATUS_CONFIG: Record<AttendanceStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  present:      { label: 'Présent',       color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-300', icon: <CheckCircle2 size={15} /> },
  absent:       { label: 'Absent',        color: 'text-slate-600',   bg: 'bg-slate-50',    border: 'border-slate-300',   icon: <XCircle size={15} /> },
  disqualified: { label: 'Disqualifié',   color: 'text-red-700',     bg: 'bg-red-50',      border: 'border-red-300',     icon: <AlertTriangle size={15} /> },
};

const applyDisciplineFilter = (rows: AthleteEntry[], filter: Discipline | 'all') =>
  filter === 'all' ? rows : rows.filter(row => row.discipline === filter);

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CompetitionDayAttendancePage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'staff']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  // ── State ──────────────────────────────────────────────────────────────────
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [discipline, setDiscipline] = useState<Discipline | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [entries, setEntries] = useState<AthleteEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [qrInput, setQrInput] = useState('');
  const [qrMode, setQrMode] = useState(false);
  const [online, setOnline] = useState(true);
  const [snapshotInfo, setSnapshotInfo] = useState<{ savedAt: string; stale: boolean } | null>(null);
  const [dataWarning, setDataWarning] = useState('');
  const [stats, setStats] = useState({ total: 0, present: 0, absent: 0, disqualified: 0 });
  const qrInputRef = useRef<HTMLInputElement>(null);

  // ── Online status ──────────────────────────────────────────────────────────
  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
  }, []);

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const fetchCompetitions = async () => {
      if (!user?.id) return;
      try {
        const { data, error } = await supabase
          .from('competitions')
          .select('id, name, date_start')
          .order('date_start', { ascending: false })
          .limit(20);
        if (error) throw error;
        const list = (data ?? []) as Competition[];
        setCompetitions(list);
        try { writeCompetitionSnapshot(user.id, 'competition-attendance-list', 'all', list); } catch {}
        const preferred = getLastCompetitionForUser(user.id);
        setSelectedCompetition(list.find(item => item.id === preferred)?.id ?? list[0]?.id ?? '');
      } catch {
        const cached = readCompetitionSnapshot<Competition[]>(user.id, 'competition-attendance-list', 'all')
          ?? readCompetitionSnapshot<Competition[]>(user.id, 'competition-day-list', 'all')
          ?? readCompetitionSnapshot<Competition[]>(user.id, 'unified-checkin-competitions', 'all');
        if (cached?.data?.length) {
          setCompetitions(cached.data);
          const preferred = getLastCompetitionForUser(user.id);
          setSelectedCompetition(cached.data.find(item => item.id === preferred)?.id ?? cached.data[0].id);
          setSnapshotInfo({ savedAt: cached.savedAt, stale: cached.stale });
          setDataWarning(`Liste locale${cached.stale ? ' ancienne de plus de 24 h' : ''}.`);
        } else {
          setCompetitions([]);
          setDataWarning('Aucune copie locale des compétitions.');
        }
      }
    };
    void fetchCompetitions();
  }, [user?.id]);

  // ── Fetch entries ──────────────────────────────────────────────────────────
  const fetchEntries = useCallback(async () => {
    if (!selectedCompetition || !user?.id) return;
    setLoading(true);
    setDataWarning('');
    try {
      const results: AthleteEntry[] = [];
      const issues: string[] = [];

      if (discipline === 'all' || discipline === 'kyorugi') {
        const { data, error } = await supabase
          .from('kyorugi_registrations')
          .select('id, competition_id, athlete_name, athlete_license, club_name, age_category, weight_category, belt_grade, registration_status, attendance_status, attendance_checked_at')
          .eq('competition_id', selectedCompetition)
          .in('registration_status', ['approved', 'pending'])
          .order('athlete_name');
        if (error) issues.push(error.message);
        if (data) {
          results.push(...data.map(r => ({
            ...r,
            discipline: 'kyorugi' as Discipline,
            attendance_status: (r.attendance_status as AttendanceStatus) || 'absent',
          })));
        }
      }

      if (discipline === 'all' || discipline === 'poomsae') {
        const { data, error } = await supabase
          .from('poomsae_registrations')
          .select('id, competition_id, athlete_name, athlete_license, club_name, age_category, belt_grade, registration_status, attendance_status, attendance_checked_at, poomsae_pattern')
          .eq('competition_id', selectedCompetition)
          .in('registration_status', ['approved', 'pending'])
          .order('athlete_name');
        if (error) issues.push(error.message);
        if (data) {
          results.push(...data.map(r => ({
            ...r,
            discipline: 'poomsae' as Discipline,
            attendance_status: (r.attendance_status as AttendanceStatus) || 'absent',
          })));
        }
      }

      if (issues.length > 0) {
        const cached = readCompetitionSnapshot<AthleteEntry[]>(
          user.id,
          'competition-attendance-entries',
          `${selectedCompetition}:${discipline}`,
        ) ?? readCompetitionSnapshot<AthleteEntry[]>(
          user.id,
          'unified-checkin-entries',
          `${selectedCompetition}:${discipline}`,
        ) ?? readCompetitionSnapshot<AthleteEntry[]>(
          user.id,
          'unified-checkin-entries',
          `${selectedCompetition}:all`,
        );
        if (cached) {
          const cachedEntries = applyDisciplineFilter(cached.data, discipline);
          setEntries(cachedEntries);
          computeStats(cachedEntries);
          setSnapshotInfo({ savedAt: cached.savedAt, stale: cached.stale });
          setDataWarning(`Inscriptions en cache${cached.stale ? ' anciennes de plus de 24 h' : ''}; le serveur n’a pas confirmé l’actualisation.`);
          return;
        }
        setDataWarning(`Chargement incomplet : ${issues.join(' ; ')}. Aucune copie locale fiable.`);
      }
      setEntries(results);
      computeStats(results);
      if (issues.length === 0) {
        try {
          const savedAt = writeCompetitionSnapshot(user.id, 'competition-attendance-entries', `${selectedCompetition}:${discipline}`, results);
          setSnapshotInfo({ savedAt, stale: false });
        } catch (error) {
          setSnapshotInfo(null);
          setDataWarning(error instanceof Error ? error.message : 'Les inscriptions ne seront pas disponibles hors ligne.');
        }
      }
    } catch {
      const cached = readCompetitionSnapshot<AthleteEntry[]>(
        user.id,
        'competition-attendance-entries',
        `${selectedCompetition}:${discipline}`,
      ) ?? readCompetitionSnapshot<AthleteEntry[]>(
        user.id,
        'unified-checkin-entries',
        `${selectedCompetition}:${discipline}`,
      ) ?? readCompetitionSnapshot<AthleteEntry[]>(
        user.id,
        'unified-checkin-entries',
        `${selectedCompetition}:all`,
      );
      if (cached) {
        const cachedEntries = applyDisciplineFilter(cached.data, discipline);
        setEntries(cachedEntries);
        computeStats(cachedEntries);
        setSnapshotInfo({ savedAt: cached.savedAt, stale: cached.stale });
        setDataWarning(`Mode hors ligne : inscriptions chargées depuis une copie ${cached.stale ? 'ancienne' : 'locale'}.`);
      } else {
        setEntries([]);
        setSnapshotInfo(null);
        setDataWarning('Aucune copie locale des inscriptions n’est disponible.');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCompetition, discipline, user?.id, supabase]);

  useEffect(() => { fetchEntries(); }, [fetchEntries]);

  const computeStats = (data: AthleteEntry[]) => {
    setStats({
      total: data.length,
      present: data.filter(e => e.attendance_status === 'present').length,
      absent: data.filter(e => e.attendance_status === 'absent').length,
      disqualified: data.filter(e => e.attendance_status === 'disqualified').length,
    });
  };

  // ── Update status ──────────────────────────────────────────────────────────
  const updateStatus = async (entry: AthleteEntry, newStatus: AttendanceStatus) => {
    if (!online) {
      addToast('Ce pointage en lecture seule doit être saisi dans Check-in Unifié pour être conservé hors ligne.', 'error');
      return;
    }
    setSubmitting(entry.id);
    try {
      const table = entry.discipline === 'kyorugi' ? 'kyorugi_registrations' : 'poomsae_registrations';
      const { error } = await supabase
        .from(table)
        .update({
          attendance_status: newStatus,
          attendance_checked_at: new Date().toISOString(),
          attendance_checked_by: user?.id,
        })
        .eq('id', entry.id);

      if (error) throw error;

      const updated = entries.map(e => e.id === entry.id ? { ...e, attendance_status: newStatus } : e);
      setEntries(updated);
      computeStats(updated);
      addToast(`${entry.athlete_name} — ${STATUS_CONFIG[newStatus].label}`, 'success');
    } catch {
      addToast('Erreur lors de la mise à jour du statut', 'error');
    } finally {
      setSubmitting(null);
    }
  };

  // ── QR scan handler ────────────────────────────────────────────────────────
  const handleQrScan = useCallback((raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    // Try to parse as JSON QR payload: { id, discipline, license } or enrollment QR { id, license, competition_id, ... }
    let found: AthleteEntry | undefined;
    try {
      const parsed = JSON.parse(trimmed);
      // Match by enrollment id first, then by license field
      if (parsed.id) found = entries.find(e => e.id === parsed.id);
      if (!found && parsed.license) found = entries.find(e => e.athlete_license === parsed.license);
      if (!found && parsed.athlete_license) found = entries.find(e => e.athlete_license === parsed.athlete_license);
    } catch {
      // Plain text: match by license or name
      found = entries.find(e =>
        e.athlete_license?.toLowerCase() === trimmed.toLowerCase() ||
        e.athlete_name?.toLowerCase().includes(trimmed.toLowerCase())
      );
    }

    if (found) {
      setSearchQuery(found.athlete_name);
      updateStatus(found, 'present');
      addToast(`✓ QR — ${found.athlete_name} marqué Présent`, 'success');
    } else {
      addToast(`QR non reconnu : "${trimmed}"`, 'error');
    }
    setQrInput('');
  }, [entries]);

  const handleQrKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { handleQrScan(qrInput); }
  };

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

  // ── QR payload builder ─────────────────────────────────────────────────────
  const buildQrPayload = (entry: AthleteEntry) => JSON.stringify({
    id: entry.id,
    license: entry.athlete_license,
    athlete: entry.athlete_name,
    competition_id: entry.competition_id,
    discipline: entry.discipline,
  });

  // ── Per-row QR visibility toggle ──────────────────────────────────────────
  const [visibleQr, setVisibleQr] = useState<string | null>(null);

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-6xl mx-auto px-4 py-6">

        {/* ── Header ── */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <ScanLine size={24} className="text-blue-600" />
              Vérification des Présences — Jour J
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">Scan QR, recherche par nom, confirmation de catégorie et bascule de statut</p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium">
            {online
              ? <span className="flex items-center gap-1 text-emerald-600"><Wifi size={14} /> En ligne</span>
              : <span className="flex items-center gap-1 text-red-500"><WifiOff size={14} /> Hors ligne</span>
            }
          </div>
        </div>

        {(snapshotInfo || dataWarning || !online) && (
          <div className={`mb-5 rounded-xl border p-3.5 ${dataWarning || snapshotInfo?.stale || !online ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            <p className="text-sm font-semibold">{!online ? 'Lecture hors ligne' : snapshotInfo?.stale ? 'Copie locale ancienne' : snapshotInfo ? 'Copie locale disponible' : 'Données non confirmées'}</p>
            {snapshotInfo && <p className="mt-0.5 text-xs">Dernière copie : {new Date(snapshotInfo.savedAt).toLocaleString('fr-FR')}{snapshotInfo.stale ? ' — plus de 24 h' : ''}.</p>}
            {dataWarning && <p className="mt-0.5 text-xs">{dataWarning}</p>}
            {!online && <p className="mt-0.5 text-xs">Le pointage hors ligne est disponible dans Check-in Unifié; cet écran reste en lecture seule.</p>}
          </div>
        )}

        {/* ── Stats ── */}
        <div className="grid grid-cols-4 gap-3 mb-5">
          {[
            { label: 'Total inscrits', value: stats.total, color: 'text-slate-700', bg: 'bg-white' },
            { label: 'Présents', value: stats.present, color: 'text-emerald-700', bg: 'bg-emerald-50' },
            { label: 'Absents', value: stats.absent, color: 'text-slate-600', bg: 'bg-slate-100' },
            { label: 'Disqualifiés', value: stats.disqualified, color: 'text-red-700', bg: 'bg-red-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-xl border border-slate-200 p-4 text-center`}>
              <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
              <div className="text-xs text-slate-500 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4">
          <div className="flex flex-wrap gap-3">
            {/* Competition selector */}
            <div className="relative flex-1 min-w-[200px]">
              <select
                value={selectedCompetition}
                onChange={e => {
                  setSelectedCompetition(e.target.value);
                  if (user?.id && e.target.value) {
                    try { setLastCompetitionForUser(user.id, e.target.value); }
                    catch (error) { setDataWarning(error instanceof Error ? error.message : 'La sélection ne sera pas conservée hors ligne.'); }
                  }
                }}
                className="w-full appearance-none border border-slate-200 rounded-lg px-3 py-2 pr-8 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>

            {/* Discipline */}
            <div className="relative">
              <select
                value={discipline}
                onChange={e => setDiscipline(e.target.value as Discipline | 'all')}
                className="appearance-none border border-slate-200 rounded-lg px-3 py-2 pr-8 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Toutes disciplines</option>
                <option value="kyorugi">Kyorugi</option>
                <option value="poomsae">Poomsae</option>
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>

            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher par nom, licence, club…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Refresh */}
            <button
              onClick={fetchEntries}
              disabled={loading || !online}
              className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── QR Scanner Panel ── */}
        <div className={`mb-4 rounded-xl border-2 transition-all ${qrMode ? 'border-blue-400 bg-blue-50' : 'border-dashed border-slate-200 bg-white'}`}>
          <button
            onClick={() => { setQrMode(v => !v); setTimeout(() => qrInputRef.current?.focus(), 100); }}
            className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-700"
          >
            <span className="flex items-center gap-2">
              <QrCode size={18} className={qrMode ? 'text-blue-600' : 'text-slate-400'} />
              {qrMode ? 'Mode Scan QR actif — Scannez ou saisissez le code' : 'Activer le scan QR'}
            </span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${qrMode ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
              {qrMode ? 'Actif' : 'Inactif'}
            </span>
          </button>
          {qrMode && (
            <div className="px-4 pb-4">
              <input
                ref={qrInputRef}
                type="text"
                value={qrInput}
                onChange={e => setQrInput(e.target.value)}
                onKeyDown={handleQrKeyDown}
                placeholder="Pointez le scanner QR ici ou saisissez la licence athlète + Entrée"
                className="w-full border border-blue-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                autoFocus
              />
              <p className="text-xs text-blue-600 mt-1.5">
                Le scan marque automatiquement l'athlète comme <strong>Présent</strong>. Formats acceptés : licence, JSON QR, ou nom.
              </p>
            </div>
          )}
        </div>

        {/* ── Athlete List ── */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400">
              <RefreshCw size={20} className="animate-spin mr-2" /> Chargement…
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <User size={32} className="mb-2 opacity-40" />
              <p className="text-sm">Aucun athlète trouvé</p>
              {!selectedCompetition && <p className="text-xs mt-1">Sélectionnez une compétition pour commencer</p>}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {/* Table header */}
              <div className="grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-3 px-4 py-2.5 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                <span>Athlète</span>
                <span>Catégorie</span>
                <span>Discipline</span>
                <span>Statut actuel</span>
                <span className="text-right">Actions</span>
              </div>

              {filtered.map(entry => {
                const cfg = STATUS_CONFIG[entry.attendance_status];
                const isBusy = submitting === entry.id;
                const qrPayload = buildQrPayload(entry);
                const isQrVisible = visibleQr === entry.id;
                return (
                  <div key={entry.id} className="px-4 py-3 hover:bg-slate-50 transition-colors">
                    <div className="grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-3 items-center">
                      {/* Athlete info */}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 text-sm truncate">{entry.athlete_name}</div>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          {entry.athlete_license && (
                            <span className="text-xs text-slate-400 font-mono">{entry.athlete_license}</span>
                          )}
                          {entry.club_name && (
                            <span className="flex items-center gap-0.5 text-xs text-slate-500">
                              <Building2 size={10} /> {entry.club_name}
                            </span>
                          )}
                          {entry.belt_grade && (
                            <span className="flex items-center gap-0.5 text-xs text-slate-400">
                              <Shield size={10} /> {entry.belt_grade}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Category */}
                      <div className="text-xs text-slate-600">
                        {entry.age_category && (
                          <div className="flex items-center gap-1">
                            <Tag size={10} className="text-slate-400" />
                            {entry.age_category}
                          </div>
                        )}
                        {entry.weight_category && (
                          <div className="flex items-center gap-1 mt-0.5">
                            <Scale size={10} className="text-slate-400" />
                            {entry.weight_category}
                          </div>
                        )}
                        {entry.poomsae_pattern && (
                          <div className="text-slate-400 mt-0.5">{entry.poomsae_pattern}</div>
                        )}
                      </div>

                      {/* Discipline badge */}
                      <div>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          entry.discipline === 'kyorugi' ?'bg-orange-50 text-orange-700 border border-orange-200' :'bg-purple-50 text-purple-700 border border-purple-200'
                        }`}>
                          {entry.discipline === 'kyorugi' ? 'Kyorugi' : 'Poomsae'}
                        </span>
                      </div>

                      {/* Current status */}
                      <div>
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                          {cfg.icon}
                          {cfg.label}
                        </span>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1 justify-end">
                        {/* QR toggle */}
                        <button
                          onClick={() => setVisibleQr(isQrVisible ? null : entry.id)}
                          title={isQrVisible ? 'Masquer QR' : 'Afficher QR'}
                          className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                            isQrVisible
                              ? 'bg-blue-50 text-blue-700 border-blue-300' :'bg-white text-slate-400 border-slate-200 hover:border-blue-300 hover:text-blue-600'
                          }`}
                        >
                          <QrCode size={13} />
                        </button>
                        {(['present', 'absent', 'disqualified'] as AttendanceStatus[]).map(s => {
                          const c = STATUS_CONFIG[s];
                          const isActive = entry.attendance_status === s;
                          return (
                            <button
                              key={s}
                              onClick={() => updateStatus(entry, s)}
                              disabled={isBusy || isActive || !online}
                              title={!online ? 'Utilisez Check-in Unifié pour enregistrer hors ligne' : c.label}
                              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                                isActive
                                  ? `${c.bg} ${c.color} ${c.border} cursor-default`
                                  : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                              } disabled:opacity-50`}
                            >
                              {isBusy ? <RefreshCw size={11} className="animate-spin" /> : c.icon}
                              <span className="hidden sm:inline">{c.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* ── Inline QR Code Panel ── */}
                    {isQrVisible && (
                      <div className="mt-3 ml-0 flex items-start gap-4 p-3 bg-blue-50 rounded-xl border border-blue-200">
                        <div className="flex-shrink-0 p-2 bg-white rounded-lg border border-blue-200 shadow-sm">
                          <QRCodeSVG
                            value={qrPayload}
                            size={96}
                            level="M"
                            includeMargin={false}
                            fgColor="#1e293b"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-blue-800 mb-1">QR Code d'accréditation</p>
                          <p className="text-xs text-blue-600 mb-2">Scannez ce code pour valider la présence de l'athlète instantanément.</p>
                          <div className="space-y-0.5 text-xs text-slate-600">
                            <div><span className="text-slate-400">Athlète : </span><span className="font-medium">{entry.athlete_name}</span></div>
                            {entry.athlete_license && <div><span className="text-slate-400">Licence : </span><span className="font-mono font-medium">{entry.athlete_license}</span></div>}
                            <div><span className="text-slate-400">Discipline : </span><span className="font-medium capitalize">{entry.discipline}</span></div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Footer count ── */}
        {filtered.length > 0 && (
          <p className="text-xs text-slate-400 text-center mt-3">
            {filtered.length} athlète{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''}
            {searchQuery && ` · filtre : "${searchQuery}"`}
          </p>
        )}
      </div>
    </div>
  );
}
