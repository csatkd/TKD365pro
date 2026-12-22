'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { Swords, Star, Zap, Play, Pause, RotateCcw, Plus, X, Save, ChevronUp, ChevronDown, RefreshCw, Wifi, WifiOff, CheckCircle, Trophy, Clock, Shield, Filter, Download } from 'lucide-react';
import BoutJournalTimeline from '@/components/BoutJournalTimeline';
import { findAthleteIdByName, insertBoutEvent, loadBoutEvents, type BoutEvent, type BoutEventType } from '@/lib/boutJournal';

// ─── Types ───────────────────────────────────────────────────────────────────
type BoutType = 'kyorugi' | 'poomsae' | 'casse';
type BoutStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
type BoutWinner = 'red' | 'blue' | 'draw' | 'none';

interface RefereeBout {
  id: string;
  competition_id: string | null;
  bout_type: BoutType;
  bout_status: BoutStatus;
  tatami_number: number;
  tatami_name: string | null;
  category_name: string | null;
  round_name: string | null;
  red_athlete_name: string | null;
  red_athlete_id?: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete_name: string | null;
  blue_athlete_id?: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  winner: BoutWinner;
  duration_secs: number;
  time_remaining_secs: number;
  is_running: boolean;
  referee_name: string | null;
  notes: string | null;
  started_at?: string | null;
  ended_at?: string | null;
}

interface PoomsaeScore {
  id: string;
  bout_id: string;
  athlete_name: string;
  athlete_club: string | null;
  poomsae_name: string | null;
  accuracy_score: number;
  presentation_score: number;
  deduction: number;
  final_score: number;
  rank_position: number | null;
  judge_name: string | null;
}

interface CasseScore {
  id: string;
  bout_id: string;
  athlete_name: string;
  athlete_club: string | null;
  technique_name: string | null;
  power_score: number;
  technique_score: number;
  difficulty_score: number;
  deduction: number;
  final_score: number;
  rank_position: number | null;
  judge_name: string | null;
}

interface Competition {
  id: string;
  name: string;
}

// ─── Export Types ─────────────────────────────────────────────────────────────
interface MatchExportRow {
  redAthlete: string;
  redClub: string;
  redScore: number;
  blueAthlete: string;
  blueClub: string;
  blueScore: number;
  winner: string;
  bracketStage: string;
  category: string;
  tatami: number;
  status: string;
  timestamp: string;
  notes: string;
}

interface MatchExportOptions {
  title: string;
  subtitle: string;
  competition: string;
  exportedAt: string;
}

const MATCH_EXPORT_HEADERS = ['Rouge', 'Club Rouge', 'Score Rouge', 'Bleu', 'Club Bleu', 'Score Bleu', 'Vainqueur', 'Tour', 'Catégorie', 'Tatami', 'Statut', 'Date', 'Notes'];

function matchExportCells(row: MatchExportRow) {
  return [
    row.redAthlete, row.redClub, row.redScore, row.blueAthlete, row.blueClub,
    row.blueScore, row.winner, row.bracketStage, row.category, row.tatami,
    row.status, row.timestamp, row.notes,
  ];
}

const exportMatchResultsPDF = async (rows: MatchExportRow[], options: MatchExportOptions): Promise<void> => {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('TKD365 pro — Document officiel', doc.internal.pageSize.getWidth() / 2, 8, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(options.title, 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(options.subtitle, 14, 21);
  doc.text(`Compétition : ${options.competition}`, 14, 27);
  doc.text(`Exporté le : ${options.exportedAt}`, 14, 33);

  autoTable(doc, {
    startY: 39,
    head: [MATCH_EXPORT_HEADERS],
    body: rows.map(matchExportCells),
    styles: { fontSize: 7, cellPadding: 1.5 },
    headStyles: { fillColor: [30, 58, 95] },
    margin: { left: 10, right: 10 },
  });
  doc.save('resultats-combats.pdf');
};

const exportMatchResultsExcel = async (rows: MatchExportRow[], options: MatchExportOptions): Promise<void> => {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.aoa_to_sheet([
    ['TKD365 pro — Document officiel'],
    [options.title],
    [options.subtitle],
    [`Compétition : ${options.competition}`],
    [`Exporté le : ${options.exportedAt}`],
    [],
    MATCH_EXPORT_HEADERS,
    ...rows.map(matchExportCells),
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Résultats');
  XLSX.writeFile(workbook, 'resultats-combats.xlsx');
};

// ─── Constants ───────────────────────────────────────────────────────────────
const BOUT_TYPE_LABELS: Record<BoutType, string> = {
  kyorugi: 'Kyorugi',
  poomsae: 'Poomsae',
  casse: 'Casse',
};

const BOUT_TYPE_ICONS: Record<BoutType, React.ReactNode> = {
  kyorugi: <Swords size={14} />,
  poomsae: <Star size={14} />,
  casse: <Zap size={14} />,
};

const BOUT_TYPE_COLORS: Record<BoutType, string> = {
  kyorugi: 'bg-red-100 text-red-700 border-red-200',
  poomsae: 'bg-purple-100 text-purple-700 border-purple-200',
  casse: 'bg-amber-100 text-amber-700 border-amber-200',
};

const STATUS_COLORS: Record<BoutStatus, string> = {
  pending: 'bg-navy-100 text-navy-600',
  in_progress: 'bg-green-100 text-green-700',
  paused: 'bg-amber-100 text-amber-700',
  completed: 'bg-blue-100 text-blue-700',
  cancelled: 'bg-red-100 text-red-600',
};

const STATUS_LABELS: Record<BoutStatus, string> = {
  pending: 'En attente',
  in_progress: 'En cours',
  paused: 'Pause',
  completed: 'Terminé',
  cancelled: 'Annulé',
};

const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

// ─── Helpers ─────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ─── Export handler ─────────────────────────────────────────────────────────
const buildBoutExportRows = (bouts: RefereeBout[]): MatchExportRow[] => {
  return bouts.map(b => ({
    redAthlete: b.red_athlete_name || '—',
    redClub: b.red_club || '',
    redScore: b.red_score,
    blueAthlete: b.blue_athlete_name || '—',
    blueClub: b.blue_club || '',
    blueScore: b.blue_score,
    winner: b.winner === 'red'
      ? (b.red_athlete_name || 'Rouge')
      : b.winner === 'blue'
      ? (b.blue_athlete_name || 'Bleu')
      : b.winner === 'draw' ? 'Match nul' : '—',
    bracketStage: b.round_name || '—',
    category: b.category_name || '—',
    tatami: b.tatami_number,
    status: STATUS_LABELS[b.bout_status] || b.bout_status,
    timestamp: new Date().toLocaleString('fr-FR'),
    notes: b.notes || '',
  }));
};

// ─── Main Component ───────────────────────────────────────────────────────────
export default function RefereeScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();

  const [bouts, setBouts] = useState<RefereeBout[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [filterType, setFilterType] = useState<BoutType | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<BoutStatus | 'all'>('all');
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [exporting, setExporting] = useState(false);

  const handleExport = async (format: 'pdf' | 'excel') => {
    setExporting(true);
    try {
      const rows = buildBoutExportRows(bouts);
      if (rows.length === 0) {
        addToast({ type: 'warning', message: 'Aucun combat à exporter' });
        return;
      }
      const options: MatchExportOptions = {
        title: 'Résultats des Combats — Interface Arbitre',
        subtitle: `${rows.length} combat(s) exporté(s)`,
        competition: selectedComp
          ? competitions.find(c => c.id === selectedComp)?.name ?? 'Compétition sélectionnée'
          : 'Toutes compétitions',
        exportedAt: new Date().toLocaleString('fr-FR'),
      };
      if (format === 'pdf') {
        await exportMatchResultsPDF(rows, options);
        addToast({ type: 'success', message: 'Export PDF généré' });
      } else {
        await exportMatchResultsExcel(rows, options);
        addToast({ type: 'success', message: 'Export Excel généré' });
      }
    } catch (err) {
      addToast({
        type: 'error',
        message: err instanceof Error ? `Erreur lors de l’export : ${err.message}` : 'Erreur lors de l’export',
      });
    } finally {
      setExporting(false);
    }
  };

  // Active bout for focused scoring view
  const [activeBout, setActiveBout] = useState<RefereeBout | null>(null);
  const [poomsaeScores, setPoomsaeScores] = useState<PoomsaeScore[]>([]);
  const [casseScores, setCasseScores] = useState<CasseScore[]>([]);
  const [boutEvents, setBoutEvents] = useState<BoutEvent[]>([]);

  // Modals
  const [showNewBoutModal, setShowNewBoutModal] = useState(false);
  const [newBout, setNewBout] = useState<Partial<RefereeBout>>({ bout_type: 'kyorugi', duration_secs: 120, time_remaining_secs: 120 });
  const [saving, setSaving] = useState(false);

  // Poomsae / Casse score entry
  const [showScoreEntryModal, setShowScoreEntryModal] = useState(false);
  const [scoreEntry, setScoreEntry] = useState<Partial<PoomsaeScore & CasseScore>>({});

  // Timer refs
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // ─── Online detection ───────────────────────────────────────────────────────
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    setIsOnline(navigator.onLine);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  // ─── Fetch data ─────────────────────────────────────────────────────────────
  const fetchBouts = useCallback(async () => {
    setLoading(true);
    let query = supabase.from('referee_bouts').select('*').order('tatami_number').order('created_at', { ascending: false });
    if (selectedComp) query = query.eq('competition_id', selectedComp);
    if (filterType !== 'all') query = query.eq('bout_type', filterType);
    if (filterStatus !== 'all') query = query.eq('bout_status', filterStatus);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setBouts((data as RefereeBout[]) || []);
    setLoading(false);
  }, [selectedComp, filterType, filterStatus]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchBouts(); }, [fetchBouts]);

  // ─── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    const ch = supabase.channel('referee-bouts-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts' }, () => {
        fetchBouts();
        // Refresh active bout if open
        if (activeBout) {
          supabase.from('referee_bouts').select('*').eq('id', activeBout.id).single()
            .then(({ data }) => { if (data) setActiveBout(data as RefereeBout); });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_poomsae_scores' }, () => {
        if (activeBout?.bout_type === 'poomsae') fetchPoomsaeScores(activeBout.id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_casse_scores' }, () => {
        if (activeBout?.bout_type === 'casse') fetchCasseScores(activeBout.id);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [activeBout?.id, activeBout?.bout_type]);

  // ─── Fetch sub-scores ───────────────────────────────────────────────────────
  const fetchPoomsaeScores = async (boutId: string) => {
    const { data } = await supabase.from('referee_poomsae_scores').select('*').eq('bout_id', boutId).order('final_score', { ascending: false });
    if (data) setPoomsaeScores(data as PoomsaeScore[]);
  };

  const fetchCasseScores = async (boutId: string) => {
    const { data } = await supabase.from('referee_casse_scores').select('*').eq('bout_id', boutId).order('final_score', { ascending: false });
    if (data) setCasseScores(data as CasseScore[]);
  };

  const openBout = async (bout: RefereeBout) => {
    setActiveBout(bout);
    if (bout.bout_type === 'poomsae') await fetchPoomsaeScores(bout.id);
    if (bout.bout_type === 'casse') await fetchCasseScores(bout.id);
  };

  // ─── Bout journal (timestamped, athlete-linked action log) ─────────────────
  const refreshBoutEvents = useCallback(async (boutId: string) => {
    setBoutEvents(await loadBoutEvents(supabase, { boutId }));
  }, []);

  const logBoutEvent = async (
    bout: RefereeBout,
    event_type: BoutEventType,
    snap: { red_score: number; blue_score: number; red_gam_jeom: number; blue_gam_jeom: number },
    opts: { side?: 'red' | 'blue' | null; delta?: number; note?: string | null } = {},
  ) => {
    const errMsg = await insertBoutEvent(
      supabase,
      {
        boutId: bout.id,
        competitionId: bout.competition_id,
        redAthleteId: bout.red_athlete_id,
        redAthleteName: bout.red_athlete_name,
        blueAthleteId: bout.blue_athlete_id,
        blueAthleteName: bout.blue_athlete_name,
      },
      { event_type, side: opts.side ?? null, delta: opts.delta ?? 0, note: opts.note ?? null, ...snap },
      { id: user?.id ?? null, name: user?.email ?? null },
    );
    if (errMsg) { addToast({ type: 'error', message: errMsg }); return; }
    await refreshBoutEvents(bout.id);
  };

  useEffect(() => {
    if (!activeBout?.id || activeBout.bout_type !== 'kyorugi') { setBoutEvents([]); return; }
    const boutId = activeBout.id;
    refreshBoutEvents(boutId);
    const ch = supabase.channel(`bout-events-${boutId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bout_events', filter: `bout_id=eq.${boutId}` }, () => refreshBoutEvents(boutId))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [activeBout?.id, activeBout?.bout_type, refreshBoutEvents]);

  // ─── Timer ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (activeBout?.is_running) {
      timerRef.current = setInterval(() => {
        setActiveBout(prev => {
          if (!prev || prev.time_remaining_secs <= 0) {
            if (timerRef.current) clearInterval(timerRef.current);
            return prev ? { ...prev, is_running: false, bout_status: 'paused' } : null;
          }
          return { ...prev, time_remaining_secs: prev.time_remaining_secs - 1 };
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [activeBout?.is_running]);

  // ─── Score update (Kyorugi / Casse red-blue) ────────────────────────────────
  const updateBoutField = async (field: keyof RefereeBout, delta: number) => {
    if (!activeBout) return;
    const current = (activeBout[field] as number) || 0;
    const newVal = Math.max(0, current + delta);
    if (newVal === current) return;
    const updated = { ...activeBout, [field]: newVal };
    setActiveBout(updated);
    const { error } = await supabase.from('referee_bouts').update({ [field]: newVal, updated_at: new Date().toISOString() }).eq('id', activeBout.id);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    if (activeBout.bout_type === 'kyorugi') {
      const isPoint = field === 'red_score' || field === 'blue_score';
      const side: 'red' | 'blue' = String(field).startsWith('red') ? 'red' : 'blue';
      await logBoutEvent(
        updated,
        isPoint ? (newVal > current ? 'point' : 'point_removed') : (newVal > current ? 'gam_jeom' : 'gam_jeom_removed'),
        { red_score: updated.red_score, blue_score: updated.blue_score, red_gam_jeom: updated.red_gam_jeom, blue_gam_jeom: updated.blue_gam_jeom },
        { side, delta: newVal - current },
      );
    }
  };

  // ─── Toggle timer ───────────────────────────────────────────────────────────
  const toggleTimer = async () => {
    if (!activeBout) return;
    const newRunning = !activeBout.is_running;
    const newStatus: BoutStatus = newRunning ? 'in_progress' : 'paused';
    const isFirstStart = newRunning && !activeBout.started_at;
    const startedAt = isFirstStart ? new Date().toISOString() : undefined;
    const update: Record<string, unknown> = { is_running: newRunning, bout_status: newStatus };
    if (startedAt) update.started_at = startedAt;
    setActiveBout(prev => prev ? { ...prev, is_running: newRunning, bout_status: newStatus, ...(startedAt ? { started_at: startedAt } : {}) } : null);
    const { error } = await supabase.from('referee_bouts').update(update).eq('id', activeBout.id);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      if (activeBout.bout_type === 'kyorugi') {
        await logBoutEvent(
          activeBout,
          isFirstStart ? 'bout_started' : 'bout_saved',
          { red_score: activeBout.red_score, blue_score: activeBout.blue_score, red_gam_jeom: activeBout.red_gam_jeom, blue_gam_jeom: activeBout.blue_gam_jeom },
          { note: newRunning ? 'Chrono lancé' : 'Chrono en pause' },
        );
      }
      fetchBouts();
    }
  };

  // ─── Reset bout ─────────────────────────────────────────────────────────────
  const resetBout = async () => {
    if (!activeBout) return;
    const wasCompleted = activeBout.bout_status === 'completed';
    const update = {
      red_score: 0, red_gam_jeom: 0, blue_score: 0, blue_gam_jeom: 0,
      time_remaining_secs: activeBout.duration_secs,
      is_running: false, bout_status: 'pending' as BoutStatus, winner: 'none' as BoutWinner,
      ended_at: null,
    };
    setActiveBout(prev => prev ? { ...prev, ...update } : null);
    const { error } = await supabase.from('referee_bouts').update(update).eq('id', activeBout.id);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      if (activeBout.bout_type === 'kyorugi') {
        await logBoutEvent(
          activeBout,
          'bout_reopened',
          { red_score: 0, blue_score: 0, red_gam_jeom: 0, blue_gam_jeom: 0 },
          { note: wasCompleted ? 'Nouveau combat après résultat' : 'Combat réinitialisé' },
        );
      }
      addToast({ type: 'success', message: 'Combat réinitialisé' });
      fetchBouts();
    }
  };

  // ─── Declare winner ─────────────────────────────────────────────────────────
  const declareWinner = async (winner: BoutWinner) => {
    if (!activeBout) return;
    const update = { winner, bout_status: 'completed' as BoutStatus, is_running: false, ended_at: new Date().toISOString() };
    setActiveBout(prev => prev ? { ...prev, ...update } : null);
    const { error } = await supabase.from('referee_bouts').update(update).eq('id', activeBout.id);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      if (activeBout.bout_type === 'kyorugi') {
        await logBoutEvent(
          activeBout,
          'result_confirmed',
          { red_score: activeBout.red_score, blue_score: activeBout.blue_score, red_gam_jeom: activeBout.red_gam_jeom, blue_gam_jeom: activeBout.blue_gam_jeom },
          { side: winner === 'red' || winner === 'blue' ? winner : null, note: winner === 'draw' ? 'Match nul' : null },
        );
      }
      addToast({ type: 'success', message: `Vainqueur déclaré: ${winner === 'red' ? 'Rouge' : winner === 'blue' ? 'Bleu' : 'Match nul'}` });
      fetchBouts();
    }
  };

  // ─── Create new bout ────────────────────────────────────────────────────────
  const createBout = async () => {
    if (!newBout.bout_type) return;
    setSaving(true);
    const [redAthleteId, blueAthleteId] = newBout.bout_type === 'kyorugi'
      ? await Promise.all([findAthleteIdByName(supabase, newBout.red_athlete_name), findAthleteIdByName(supabase, newBout.blue_athlete_name)])
      : [null, null];
    const payload = {
      competition_id: newBout.competition_id || selectedComp || null,
      bout_type: newBout.bout_type,
      bout_status: 'pending' as BoutStatus,
      tatami_number: newBout.tatami_number || 1,
      tatami_name: newBout.tatami_name || `Tatami ${newBout.tatami_number || 1}`,
      category_name: newBout.category_name || null,
      round_name: newBout.round_name || null,
      red_athlete_name: newBout.red_athlete_name || null,
      red_athlete_id: redAthleteId,
      red_club: newBout.red_club || null,
      red_score: 0, red_gam_jeom: 0,
      blue_athlete_name: newBout.blue_athlete_name || null,
      blue_athlete_id: blueAthleteId,
      blue_club: newBout.blue_club || null,
      blue_score: 0, blue_gam_jeom: 0,
      winner: 'none' as BoutWinner,
      duration_secs: newBout.duration_secs || 120,
      time_remaining_secs: newBout.duration_secs || 120,
      is_running: false,
      referee_name: newBout.referee_name || null,
    };
    const { error } = await supabase.from('referee_bouts').insert(payload);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Combat créé' });
      setShowNewBoutModal(false);
      setNewBout({ bout_type: 'kyorugi', duration_secs: 120, time_remaining_secs: 120 });
      fetchBouts();
    }
  };

  // ─── Save poomsae score ─────────────────────────────────────────────────────
  const savePoomsaeScore = async () => {
    if (!activeBout || !scoreEntry.athlete_name) return;
    setSaving(true);
    const payload = {
      bout_id: activeBout.id,
      athlete_name: scoreEntry.athlete_name,
      athlete_club: scoreEntry.athlete_club || null,
      poomsae_name: scoreEntry.poomsae_name || null,
      accuracy_score: scoreEntry.accuracy_score || 0,
      presentation_score: scoreEntry.presentation_score || 0,
      deduction: scoreEntry.deduction || 0,
      judge_name: scoreEntry.judge_name || null,
    };
    const { error } = await supabase.from('referee_poomsae_scores').insert(payload);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Score Poomsae enregistré' });
      setShowScoreEntryModal(false);
      setScoreEntry({});
      fetchPoomsaeScores(activeBout.id);
    }
  };

  // ─── Save cassé score ───────────────────────────────────────────────────────
  const saveCasseScore = async () => {
    if (!activeBout || !scoreEntry.athlete_name) return;
    setSaving(true);
    const payload = {
      bout_id: activeBout.id,
      athlete_name: scoreEntry.athlete_name,
      athlete_club: scoreEntry.athlete_club || null,
      technique_name: scoreEntry.technique_name || null,
      power_score: scoreEntry.power_score || 0,
      technique_score: scoreEntry.technique_score || 0,
      difficulty_score: scoreEntry.difficulty_score || 0,
      deduction: scoreEntry.deduction || 0,
      judge_name: scoreEntry.judge_name || null,
    };
    const { error } = await supabase.from('referee_casse_scores').insert(payload);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Score Casse enregistré' });
      setShowScoreEntryModal(false);
      setScoreEntry({});
      fetchCasseScores(activeBout.id);
    }
  };

  // ─── Render ──────────────────────────────────────────────────────────────────
  const filteredBouts = bouts;
  const activeBouts = bouts.filter(b => b.bout_status === 'in_progress').length;
  const completedBouts = bouts.filter(b => b.bout_status === 'completed').length;
  const pendingBouts = bouts.filter(b => b.bout_status === 'pending').length;

  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-amber-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/4 w-64 h-64 bg-red-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/30">
                  <Shield size={20} className="text-amber-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Interface Arbitre — Scoring en Direct</h1>
              </div>
              <p className="text-navy-300 text-sm">Kyorugi · Poomsae · Casse — Synchronisation Supabase instantanée</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 ${isOnline ? 'bg-green-500/20 text-green-300 border border-green-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'}`}>
                {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[180px]">
                <option value="">Toutes compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={() => setShowNewBoutModal(true)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-700 hover:bg-amber-600 transition-all">
                <Plus size={16} /> Nouveau combat
              </button>
              <button onClick={fetchBouts} className="p-2.5 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
              {/* Export buttons */}
              <button
                onClick={() => handleExport('pdf')}
                disabled={exporting}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-all disabled:opacity-50"
              >
                <Download size={14} />
                PDF
              </button>
              <button
                onClick={() => handleExport('excel')}
                disabled={exporting}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-green-600 text-white text-sm font-600 hover:bg-green-700 transition-all disabled:opacity-50"
              >
                <Download size={14} />
                Excel
              </button>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-3 gap-4 mt-6">
            {[
              { label: 'En cours', value: activeBouts, color: 'text-green-300', bg: 'bg-green-500/10 border-green-500/20' },
              { label: 'En attente', value: pendingBouts, color: 'text-amber-300', bg: 'bg-amber-500/10 border-amber-500/20' },
              { label: 'Terminés', value: completedBouts, color: 'text-blue-300', bg: 'bg-blue-500/10 border-blue-500/20' },
            ].map(kpi => (
              <div key={kpi.label} className={`rounded-xl border px-4 py-3 ${kpi.bg}`}>
                <div className={`text-2xl font-800 ${kpi.color}`}>{kpi.value}</div>
                <div className="text-navy-400 text-xs mt-0.5">{kpi.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        <div className="flex flex-col lg:flex-row gap-6">

          {/* ── Left: Bout list ─────────────────────────────────────────────── */}
          <div className="lg:w-96 xl:w-[420px] flex-shrink-0">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4 mb-4 flex flex-wrap gap-2">
              <div className="flex items-center gap-1.5 text-xs text-navy-500 font-600 mr-1">
                <Filter size={12} /> Filtrer:
              </div>
              {(['all', 'kyorugi', 'poomsae', 'casse'] as const).map(t => (
                <button key={t} onClick={() => setFilterType(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all border ${filterType === t ? 'bg-navy-800 text-white border-navy-800' : 'bg-navy-50 text-navy-600 border-navy-200 hover:bg-navy-100'}`}>
                  {t === 'all' ? 'Tous' : BOUT_TYPE_LABELS[t]}
                </button>
              ))}
              <div className="w-full border-t border-navy-100 my-1" />
              {(['all', 'pending', 'in_progress', 'paused', 'completed'] as const).map(s => (
                <button key={s} onClick={() => setFilterStatus(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all border ${filterStatus === s ? 'bg-navy-800 text-white border-navy-800' : 'bg-navy-50 text-navy-600 border-navy-200 hover:bg-navy-100'}`}>
                  {s === 'all' ? 'Tous statuts' : STATUS_LABELS[s as BoutStatus]}
                </button>
              ))}
            </div>

            {/* Bout cards */}
            <div className="space-y-3">
              {filteredBouts.length === 0 ? (
                <div className="bg-white rounded-2xl border border-navy-100 p-10 text-center">
                  <Shield size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500 font-600">Aucun combat</p>
                  <p className="text-navy-400 text-sm mt-1">Créez un combat pour commencer</p>
                </div>
              ) : (
                filteredBouts.map(bout => (
                  <button key={bout.id} onClick={() => openBout(bout)}
                    className={`w-full text-left bg-white rounded-2xl border transition-all hover:shadow-md ${activeBout?.id === bout.id ? 'border-amber-400 ring-2 ring-amber-200' : 'border-navy-100'}`}>
                    <div className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${BOUT_TYPE_COLORS[bout.bout_type]}`}>
                            {BOUT_TYPE_ICONS[bout.bout_type]}
                            {BOUT_TYPE_LABELS[bout.bout_type]}
                          </span>
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-600 ${STATUS_COLORS[bout.bout_status]}`}>
                            {STATUS_LABELS[bout.bout_status]}
                          </span>
                        </div>
                        <span className="text-xs text-navy-400 font-700">T{bout.tatami_number}</span>
                      </div>
                      {bout.category_name && (
                        <p className="text-xs text-navy-500 mb-2">{bout.category_name}{bout.round_name ? ` · ${bout.round_name}` : ''}</p>
                      )}
                      {bout.bout_type === 'kyorugi' && (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0" />
                            <span className="text-sm font-600 text-navy-800 truncate max-w-[100px]">{bout.red_athlete_name || 'Rouge'}</span>
                            <span className="text-lg font-800 text-red-600">{bout.red_score}</span>
                          </div>
                          <span className="text-xs text-navy-400 font-700">VS</span>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-800 text-blue-600">{bout.blue_score}</span>
                            <span className="text-sm font-600 text-navy-800 truncate max-w-[100px]">{bout.blue_athlete_name || 'Bleu'}</span>
                            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 flex-shrink-0" />
                          </div>
                        </div>
                      )}
                      {(bout.bout_type === 'poomsae' || bout.bout_type === 'casse') && (
                        <div className="flex items-center gap-2">
                          <Clock size={12} className="text-navy-400" />
                          <span className="text-sm font-600 text-navy-600">{formatTime(bout.time_remaining_secs)}</span>
                          {bout.is_running && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />}
                        </div>
                      )}
                      {bout.winner !== 'none' && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <Trophy size={12} className="text-amber-500" />
                          <span className="text-xs font-700 text-amber-600">
                            Vainqueur: {bout.winner === 'red' ? (bout.red_athlete_name || 'Rouge') : bout.winner === 'blue' ? (bout.blue_athlete_name || 'Bleu') : 'Match nul'}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* ── Right: Active bout scoring panel ───────────────────────────── */}
          <div className="flex-1 min-w-0">
            {!activeBout ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
                <Shield size={48} className="text-navy-200 mx-auto mb-4" />
                <p className="text-navy-500 font-600 text-lg">Sélectionnez un combat</p>
                <p className="text-navy-400 text-sm mt-1">Cliquez sur un combat dans la liste pour ouvrir l'interface de scoring</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Bout header */}
                <div className="bg-white rounded-2xl border border-navy-100 p-5">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                      <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-700 border ${BOUT_TYPE_COLORS[activeBout.bout_type]}`}>
                        {BOUT_TYPE_ICONS[activeBout.bout_type]}
                        {BOUT_TYPE_LABELS[activeBout.bout_type]}
                      </span>
                      <span className={`px-3 py-1.5 rounded-xl text-sm font-600 ${STATUS_COLORS[activeBout.bout_status]}`}>
                        {STATUS_LABELS[activeBout.bout_status]}
                      </span>
                      {activeBout.category_name && (
                        <span className="text-sm text-navy-600 font-500">{activeBout.category_name}</span>
                      )}
                      {activeBout.round_name && (
                        <span className="text-sm text-navy-400">· {activeBout.round_name}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {activeBout.referee_name && (
                        <span className="text-xs text-navy-500 font-500">Arbitre: <span className="font-700">{activeBout.referee_name}</span></span>
                      )}
                      <button onClick={() => setActiveBout(null)} className="p-2 rounded-xl hover:bg-navy-50">
                        <X size={16} className="text-navy-400" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* ── KYORUGI scoring ─────────────────────────────────────── */}
                {activeBout.bout_type === 'kyorugi' && (
                  <>
                    {/* Timer */}
                    <div className="bg-navy-900 rounded-2xl p-6 text-center">
                      <div className={`text-7xl font-900 font-mono mb-5 ${activeBout.time_remaining_secs <= 30 ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                        {formatTime(activeBout.time_remaining_secs)}
                      </div>
                      <div className="flex justify-center gap-3">
                        <button onClick={toggleTimer}
                          className={`flex items-center gap-2 px-8 py-3.5 rounded-xl text-sm font-700 transition-all ${activeBout.is_running ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-green-500 text-white hover:bg-green-600'}`}>
                          {activeBout.is_running ? <><Pause size={18} />Pause</> : <><Play size={18} />Démarrer</>}
                        </button>
                        <button onClick={resetBout}
                          className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 text-white text-sm font-700 hover:bg-white/20">
                          <RotateCcw size={16} />Reset
                        </button>
                      </div>
                    </div>

                    {/* Red vs Blue scores */}
                    <div className="grid grid-cols-2 gap-4">
                      {/* Red */}
                      <div className="bg-red-50 rounded-2xl border border-red-100 p-6">
                        <div className="text-center mb-4">
                          <div className="flex items-center justify-center gap-2 mb-1">
                            <span className="w-3 h-3 rounded-full bg-red-500" />
                            <span className="text-sm font-700 text-red-700 uppercase">Rouge</span>
                          </div>
                          <div className="font-700 text-navy-800">{activeBout.red_athlete_name || 'Athlète Rouge'}</div>
                          {activeBout.red_club && <div className="text-xs text-navy-400 mt-0.5">{activeBout.red_club}</div>}
                        </div>
                        <div className="text-8xl font-900 text-red-600 text-center mb-5">{activeBout.red_score}</div>
                        <div className="flex justify-center gap-3 mb-5">
                          <button onClick={() => updateBoutField('red_score', 1)}
                            className="w-16 h-16 rounded-2xl bg-red-500 text-white hover:bg-red-600 active:scale-95 transition-all flex items-center justify-center shadow-md">
                            <ChevronUp size={28} />
                          </button>
                          <button onClick={() => updateBoutField('red_score', -1)}
                            className="w-16 h-16 rounded-2xl bg-red-100 text-red-700 hover:bg-red-200 active:scale-95 transition-all flex items-center justify-center shadow-sm">
                            <ChevronDown size={28} />
                          </button>
                        </div>
                        <div className="text-center">
                          <div className="text-xs text-navy-500 mb-2 font-600">Gam-jeom: <span className="font-800 text-red-600 text-base">{activeBout.red_gam_jeom}</span></div>
                          <div className="flex justify-center gap-2">
                            <button onClick={() => updateBoutField('red_gam_jeom', 1)}
                              className="px-4 py-2.5 rounded-xl bg-red-200 text-red-700 text-sm font-700 hover:bg-red-300 active:scale-95 transition-all">+GJ</button>
                            <button onClick={() => updateBoutField('red_gam_jeom', -1)}
                              className="px-4 py-2.5 rounded-xl bg-navy-100 text-navy-600 text-sm font-700 hover:bg-navy-200 active:scale-95 transition-all">-GJ</button>
                          </div>
                        </div>
                      </div>

                      {/* Blue */}
                      <div className="bg-blue-50 rounded-2xl border border-blue-100 p-6">
                        <div className="text-center mb-4">
                          <div className="flex items-center justify-center gap-2 mb-1">
                            <span className="w-3 h-3 rounded-full bg-blue-500" />
                            <span className="text-sm font-700 text-blue-700 uppercase">Bleu</span>
                          </div>
                          <div className="font-700 text-navy-800">{activeBout.blue_athlete_name || 'Athlète Bleu'}</div>
                          {activeBout.blue_club && <div className="text-xs text-navy-400 mt-0.5">{activeBout.blue_club}</div>}
                        </div>
                        <div className="text-8xl font-900 text-blue-600 text-center mb-5">{activeBout.blue_score}</div>
                        <div className="flex justify-center gap-3 mb-5">
                          <button onClick={() => updateBoutField('blue_score', 1)}
                            className="w-16 h-16 rounded-2xl bg-blue-500 text-white hover:bg-blue-600 active:scale-95 transition-all flex items-center justify-center shadow-md">
                            <ChevronUp size={28} />
                          </button>
                          <button onClick={() => updateBoutField('blue_score', -1)}
                            className="w-16 h-16 rounded-2xl bg-blue-100 text-blue-700 hover:bg-blue-200 active:scale-95 transition-all flex items-center justify-center shadow-sm">
                            <ChevronDown size={28} />
                          </button>
                        </div>
                        <div className="text-center">
                          <div className="text-xs text-navy-500 mb-2 font-600">Gam-jeom: <span className="font-800 text-blue-600 text-base">{activeBout.blue_gam_jeom}</span></div>
                          <div className="flex justify-center gap-2">
                            <button onClick={() => updateBoutField('blue_gam_jeom', 1)}
                              className="px-4 py-2.5 rounded-xl bg-blue-200 text-blue-700 text-sm font-700 hover:bg-blue-300 active:scale-95 transition-all">+GJ</button>
                            <button onClick={() => updateBoutField('blue_gam_jeom', -1)}
                              className="px-4 py-2.5 rounded-xl bg-navy-100 text-navy-600 text-sm font-700 hover:bg-navy-200 active:scale-95 transition-all">-GJ</button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Winner declaration */}
                    {activeBout.bout_status !== 'completed' && (
                      <div className="bg-white rounded-2xl border border-navy-100 p-5">
                        <p className="text-sm font-700 text-navy-700 mb-3 flex items-center gap-2"><Trophy size={16} className="text-amber-500" />Déclarer le vainqueur</p>
                        <div className="flex gap-3 flex-wrap">
                          <button onClick={() => declareWinner('red')}
                            className="flex-1 py-3 rounded-xl bg-red-500 text-white font-700 text-sm hover:bg-red-600 active:scale-95 transition-all">
                            🔴 Victoire Rouge
                          </button>
                          <button onClick={() => declareWinner('blue')}
                            className="flex-1 py-3 rounded-xl bg-blue-500 text-white font-700 text-sm hover:bg-blue-600 active:scale-95 transition-all">
                            🔵 Victoire Bleu
                          </button>
                          <button onClick={() => declareWinner('draw')}
                            className="px-5 py-3 rounded-xl bg-navy-200 text-navy-700 font-700 text-sm hover:bg-navy-300 active:scale-95 transition-all">
                            Match nul
                          </button>
                        </div>
                      </div>
                    )}
                    {activeBout.bout_status === 'completed' && activeBout.winner !== 'none' && (
                      <div className="bg-amber-50 rounded-2xl border border-amber-200 p-5 text-center">
                        <Trophy size={28} className="text-amber-500 mx-auto mb-2" />
                        <p className="font-800 text-amber-700 text-lg">
                          Vainqueur: {activeBout.winner === 'red' ? (activeBout.red_athlete_name || 'Rouge') : activeBout.winner === 'blue' ? (activeBout.blue_athlete_name || 'Bleu') : 'Match nul'}
                        </p>
                        <button onClick={resetBout} className="mt-3 px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600">
                          Nouveau combat
                        </button>
                      </div>
                    )}

                    <BoutJournalTimeline events={boutEvents} />
                  </>
                )}

                {/* ── POOMSAE scoring ─────────────────────────────────────── */}
                {activeBout.bout_type === 'poomsae' && (
                  <>
                    {/* Timer */}
                    <div className="bg-navy-900 rounded-2xl p-5 flex items-center justify-between">
                      <div className={`text-5xl font-900 font-mono ${activeBout.time_remaining_secs <= 30 ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                        {formatTime(activeBout.time_remaining_secs)}
                      </div>
                      <div className="flex gap-2">
                        <button onClick={toggleTimer}
                          className={`flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-700 ${activeBout.is_running ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-green-500 text-white hover:bg-green-600'}`}>
                          {activeBout.is_running ? <><Pause size={16} />Pause</> : <><Play size={16} />Démarrer</>}
                        </button>
                        <button onClick={resetBout} className="flex items-center gap-2 px-4 py-3 rounded-xl bg-white/10 text-white text-sm font-700 hover:bg-white/20">
                          <RotateCcw size={14} />Reset
                        </button>
                      </div>
                    </div>

                    {/* Scores table */}
                    <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                      <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
                        <h3 className="font-700 text-navy-800 flex items-center gap-2"><Star size={16} className="text-purple-500" />Scores Poomsae</h3>
                        <button onClick={() => { setScoreEntry({}); setShowScoreEntryModal(true); }}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-500 text-white text-sm font-600 hover:bg-purple-600">
                          <Plus size={14} />Ajouter score
                        </button>
                      </div>
                      {poomsaeScores.length === 0 ? (
                        <div className="p-8 text-center text-navy-400 text-sm">Aucun score enregistré</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="bg-navy-50">
                              <tr>
                                <th className="text-left px-4 py-3 text-xs font-700 text-navy-600">Athlète</th>
                                <th className="text-left px-4 py-3 text-xs font-700 text-navy-600">Poomsae</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Précision</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Présentation</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Déduction</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-navy-50">
                              {poomsaeScores.map(s => (
                                <tr key={s.id} className="hover:bg-navy-50/50">
                                  <td className="px-4 py-3">
                                    <div className="font-600 text-navy-800">{s.athlete_name}</div>
                                    {s.athlete_club && <div className="text-xs text-navy-400">{s.athlete_club}</div>}
                                  </td>
                                  <td className="px-4 py-3 text-navy-600">{s.poomsae_name || '—'}</td>
                                  <td className="px-3 py-3 text-center font-600 text-navy-700">{s.accuracy_score.toFixed(2)}</td>
                                  <td className="px-3 py-3 text-center font-600 text-navy-700">{s.presentation_score.toFixed(2)}</td>
                                  <td className="px-3 py-3 text-center font-600 text-red-500">-{s.deduction.toFixed(2)}</td>
                                  <td className="px-3 py-3 text-center">
                                    <span className="font-800 text-purple-700 text-base">{s.final_score?.toFixed(2)}</span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* ── CASSÉ scoring ────────────────────────────────────────── */}
                {activeBout.bout_type === 'casse' && (
                  <>
                    {/* Timer */}
                    <div className="bg-navy-900 rounded-2xl p-5 flex items-center justify-between">
                      <div className={`text-5xl font-900 font-mono ${activeBout.time_remaining_secs <= 30 ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                        {formatTime(activeBout.time_remaining_secs)}
                      </div>
                      <div className="flex gap-2">
                        <button onClick={toggleTimer}
                          className={`flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-700 ${activeBout.is_running ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-green-500 text-white hover:bg-green-600'}`}>
                          {activeBout.is_running ? <><Pause size={16} />Pause</> : <><Play size={16} />Démarrer</>}
                        </button>
                        <button onClick={resetBout} className="flex items-center gap-2 px-4 py-3 rounded-xl bg-white/10 text-white text-sm font-700 hover:bg-white/20">
                          <RotateCcw size={14} />Reset
                        </button>
                      </div>
                    </div>

                    {/* Scores table */}
                    <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                      <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
                        <h3 className="font-700 text-navy-800 flex items-center gap-2"><Zap size={16} className="text-amber-500" />Scores Casse</h3>
                        <button onClick={() => { setScoreEntry({}); setShowScoreEntryModal(true); }}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600">
                          <Plus size={14} />Ajouter score
                        </button>
                      </div>
                      {casseScores.length === 0 ? (
                        <div className="p-8 text-center text-navy-400 text-sm">Aucun score enregistré</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="bg-navy-50">
                              <tr>
                                <th className="text-left px-4 py-3 text-xs font-700 text-navy-600">Athlète</th>
                                <th className="text-left px-4 py-3 text-xs font-700 text-navy-600">Technique</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Puissance</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Technique</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Difficulté</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Déduction</th>
                                <th className="text-center px-3 py-3 text-xs font-700 text-navy-600">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-navy-50">
                              {casseScores.map(s => (
                                <tr key={s.id} className="hover:bg-navy-50/50">
                                  <td className="px-4 py-3">
                                    <div className="font-600 text-navy-800">{s.athlete_name}</div>
                                    {s.athlete_club && <div className="text-xs text-navy-400">{s.athlete_club}</div>}
                                  </td>
                                  <td className="px-4 py-3 text-navy-600">{s.technique_name || '—'}</td>
                                  <td className="px-3 py-3 text-center font-600 text-navy-700">{s.power_score.toFixed(2)}</td>
                                  <td className="px-3 py-3 text-center font-600 text-navy-700">{s.technique_score.toFixed(2)}</td>
                                  <td className="px-3 py-3 text-center font-600 text-navy-700">{s.difficulty_score.toFixed(2)}</td>
                                  <td className="px-3 py-3 text-center font-600 text-red-500">-{s.deduction.toFixed(2)}</td>
                                  <td className="px-3 py-3 text-center">
                                    <span className="font-800 text-amber-700 text-base">{s.final_score?.toFixed(2)}</span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── New Bout Modal ─────────────────────────────────────────────────── */}
      {showNewBoutModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">Nouveau combat</h2>
              <button onClick={() => setShowNewBoutModal(false)} className="p-2 rounded-xl hover:bg-navy-50">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {/* Type selector */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-2">Type de combat</label>
                <div className="flex gap-2">
                  {(['kyorugi', 'poomsae', 'casse'] as BoutType[]).map(t => (
                    <button key={t} onClick={() => setNewBout(p => ({ ...p, bout_type: t }))}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-700 border transition-all ${newBout.bout_type === t ? 'bg-navy-800 text-white border-navy-800' : 'bg-navy-50 text-navy-600 border-navy-200 hover:bg-navy-100'}`}>
                      {BOUT_TYPE_ICONS[t]}{BOUT_TYPE_LABELS[t]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                  <select value={newBout.competition_id || selectedComp || ''} onChange={e => setNewBout(p => ({ ...p, competition_id: e.target.value }))} className={inputClass}>
                    <option value="">Sélectionner...</option>
                    {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Tatami</label>
                  <input type="number" value={newBout.tatami_number || ''} onChange={e => setNewBout(p => ({ ...p, tatami_number: parseInt(e.target.value) }))} className={inputClass} placeholder="1" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom Tatami</label>
                  <input value={newBout.tatami_name || ''} onChange={e => setNewBout(p => ({ ...p, tatami_name: e.target.value }))} className={inputClass} placeholder="Ex: Tatami A" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
                  <input value={newBout.category_name || ''} onChange={e => setNewBout(p => ({ ...p, category_name: e.target.value }))} className={inputClass} placeholder="Ex: Senior H -80kg" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Tour / Round</label>
                  <input value={newBout.round_name || ''} onChange={e => setNewBout(p => ({ ...p, round_name: e.target.value }))} className={inputClass} placeholder="Ex: Finale" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Durée (secondes)</label>
                  <input type="number" value={newBout.duration_secs || 120} onChange={e => setNewBout(p => ({ ...p, duration_secs: parseInt(e.target.value), time_remaining_secs: parseInt(e.target.value) }))} className={inputClass} placeholder="120" />
                </div>
                {newBout.bout_type === 'kyorugi' && (
                  <>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Athlète Rouge</label>
                      <input value={newBout.red_athlete_name || ''} onChange={e => setNewBout(p => ({ ...p, red_athlete_name: e.target.value }))} className={inputClass} placeholder="Nom athlète rouge" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Club Rouge</label>
                      <input value={newBout.red_club || ''} onChange={e => setNewBout(p => ({ ...p, red_club: e.target.value }))} className={inputClass} placeholder="Club" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Athlète Bleu</label>
                      <input value={newBout.blue_athlete_name || ''} onChange={e => setNewBout(p => ({ ...p, blue_athlete_name: e.target.value }))} className={inputClass} placeholder="Nom athlète bleu" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Club Bleu</label>
                      <input value={newBout.blue_club || ''} onChange={e => setNewBout(p => ({ ...p, blue_club: e.target.value }))} className={inputClass} placeholder="Club" />
                    </div>
                  </>
                )}
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Arbitre / Juge</label>
                  <input value={newBout.referee_name || ''} onChange={e => setNewBout(p => ({ ...p, referee_name: e.target.value }))} className={inputClass} placeholder="Nom de l'arbitre" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => setShowNewBoutModal(false)} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={createBout} disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600 disabled:opacity-60">
                <Save size={14} />{saving ? 'Création...' : 'Créer le combat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Score Entry Modal (Poomsae / Casse) ───────────────────────────── */}
      {showScoreEntryModal && activeBout && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">
                {activeBout.bout_type === 'poomsae' ? 'Score Poomsae' : 'Score Casse'}
              </h2>
              <button onClick={() => { setShowScoreEntryModal(false); setScoreEntry({}); }} className="p-2 rounded-xl hover:bg-navy-50">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Athlète *</label>
                <input value={scoreEntry.athlete_name || ''} onChange={e => setScoreEntry(p => ({ ...p, athlete_name: e.target.value }))} className={inputClass} placeholder="Nom de l'athlète" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                <input value={scoreEntry.athlete_club || ''} onChange={e => setScoreEntry(p => ({ ...p, athlete_club: e.target.value }))} className={inputClass} placeholder="Club" />
              </div>
              {activeBout.bout_type === 'poomsae' && (
                <>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Poomsae</label>
                    <input value={scoreEntry.poomsae_name || ''} onChange={e => setScoreEntry(p => ({ ...p, poomsae_name: e.target.value }))} className={inputClass} placeholder="Ex: Taegeuk 5" />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Précision</label>
                      <input type="number" step="0.1" min="0" max="10" value={scoreEntry.accuracy_score || ''} onChange={e => setScoreEntry(p => ({ ...p, accuracy_score: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Présentation</label>
                      <input type="number" step="0.1" min="0" max="10" value={scoreEntry.presentation_score || ''} onChange={e => setScoreEntry(p => ({ ...p, presentation_score: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Déduction</label>
                      <input type="number" step="0.1" min="0" value={scoreEntry.deduction || ''} onChange={e => setScoreEntry(p => ({ ...p, deduction: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
                    </div>
                  </div>
                </>
              )}
              {activeBout.bout_type === 'casse' && (
                <>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Technique</label>
                    <input value={scoreEntry.technique_name || ''} onChange={e => setScoreEntry(p => ({ ...p, technique_name: e.target.value }))} className={inputClass} placeholder="Ex: Coup de pied retourné" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Puissance</label>
                      <input type="number" step="0.1" min="0" max="10" value={scoreEntry.power_score || ''} onChange={e => setScoreEntry(p => ({ ...p, power_score: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Technique</label>
                      <input type="number" step="0.1" min="0" max="10" value={scoreEntry.technique_score || ''} onChange={e => setScoreEntry(p => ({ ...p, technique_score: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Difficulté</label>
                      <input type="number" step="0.1" min="0" max="10" value={scoreEntry.difficulty_score || ''} onChange={e => setScoreEntry(p => ({ ...p, difficulty_score: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Déduction</label>
                      <input type="number" step="0.1" min="0" value={scoreEntry.deduction || ''} onChange={e => setScoreEntry(p => ({ ...p, deduction: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
                    </div>
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Juge</label>
                <input value={scoreEntry.judge_name || ''} onChange={e => setScoreEntry(p => ({ ...p, judge_name: e.target.value }))} className={inputClass} placeholder="Nom du juge" />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowScoreEntryModal(false); setScoreEntry({}); }} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={activeBout.bout_type === 'poomsae' ? savePoomsaeScore : saveCasseScore} disabled={saving || !scoreEntry.athlete_name}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-600 disabled:opacity-60 ${activeBout.bout_type === 'poomsae' ? 'bg-purple-500 hover:bg-purple-600' : 'bg-amber-500 hover:bg-amber-600'}`}>
                <CheckCircle size={14} />{saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
