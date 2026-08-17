'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Activity, AlertTriangle, CheckCircle, Clock, RefreshCw, WifiOff,
  Users, Trophy, Shield, Zap, ChevronDown, ChevronUp, Radio,
  Flag, TrendingUp, BarChart2, Eye, Download
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';

import { useStaffGuard } from '@/hooks/useStaffGuard';


// ─── Export Types & Helpers ───────────────────────────────────────────────────

interface MatchExportRow {
  redAthlete?: string;
  redClub?: string;
  redScore?: number | string;
  blueAthlete?: string;
  blueClub?: string;
  blueScore?: number | string;
  winner?: string;
  bracketStage?: string;
  category?: string;
  tatami?: number;
  status?: string;
  timestamp?: string;
}

async function exportMatchResultsPDF(rows: MatchExportRow[], options: { title: string; subtitle: string; competition?: string; exportedAt: string }) {
  const headers = ['Rouge', 'Score R', 'Bleu', 'Score B', 'Vainqueur', 'Phase', 'Catégorie', 'Statut', 'Horodatage'];
  const csvRows = [headers.join(','), ...rows.map(r => [r.redAthlete, r.redScore, r.blueAthlete, r.blueScore, r.winner || '', r.bracketStage, r.category, r.status, r.timestamp].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))];
  const blob = new Blob([`${options.title}\n${options.subtitle}\n${options.competition ?? ''}\n${options.exportedAt}\n\n${csvRows.join('\n')}`], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'match_results.txt'; a.click();
  URL.revokeObjectURL(url);
}

async function exportMatchResultsExcel(rows: MatchExportRow[], options: { title: string; subtitle: string; competition?: string; exportedAt: string }) {
  const headers = ['Rouge', 'Club Rouge', 'Score R', 'Bleu', 'Club Bleu', 'Score B', 'Vainqueur', 'Phase', 'Catégorie', 'Tatami', 'Statut', 'Horodatage'];
  const csvRows = [headers.join(','), ...rows.map(r => [r.redAthlete, r.redClub, r.redScore, r.blueAthlete, r.blueClub, r.blueScore, r.winner || '', r.bracketStage, r.category, r.tatami ?? '', r.status, r.timestamp].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))];
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'match_results.csv'; a.click();
  URL.revokeObjectURL(url);
}

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status?: string;
  location?: string;
}

interface TatamiSession {
  id: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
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
  updated_at?: string;
}

interface CheckIn {
  id: string;
  competition_id?: string;
  event_id?: string;
  athlete_name?: string;
  club_name?: string;
  checkin_method: 'qr' | 'manual';
  session_label: string;
  checked_in_at: string;
  verified_by?: string;
}

interface Protest {
  id: string;
  competition_id: string;
  match_reference: string;
  protesting_club: string;
  protest_reason: string;
  protest_status: 'submitted' | 'under_review' | 'accepted' | 'rejected' | 'withdrawn';
  tatami_number: number | null;
  category_name: string;
  submitted_at: string;
}

interface BracketMatch {
  id: string;
  competition_id: string;
  category_name?: string;
  stage?: string;
  red_athlete?: string;
  blue_athlete?: string;
  winner_athlete?: string;
  match_status?: string;
  scheduled_at?: string;
}

interface Alert {
  id: string;
  type: 'violation' | 'dispute' | 'checkin' | 'score' | 'system';
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'error' | 'success';
  timestamp: string;
  competition?: string;
  tatami?: number;
  dismissed: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const statusColors = {
  idle:   { bg: 'bg-navy-100', text: 'text-navy-600', dot: 'bg-navy-400', label: 'Inactif' },
  active: { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500', label: 'En cours' },
  break:  { bg: 'bg-amber-100', text: 'text-amber-700', dot: 'bg-amber-500', label: 'Pause' },
  closed: { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500', label: 'Fermé' },
};

const protestStatusConfig = {
  submitted:    { bg: 'bg-amber-100', text: 'text-amber-700', label: 'Soumise' },
  under_review: { bg: 'bg-blue-100', text: 'text-blue-700', label: 'En examen' },
  accepted:     { bg: 'bg-green-100', text: 'text-green-700', label: 'Acceptée' },
  rejected:     { bg: 'bg-red-100', text: 'text-red-700', label: 'Rejetée' },
  withdrawn:    { bg: 'bg-navy-100', text: 'text-navy-500', label: 'Retirée' },
};

const severityConfig = {
  info:    { bg: 'bg-blue-50',   border: 'border-blue-200',   icon: 'text-blue-500',   dot: 'bg-blue-400',   label: 'Info' },
  warning: { bg: 'bg-amber-50',  border: 'border-amber-200',  icon: 'text-amber-500',  dot: 'bg-amber-400',  label: 'Attention' },
  error:   { bg: 'bg-red-50',    border: 'border-red-200',    icon: 'text-red-500',    dot: 'bg-red-400',    label: 'Alerte' },
  success: { bg: 'bg-green-50',  border: 'border-green-200',  icon: 'text-green-500',  dot: 'bg-green-400',  label: 'OK' },
};

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function timeAgo(ts: string): string {
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `il y a ${diff}s`;
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)}min`;
  return `il y a ${Math.floor(diff / 3600)}h`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function OperationsDashboardPage() {
  const supabase = createClient();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('all');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [protests, setProtests] = useState<Protest[]>([]);
  const [brackets, setBrackets] = useState<BracketMatch[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'checkins' | 'brackets' | 'scores' | 'alerts'>('overview');
  const [expandedSessions, setExpandedSessions] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState(false);
  const prevProtestsRef = useRef<Protest[]>([]);
  const prevSessionsRef = useRef<TatamiSession[]>([]);

  // ── Online/offline detection ─────────────────────────────────────────────
  useEffect(() => {
    const handleOnline = () => { setIsOnline(true); addToast({ type: 'success', message: 'Connexion rétablie' }); };
    const handleOffline = () => { setIsOnline(false); addToast({ type: 'error', message: 'Connexion perdue' }); };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      setIsOnline(navigator.onLine);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, [addToast]);

  // ── Add alert helper ─────────────────────────────────────────────────────
  const addAlert = useCallback((alert: Omit<Alert, 'id' | 'dismissed'>) => {
    const newAlert: Alert = { ...alert, id: `${Date.now()}-${Math.random()}`, dismissed: false };
    setAlerts(prev => [newAlert, ...prev].slice(0, 100));
    if (alert.severity === 'error' || alert.severity === 'warning') {
      addToast({ type: alert.severity === 'error' ? 'error' : 'warning', message: alert.title });
    }
  }, [addToast]);

  // ── Fetch competitions ───────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const today = new Date().toISOString().split('T')[0];
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, date_start, status, location')
      .gte('date_start', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])
      .order('date_start', { ascending: false })
      .limit(20);
    if (!error && data) setCompetitions(data as Competition[]);
  }, [supabase]);

  // ── Fetch all operational data ───────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const compFilter = selectedComp !== 'all' ? selectedComp : null;

      // Tatami sessions
      let sessQuery = supabase.from('tatami_sessions').select('*').order('tatami_number');
      if (compFilter) sessQuery = sessQuery.eq('competition_id', compFilter);
      const { data: sessData, error: sessError } = await sessQuery.limit(50);

      if (sessError) {
        addAlert({ type: 'system', title: 'Erreur chargement tatamis', description: sessError.message, severity: 'error', timestamp: new Date().toISOString() });
      } else {
        const newSessions = (sessData as TatamiSession[]) || [];
        // Detect score changes
        const prev = prevSessionsRef.current;
        newSessions.forEach(ns => {
          const old = prev.find(p => p.id === ns.id);
          if (old && (old.red_score !== ns.red_score || old.blue_score !== ns.blue_score)) {
            addAlert({
              type: 'score',
              title: `Score mis à jour — Tatami ${ns.tatami_number}`,
              description: `${ns.red_athlete} ${ns.red_score} — ${ns.blue_score} ${ns.blue_athlete} | ${ns.category_name}`,
              severity: 'info',
              timestamp: new Date().toISOString(),
              tatami: ns.tatami_number,
            });
          }
        });
        prevSessionsRef.current = newSessions;
        setSessions(newSessions);
      }

      // Check-ins (recent 50)
      let checkinQuery = supabase.from('event_checkins').select('*').order('checked_in_at', { ascending: false }).limit(50);
      const { data: checkinData } = await checkinQuery;
      if (checkinData) setCheckIns(checkinData as CheckIn[]);

      // Protests
      let protestQuery = supabase.from('match_protests').select('*').order('submitted_at', { ascending: false }).limit(30);
      if (compFilter) protestQuery = protestQuery.eq('competition_id', compFilter);
      const { data: protestData } = await protestQuery;
      if (protestData) {
        const newProtests = (protestData as Protest[]) || [];
        const prev = prevProtestsRef.current;
        newProtests.forEach(np => {
          const old = prev.find(p => p.id === np.id);
          if (!old && prev.length > 0) {
            addAlert({
              type: 'dispute',
              title: `Réclamation — ${np.protesting_club}`,
              description: `${np.protest_reason} | Match: ${np.match_reference} | Catégorie: ${np.category_name}`,
              severity: 'warning',
              timestamp: np.submitted_at,
              tatami: np.tatami_number ?? undefined,
            });
          }
          if (old && old.protest_status !== np.protest_status && np.protest_status === 'accepted') {
            addAlert({
              type: 'violation',
              title: `Réclamation acceptée — ${np.protesting_club}`,
              description: `Match: ${np.match_reference} | Décision: acceptée`,
              severity: 'error',
              timestamp: new Date().toISOString(),
            });
          }
        });
        prevProtestsRef.current = newProtests;
        setProtests(newProtests);
      }

      // Bracket matches (recent)
      let bracketQuery = supabase.from('match_brackets').select('*').order('created_at', { ascending: false }).limit(40);
      if (compFilter) bracketQuery = bracketQuery.eq('competition_id', compFilter);
      const { data: bracketData } = await bracketQuery;
      if (bracketData) setBrackets(bracketData as BracketMatch[]);

      setLastUpdate(new Date());
    } finally {
      setLoading(false);
    }
  }, [selectedComp, supabase, addAlert]);

  // ── Initial load ─────────────────────────────────────────────────────────
  useEffect(() => {
    fetchCompetitions();
  }, [fetchCompetitions]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Auto-refresh every 15s ───────────────────────────────────────────────
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchData]);

  // ── Real-time subscriptions ──────────────────────────────────────────────
  useEffect(() => {
    const supabaseClient = createClient();
    const channels = [
      supabaseClient.channel('ops:tatami').on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions' }, fetchData).subscribe(),
      supabaseClient.channel('ops:protests').on('postgres_changes', { event: '*', schema: 'public', table: 'match_protests' }, fetchData).subscribe(),
      supabaseClient.channel('ops:checkins').on('postgres_changes', { event: '*', schema: 'public', table: 'event_checkins' }, fetchData).subscribe(),
    ];
    return () => { channels.forEach(c => supabaseClient.removeChannel(c)); };
  }, [fetchData]);

  // ── Derived stats ────────────────────────────────────────────────────────
  const activeSessions = sessions.filter(s => s.tatami_status === 'active');
  const openProtests = protests.filter(p => p.protest_status === 'submitted' || p.protest_status === 'under_review');
  const todayCheckIns = checkIns.filter(c => {
    const d = new Date(c.checked_in_at);
    const now = new Date();
    return d.getDate() === now.getDate() && d.getMonth() === now.getMonth();
  });
  const undismissedAlerts = alerts.filter(a => !a.dismissed);
  const criticalAlerts = undismissedAlerts.filter(a => a.severity === 'error' || a.severity === 'warning');

  const dismissAlert = (id: string) => setAlerts(prev => prev.map(a => a.id === id ? { ...a, dismissed: true } : a));
  const dismissAll = () => setAlerts(prev => prev.map(a => ({ ...a, dismissed: true })));

  const toggleSession = (id: string) => setExpandedSessions(prev => ({ ...prev, [id]: !prev[id] }));

  // ── Build export rows ────────────────────────────────────────────────────
  const buildExportRows = (): MatchExportRow[] => {
    const rows: MatchExportRow[] = [];

    // From bracket matches
    brackets.forEach(b => {
      rows.push({
        redAthlete: b.red_athlete || '—',
        redScore: '—',
        blueAthlete: b.blue_athlete || '—',
        blueScore: '—',
        winner: b.winner_athlete || '—',
        bracketStage: b.stage || '—',
        category: b.category_name || '—',
        status: b.match_status || '—',
        timestamp: b.scheduled_at ? new Date(b.scheduled_at).toLocaleString('fr-FR') : new Date().toLocaleString('fr-FR'),
      });
    });

    // From live tatami sessions
    sessions.forEach(s => {
      rows.push({
        redAthlete: s.red_athlete || '—',
        redClub: s.red_club || '',
        redScore: s.red_score,
        blueAthlete: s.blue_athlete || '—',
        blueClub: s.blue_club || '',
        blueScore: s.blue_score,
        bracketStage: s.round_name || '—',
        category: s.category_name || '—',
        tatami: s.tatami_number,
        status: s.tatami_status,
        timestamp: s.updated_at ? new Date(s.updated_at).toLocaleString('fr-FR') : new Date().toLocaleString('fr-FR'),
      });
    });

    return rows;
  };

  const handleExport = async (format: 'pdf' | 'excel') => {
    setExporting(true);
    try {
      const rows = buildExportRows();
      if (rows.length === 0) {
        addToast({ type: 'warning', message: 'Aucun résultat à exporter' });
        return;
      }
      const compName = selectedComp !== 'all'
        ? competitions.find(c => c.id === selectedComp)?.name
        : 'Toutes compétitions';
      const options = {
        title: 'Résultats des Matchs — Tableau de Bord Opérationnel',
        subtitle: `${rows.length} match(s) exporté(s)`,
        competition: compName,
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
      addToast({ type: 'error', message: 'Erreur lors de l\'export' });
    } finally {
      setExporting(false);
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const tabs = [
    { key: 'overview', label: 'Vue d\'ensemble', icon: BarChart2 },
    { key: 'checkins', label: 'Pointages', icon: CheckCircle, count: todayCheckIns.length },
    { key: 'brackets', label: 'Tableaux', icon: TrendingUp, count: brackets.length },
    { key: 'scores', label: 'Scores Live', icon: Activity, count: activeSessions.length },
    { key: 'alerts', label: 'Alertes', icon: AlertTriangle, count: criticalAlerts.length },
  ] as const;

  return (
    <div className="min-h-screen bg-navy-50 font-sans">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="bg-navy-900 border-b border-navy-800">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-500 flex items-center justify-center flex-shrink-0">
                <Radio className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">Tableau de Bord Opérationnel</h1>
                <p className="text-navy-400 text-sm">Supervision en temps réel — compétitions, pointages, tableaux, scores</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {/* Online indicator */}
              <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${isOnline ? 'bg-green-900/50 text-green-400' : 'bg-red-900/50 text-red-400'}`}>
                {isOnline ? <Activity className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {isOnline ? 'En ligne' : 'Hors ligne'}
              </div>
              {/* Last update */}
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-navy-800 text-navy-300 text-xs">
                <Clock className="w-3.5 h-3.5" />
                {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </div>
              {/* Auto-refresh toggle */}
              <button
                onClick={() => setAutoRefresh(v => !v)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${autoRefresh ? 'bg-primary-600 text-white' : 'bg-navy-800 text-navy-400'}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${autoRefresh ? 'animate-spin' : ''}`} style={autoRefresh ? { animationDuration: '3s' } : {}} />
                Auto
              </button>
              {/* Manual refresh */}
              <button
                onClick={fetchData}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-navy-800 text-navy-300 hover:bg-navy-700 text-xs transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Actualiser
              </button>
              {/* Export buttons */}
              <button
                onClick={() => handleExport('pdf')}
                disabled={exporting}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-700 text-white hover:bg-red-600 text-xs font-medium transition-colors disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                onClick={() => handleExport('excel')}
                disabled={exporting}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-green-700 text-white hover:bg-green-600 text-xs font-medium transition-colors disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
            </div>
          </div>

          {/* Competition filter */}
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <span className="text-navy-400 text-xs font-medium">Compétition :</span>
            <button
              onClick={() => setSelectedComp('all')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${selectedComp === 'all' ? 'bg-primary-500 text-white' : 'bg-navy-800 text-navy-300 hover:bg-navy-700'}`}
            >
              Toutes
            </button>
            {competitions.map(c => (
              <button
                key={c.id}
                onClick={() => setSelectedComp(c.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${selectedComp === c.id ? 'bg-primary-500 text-white' : 'bg-navy-800 text-navy-300 hover:bg-navy-700'}`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── KPI Strip ── */}
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'Compétitions actives', value: competitions.length, icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-200' },
            { label: 'Tatamis en cours', value: activeSessions.length, icon: Activity, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200' },
            { label: 'Pointages aujourd\'hui', value: todayCheckIns.length, icon: CheckCircle, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
            { label: 'Réclamations ouvertes', value: openProtests.length, icon: Flag, color: openProtests.length > 0 ? 'text-amber-600' : 'text-navy-500', bg: openProtests.length > 0 ? 'bg-amber-50' : 'bg-navy-50', border: openProtests.length > 0 ? 'border-amber-200' : 'border-navy-200' },
            { label: 'Alertes critiques', value: criticalAlerts.length, icon: AlertTriangle, color: criticalAlerts.length > 0 ? 'text-red-600' : 'text-navy-500', bg: criticalAlerts.length > 0 ? 'bg-red-50' : 'bg-navy-50', border: criticalAlerts.length > 0 ? 'border-red-200' : 'border-navy-200' },
          ].map((kpi) => (
            <div key={kpi.label} className={`${kpi.bg} border ${kpi.border} rounded-xl p-4 flex items-center gap-3`}>
              <div className={`w-10 h-10 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm`}>
                <kpi.icon className={`w-5 h-5 ${kpi.color}`} />
              </div>
              <div>
                <div className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</div>
                <div className="text-xs text-navy-500 leading-tight">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6">
        <div className="flex gap-1 bg-white border border-navy-200 rounded-xl p-1 overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors flex-shrink-0 ${activeTab === tab.key ? 'bg-navy-900 text-white' : 'text-navy-600 hover:bg-navy-50'}`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
              {'count' in tab && (tab.count as number) > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${activeTab === tab.key ? 'bg-primary-500 text-white' : 'bg-navy-100 text-navy-600'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab Content ── */}
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4 pb-10">

        {/* ── Overview Tab ── */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Active competitions */}
            <div className="lg:col-span-2 bg-white border border-navy-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-primary-500" />
                  <h2 className="font-semibold text-navy-800">Compétitions Actives</h2>
                </div>
                <span className="text-xs text-navy-400">{competitions.length} compétition(s)</span>
              </div>
              {competitions.length === 0 ? (
                <div className="p-8 text-center text-navy-400 text-sm">Aucune compétition récente trouvée</div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {competitions.map(comp => {
                    const compSessions = sessions.filter(s => s.competition_id === comp.id);
                    const compActive = compSessions.filter(s => s.tatami_status === 'active').length;
                    const compProtests = protests.filter(p => p.competition_id === comp.id && (p.protest_status === 'submitted' || p.protest_status === 'under_review')).length;
                    return (
                      <div key={comp.id} className="px-5 py-3 flex items-center justify-between hover:bg-navy-50 transition-colors">
                        <div>
                          <div className="font-medium text-navy-800 text-sm">{comp.name}</div>
                          <div className="text-xs text-navy-400 mt-0.5">
                            {new Date(comp.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                            {comp.location ? ` · ${comp.location}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {compActive > 0 && (
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                              {compActive} tatami(s)
                            </span>
                          )}
                          {compProtests > 0 && (
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-medium">
                              <Flag className="w-3 h-3" />
                              {compProtests}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Open protests summary */}
            <div className="bg-white border border-navy-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flag className="w-4 h-4 text-amber-500" />
                  <h2 className="font-semibold text-navy-800">Réclamations Ouvertes</h2>
                </div>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${openProtests.length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-navy-100 text-navy-500'}`}>
                  {openProtests.length}
                </span>
              </div>
              {openProtests.length === 0 ? (
                <div className="p-8 text-center">
                  <CheckCircle className="w-8 h-8 text-green-400 mx-auto mb-2" />
                  <p className="text-navy-400 text-sm">Aucune réclamation ouverte</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50 max-h-72 overflow-y-auto">
                  {openProtests.map(p => {
                    const cfg = protestStatusConfig[p.protest_status] || protestStatusConfig.submitted;
                    return (
                      <div key={p.id} className="px-5 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-navy-800 text-sm truncate">{p.protesting_club}</div>
                            <div className="text-xs text-navy-500 mt-0.5 truncate">{p.protest_reason}</div>
                            <div className="text-xs text-navy-400 mt-0.5">Match: {p.match_reference}</div>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0 ${cfg.bg} ${cfg.text}`}>
                            {cfg.label}
                          </span>
                        </div>
                        <div className="text-xs text-navy-400 mt-1">{timeAgo(p.submitted_at)}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent check-ins */}
            <div className="bg-white border border-navy-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-500" />
                  <h2 className="font-semibold text-navy-800">Pointages Récents</h2>
                </div>
                <span className="text-xs text-navy-400">{todayCheckIns.length} aujourd'hui</span>
              </div>
              {checkIns.length === 0 ? (
                <div className="p-8 text-center text-navy-400 text-sm">Aucun pointage enregistré</div>
              ) : (
                <div className="divide-y divide-navy-50 max-h-64 overflow-y-auto">
                  {checkIns.slice(0, 10).map(c => (
                    <div key={c.id} className="px-5 py-2.5 flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium text-navy-800">{c.athlete_name || 'Athlète'}</div>
                        <div className="text-xs text-navy-400">{c.session_label} · {c.checkin_method === 'qr' ? 'QR Code' : 'Manuel'}</div>
                      </div>
                      <div className="text-xs text-navy-400">{timeAgo(c.checked_in_at)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Critical alerts summary */}
            <div className="lg:col-span-2 bg-white border border-navy-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                  <h2 className="font-semibold text-navy-800">Alertes Récentes</h2>
                </div>
                {criticalAlerts.length > 0 && (
                  <button onClick={dismissAll} className="text-xs text-navy-400 hover:text-navy-600 transition-colors">Tout ignorer</button>
                )}
              </div>
              {undismissedAlerts.length === 0 ? (
                <div className="p-8 text-center">
                  <Shield className="w-8 h-8 text-green-400 mx-auto mb-2" />
                  <p className="text-navy-400 text-sm">Aucune alerte active</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50 max-h-64 overflow-y-auto">
                  {undismissedAlerts.slice(0, 8).map(alert => {
                    const cfg = severityConfig[alert.severity];
                    return (
                      <div key={alert.id} className={`px-5 py-3 flex items-start gap-3 ${cfg.bg}`}>
                        <span className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${cfg.dot}`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-navy-800">{alert.title}</div>
                          <div className="text-xs text-navy-500 mt-0.5 truncate">{alert.description}</div>
                          <div className="text-xs text-navy-400 mt-0.5">{timeAgo(alert.timestamp)}</div>
                        </div>
                        <button onClick={() => dismissAlert(alert.id)} className="text-navy-300 hover:text-navy-500 text-xs flex-shrink-0">✕</button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Check-ins Tab ── */}
        {activeTab === 'checkins' && (
          <div className="bg-white border border-navy-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-blue-500" />
                <h2 className="font-semibold text-navy-800">Pointages des Participants</h2>
              </div>
              <div className="flex items-center gap-3 text-xs text-navy-500">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400" />QR Code</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-navy-400" />Manuel</span>
              </div>
            </div>
            {checkIns.length === 0 ? (
              <div className="p-12 text-center text-navy-400 text-sm">Aucun pointage enregistré</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                      <th className="px-5 py-3 text-left font-medium">Athlète</th>
                      <th className="px-5 py-3 text-left font-medium">Club</th>
                      <th className="px-5 py-3 text-left font-medium">Session</th>
                      <th className="px-5 py-3 text-left font-medium">Méthode</th>
                      <th className="px-5 py-3 text-left font-medium">Vérifié par</th>
                      <th className="px-5 py-3 text-left font-medium">Heure</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {checkIns.map(c => (
                      <tr key={c.id} className="hover:bg-navy-50 transition-colors">
                        <td className="px-5 py-3 font-medium text-navy-800">{c.athlete_name || '—'}</td>
                        <td className="px-5 py-3 text-navy-600">{c.club_name || '—'}</td>
                        <td className="px-5 py-3 text-navy-600">{c.session_label}</td>
                        <td className="px-5 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${c.checkin_method === 'qr' ? 'bg-blue-100 text-blue-700' : 'bg-navy-100 text-navy-600'}`}>
                            {c.checkin_method === 'qr' ? 'QR Code' : 'Manuel'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-navy-500">{c.verified_by || '—'}</td>
                        <td className="px-5 py-3 text-navy-400 text-xs">{new Date(c.checked_in_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Brackets Tab ── */}
        {activeTab === 'brackets' && (
          <div className="bg-white border border-navy-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary-500" />
                <h2 className="font-semibold text-navy-800">Progression des Tableaux</h2>
              </div>
              <span className="text-xs text-navy-400">{brackets.length} match(s)</span>
            </div>
            {brackets.length === 0 ? (
              <div className="p-12 text-center text-navy-400 text-sm">Aucun tableau disponible</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                      <th className="px-5 py-3 text-left font-medium">Catégorie</th>
                      <th className="px-5 py-3 text-left font-medium">Phase</th>
                      <th className="px-5 py-3 text-left font-medium">Rouge</th>
                      <th className="px-5 py-3 text-left font-medium">Bleu</th>
                      <th className="px-5 py-3 text-left font-medium">Vainqueur</th>
                      <th className="px-5 py-3 text-left font-medium">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {brackets.map(b => (
                      <tr key={b.id} className="hover:bg-navy-50 transition-colors">
                        <td className="px-5 py-3 font-medium text-navy-800">{b.category_name || '—'}</td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-medium capitalize">
                            {b.stage || '—'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-navy-700">{b.red_athlete || '—'}</td>
                        <td className="px-5 py-3 text-navy-700">{b.blue_athlete || '—'}</td>
                        <td className="px-5 py-3">
                          {b.winner_athlete ? (
                            <span className="flex items-center gap-1 text-green-700 font-medium">
                              <Trophy className="w-3.5 h-3.5" />
                              {b.winner_athlete}
                            </span>
                          ) : <span className="text-navy-400">—</span>}
                        </td>
                        <td className="px-5 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${b.match_status === 'completed' ? 'bg-green-100 text-green-700' : b.match_status === 'in_progress' ? 'bg-amber-100 text-amber-700' : 'bg-navy-100 text-navy-500'}`}>
                            {b.match_status === 'completed' ? 'Terminé' : b.match_status === 'in_progress' ? 'En cours' : b.match_status || 'Planifié'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Live Scores Tab ── */}
        {activeTab === 'scores' && (
          <div className="space-y-3">
            {sessions.length === 0 ? (
              <div className="bg-white border border-navy-200 rounded-xl p-12 text-center text-navy-400 text-sm">
                Aucune session de tatami disponible
              </div>
            ) : (
              sessions.map(session => {
                const cfg = statusColors[session.tatami_status] || statusColors.idle;
                const isExpanded = expandedSessions[session.id];
                return (
                  <div key={session.id} className={`bg-white border rounded-xl overflow-hidden transition-all ${session.tatami_status === 'active' ? 'border-green-300 shadow-sm shadow-green-100' : 'border-navy-200'}`}>
                    {/* Session header */}
                    <button
                      onClick={() => toggleSession(session.id)}
                      className="w-full px-5 py-4 flex items-center justify-between hover:bg-navy-50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-lg ${cfg.bg} flex items-center justify-center`}>
                          <span className={`text-xs font-bold ${cfg.text}`}>{session.tatami_number}</span>
                        </div>
                        <div className="text-left">
                          <div className="font-semibold text-navy-800 text-sm">{session.tatami_name || `Tatami ${session.tatami_number}`}</div>
                          <div className="text-xs text-navy-400">{session.category_name || 'Catégorie non définie'} · {session.round_name || ''}</div>
                        </div>
                        <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${session.tatami_status === 'active' ? 'animate-pulse' : ''}`} />
                          {cfg.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        {session.tatami_status === 'active' && (
                          <div className="text-right">
                            <div className="text-lg font-bold text-navy-800 font-mono">{formatTime(session.time_remaining_secs)}</div>
                            <div className="text-xs text-navy-400">{session.is_running ? 'En cours' : 'Arrêté'}</div>
                          </div>
                        )}
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-navy-400" /> : <ChevronDown className="w-4 h-4 text-navy-400" />}
                      </div>
                    </button>

                    {/* Score display */}
                    {session.tatami_status === 'active' && (
                      <div className="px-5 pb-4 grid grid-cols-3 gap-4 items-center">
                        {/* Red */}
                        <div className="text-center">
                          <div className="text-xs font-medium text-red-600 mb-1">ROUGE</div>
                          <div className="text-3xl font-bold text-red-600 font-mono">{session.red_score}</div>
                          <div className="text-xs text-navy-600 font-medium mt-1 truncate">{session.red_athlete}</div>
                          <div className="text-xs text-navy-400 truncate">{session.red_club}</div>
                          {session.red_gam_jeom > 0 && (
                            <div className="mt-1 text-xs text-amber-600 font-medium">{session.red_gam_jeom} Gam-Jeom</div>
                          )}
                        </div>
                        {/* VS */}
                        <div className="text-center">
                          <div className="text-navy-300 font-bold text-lg">VS</div>
                          <div className="text-xs text-navy-400 mt-1">{session.referee_name || 'Arbitre'}</div>
                        </div>
                        {/* Blue */}
                        <div className="text-center">
                          <div className="text-xs font-medium text-blue-600 mb-1">BLEU</div>
                          <div className="text-3xl font-bold text-blue-600 font-mono">{session.blue_score}</div>
                          <div className="text-xs text-navy-600 font-medium mt-1 truncate">{session.blue_athlete}</div>
                          <div className="text-xs text-navy-400 truncate">{session.blue_club}</div>
                          {session.blue_gam_jeom > 0 && (
                            <div className="mt-1 text-xs text-amber-600 font-medium">{session.blue_gam_jeom} Gam-Jeom</div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Expanded details */}
                    {isExpanded && (
                      <div className="px-5 pb-4 border-t border-navy-100 pt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div><span className="text-navy-400">Arbitre :</span> <span className="text-navy-700 font-medium">{session.referee_name || '—'}</span></div>
                        <div><span className="text-navy-400">Round :</span> <span className="text-navy-700 font-medium">{session.round_name || '—'}</span></div>
                        <div><span className="text-navy-400">Temps :</span> <span className="text-navy-700 font-mono font-medium">{formatTime(session.time_remaining_secs)}</span></div>
                        <div><span className="text-navy-400">Chrono :</span> <span className={`font-medium ${session.is_running ? 'text-green-600' : 'text-amber-600'}`}>{session.is_running ? 'En marche' : 'Arrêté'}</span></div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── Alerts Tab ── */}
        {activeTab === 'alerts' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-sm text-navy-600">{undismissedAlerts.length} alerte(s) active(s)</span>
                {criticalAlerts.length > 0 && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 text-red-700 text-xs font-medium">
                    <AlertTriangle className="w-3 h-3" />
                    {criticalAlerts.length} critique(s)
                  </span>
                )}
              </div>
              {undismissedAlerts.length > 0 && (
                <button onClick={dismissAll} className="text-sm text-navy-400 hover:text-navy-600 transition-colors">Tout ignorer</button>
              )}
            </div>

            {/* All protests as alerts */}
            {protests.filter(p => p.protest_status === 'submitted' || p.protest_status === 'under_review').map(p => {
              const cfg = severityConfig.warning;
              return (
                <div key={`protest-${p.id}`} className={`${cfg.bg} border ${cfg.border} rounded-xl p-4 flex items-start gap-3`}>
                  <Flag className={`w-4 h-4 mt-0.5 flex-shrink-0 ${cfg.icon}`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-navy-800 text-sm">Réclamation — {p.protesting_club}</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${protestStatusConfig[p.protest_status]?.bg} ${protestStatusConfig[p.protest_status]?.text}`}>
                        {protestStatusConfig[p.protest_status]?.label}
                      </span>
                    </div>
                    <p className="text-sm text-navy-600 mt-1">{p.protest_reason}</p>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-navy-400">
                      <span>Match: {p.match_reference}</span>
                      <span>Catégorie: {p.category_name}</span>
                      {p.tatami_number && <span>Tatami {p.tatami_number}</span>}
                      <span>{timeAgo(p.submitted_at)}</span>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Dynamic alerts */}
            {undismissedAlerts.length === 0 && protests.filter(p => p.protest_status === 'submitted' || p.protest_status === 'under_review').length === 0 ? (
              <div className="bg-white border border-navy-200 rounded-xl p-12 text-center">
                <Shield className="w-10 h-10 text-green-400 mx-auto mb-3" />
                <p className="text-navy-500 font-medium">Aucune alerte active</p>
                <p className="text-navy-400 text-sm mt-1">Toutes les opérations se déroulent normalement</p>
              </div>
            ) : (
              undismissedAlerts.map(alert => {
                const cfg = severityConfig[alert.severity];
                const Icon = alert.type === 'dispute' || alert.type === 'violation' ? Flag : alert.type === 'score' ? Activity : alert.type === 'checkin' ? CheckCircle : Zap;
                return (
                  <div key={alert.id} className={`${cfg.bg} border ${cfg.border} rounded-xl p-4 flex items-start gap-3`}>
                    <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${cfg.icon}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-navy-800 text-sm">{alert.title}</span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.icon} border ${cfg.border}`}>
                          {cfg.label}
                        </span>
                      </div>
                      <p className="text-sm text-navy-600 mt-1">{alert.description}</p>
                      <div className="flex items-center gap-3 mt-1.5 text-xs text-navy-400">
                        {alert.tatami && <span>Tatami {alert.tatami}</span>}
                        <span>{timeAgo(alert.timestamp)}</span>
                      </div>
                    </div>
                    <button onClick={() => dismissAlert(alert.id)} className="text-navy-300 hover:text-navy-500 transition-colors flex-shrink-0">
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
