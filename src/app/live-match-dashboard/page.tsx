'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Activity, Monitor, Shield, AlertTriangle, RefreshCw, WifiOff, ChevronDown, ChevronUp, Radio } from 'lucide-react';

import { useStaffGuard } from '@/hooks/useStaffGuard';

export const dynamic = 'force-dynamic';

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
  round_number: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string;
  round_name: string;
  referee_name: string;
  updated_at?: string;
}

interface RefereeAssignment {
  id: string;
  competition_id: string;
  referee_name: string;
  referee_role: string;
  tatami_number: number | null;
  session_label: string;
  assignment_status: string;
}

interface Protest {
  id: string;
  competition_id: string;
  match_reference: string;
  protesting_club: string;
  protest_reason: string;
  protest_status: string;
  tatami_number: number | null;
  category_name: string;
  submitted_at: string;
}

interface TimelineEvent {
  id: string;
  type: 'score_update' | 'protest' | 'session_change' | 'referee_assigned' | 'match_start' | 'match_end';
  tatami?: number;
  title: string;
  description: string;
  timestamp: string;
  severity: 'info' | 'warning' | 'success' | 'error';
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
}

const statusColors = {
  idle:   { bg: 'bg-navy-100', text: 'text-navy-600', dot: 'bg-navy-400' },
  active: { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500' },
  break:  { bg: 'bg-amber-100', text: 'text-amber-700', dot: 'bg-amber-500' },
  closed: { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500' },
};

const statusLabels = { idle: 'Inactif', active: 'En cours', break: 'Pause', closed: 'Fermé' };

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

const severityConfig = {
  info:    { bg: 'bg-blue-50',   border: 'border-blue-200',   icon: 'text-blue-500',   dot: 'bg-blue-400' },
  warning: { bg: 'bg-amber-50',  border: 'border-amber-200',  icon: 'text-amber-500',  dot: 'bg-amber-400' },
  success: { bg: 'bg-green-50',  border: 'border-green-200',  icon: 'text-green-500',  dot: 'bg-green-400' },
  error:   { bg: 'bg-red-50',    border: 'border-red-200',    icon: 'text-red-500',    dot: 'bg-red-400' },
};

export default function LiveMatchDashboardPage() {
  const supabase = createClient();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [referees, setReferees] = useState<RefereeAssignment[]>([]);
  const [protests, setProtests] = useState<Protest[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [expandedTatami, setExpandedTatami] = useState<Record<string, boolean>>({});
  const [autoRefresh, setAutoRefresh] = useState(true);
  const prevSessionsRef = useRef<TatamiSession[]>([]);
  const prevProtestsRef = useRef<Protest[]>([]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const addTimelineEvent = useCallback((event: Omit<TimelineEvent, 'id'>) => {
    const newEvent: TimelineEvent = { ...event, id: `${Date.now()}-${Math.random()}` };
    setTimeline(prev => [newEvent, ...prev].slice(0, 50));
  }, []);

  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const [sessRes, refRes, protRes] = await Promise.all([
      supabase.from('tatami_sessions').select('*').eq('competition_id', selectedComp).order('tatami_number'),
      supabase.from('referee_assignments').select('*').eq('competition_id', selectedComp).order('tatami_number'),
      supabase.from('match_protests').select('*').eq('competition_id', selectedComp).order('submitted_at', { ascending: false }),
    ]);

    if (sessRes.error) addToast({ type: 'error', message: sessRes.error.message });
    else {
      const newSessions = (sessRes.data as TatamiSession[]) || [];
      // Detect changes for timeline
      const prev = prevSessionsRef.current;
      newSessions.forEach(ns => {
        const old = prev.find(p => p.id === ns.id);
        if (old) {
          if (old.tatami_status !== ns.tatami_status) {
            addTimelineEvent({
              type: ns.tatami_status === 'active' ? 'match_start' : ns.tatami_status === 'closed' ? 'match_end' : 'session_change',
              tatami: ns.tatami_number,
              title: `Tatami ${ns.tatami_number} — ${statusLabels[ns.tatami_status]}`,
              description: ns.category_name ? `Catégorie: ${ns.category_name}` : 'Changement de statut',
              timestamp: new Date().toISOString(),
              severity: ns.tatami_status === 'active' ? 'success' : ns.tatami_status === 'closed' ? 'info' : 'warning',
            });
          }
          if (old.red_score !== ns.red_score || old.blue_score !== ns.blue_score) {
            addTimelineEvent({
              type: 'score_update',
              tatami: ns.tatami_number,
              title: `Score mis à jour — Tatami ${ns.tatami_number}`,
              description: `${ns.red_athlete} ${ns.red_score} — ${ns.blue_score} ${ns.blue_athlete}`,
              timestamp: new Date().toISOString(),
              severity: 'info',
            });
          }
        } else if (prev.length > 0) {
          addTimelineEvent({
            type: 'session_change',
            tatami: ns.tatami_number,
            title: `Nouveau tatami activé — Tatami ${ns.tatami_number}`,
            description: ns.tatami_name,
            timestamp: new Date().toISOString(),
            severity: 'info',
          });
        }
      });
      prevSessionsRef.current = newSessions;
      setSessions(newSessions);
    }

    if (refRes.data) setReferees((refRes.data as RefereeAssignment[]) || []);

    if (protRes.error) addToast({ type: 'error', message: protRes.error.message });
    else {
      const newProtests = (protRes.data as Protest[]) || [];
      const prev = prevProtestsRef.current;
      newProtests.forEach(np => {
        const old = prev.find(p => p.id === np.id);
        if (!old && prev.length > 0) {
          addTimelineEvent({
            type: 'protest',
            tatami: np.tatami_number ?? undefined,
            title: `Réclamation soumise — ${np.protesting_club}`,
            description: `${np.protest_reason} | Match: ${np.match_reference}`,
            timestamp: np.submitted_at,
            severity: 'error',
          });
        }
      });
      prevProtestsRef.current = newProtests;
      setProtests(newProtests);
    }

    setLastUpdate(new Date());
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, date_start').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Realtime subscriptions
  useEffect(() => {
    if (!selectedComp) return;
    const ch1 = supabase.channel(`live-tatami-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions', filter: `competition_id=eq.${selectedComp}` }, fetchData)
      .subscribe();
    const ch2 = supabase.channel(`live-protests-${selectedComp}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'match_protests', filter: `competition_id=eq.${selectedComp}` }, fetchData)
      .subscribe();
    const ch3 = supabase.channel(`live-refs-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_assignments', filter: `competition_id=eq.${selectedComp}` }, fetchData)
      .subscribe();
    return () => {
      supabase.removeChannel(ch1);
      supabase.removeChannel(ch2);
      supabase.removeChannel(ch3);
    };
  }, [selectedComp, fetchData]);

  // Auto-refresh every 15s
  useEffect(() => {
    if (!autoRefresh || !selectedComp) return;
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, selectedComp, fetchData]);

  const activeSessions = sessions.filter(s => s.tatami_status === 'active');
  const openProtests = protests.filter(p => p.protest_status === 'submitted' || p.protest_status === 'under_review');
  const confirmedReferees = referees.filter(r => r.assignment_status === 'confirmed');

  const getRefereesForTatami = (tatamiNum: number) =>
    referees.filter(r => r.tatami_number === tatamiNum);

  const getProtestsForTatami = (tatamiNum: number) =>
    protests.filter(p => p.tatami_number === tatamiNum && (p.protest_status === 'submitted' || p.protest_status === 'under_review'));

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-green-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-green-500/20 border border-green-500/30">
                  <Radio size={20} className="text-green-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Tableau de Bord Live</h1>
                {isOnline ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-500/20 border border-green-500/30 text-green-300 text-xs font-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                    EN DIRECT
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-500/30 text-red-300 text-xs font-600">
                    <WifiOff size={10} /> HORS LIGNE
                  </span>
                )}
              </div>
              <p className="text-navy-300 text-sm">Sessions tatami actives, scores, réclamations et arbitres en temps réel</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30 min-w-[200px]"
              >
                <option value="">Sélectionner une compétition</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={() => setAutoRefresh(v => !v)}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-600 transition-all min-h-[44px] ${autoRefresh ? 'border-green-400/40 bg-green-500/20 text-green-300' : 'border-white/20 bg-white/10 text-white/60'}`}
              >
                <Activity size={14} className={autoRefresh ? 'animate-pulse' : ''} />
                Auto
              </button>
              <button
                onClick={fetchData}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-white/20 bg-white/10 text-white text-sm hover:bg-white/20 transition-all min-h-[44px]"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Actualiser
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Tatamis Actifs', value: activeSessions.length, icon: Monitor, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
            { label: 'Total Tatamis', value: sessions.length, icon: Activity, color: 'text-navy-700', bg: 'bg-white', border: 'border-navy-100' },
            { label: 'Réclamations Ouvertes', value: openProtests.length, icon: AlertTriangle, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
            { label: 'Arbitres Confirmés', value: confirmedReferees.length, icon: Shield, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
          ].map(kpi => (
            <div key={kpi.label} className={`${kpi.bg} rounded-2xl border ${kpi.border} p-4`}>
              <div className="flex items-center justify-between mb-2">
                <kpi.icon size={18} className={kpi.color} />
                <span className={`text-2xl font-800 ${kpi.color}`}>{kpi.value}</span>
              </div>
              <p className="text-xs text-navy-500 font-500">{kpi.label}</p>
            </div>
          ))}
        </div>

        {!selectedComp ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Monitor size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-500">Sélectionnez une compétition pour afficher le tableau de bord en direct</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">

            {/* Active Tatami Sessions — 2/3 width */}
            <div className="xl:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-700 text-navy-800 flex items-center gap-2">
                  <Monitor size={16} className="text-primary-500" />
                  Sessions Tatami ({sessions.length})
                </h2>
                <span className="text-xs text-navy-400">
                  Mis à jour: {lastUpdate.toLocaleTimeString('fr-FR')}
                </span>
              </div>

              {loading && sessions.length === 0 ? (
                <div className="bg-white rounded-2xl border border-navy-100 p-8 text-center text-navy-400 text-sm">Chargement...</div>
              ) : sessions.length === 0 ? (
                <div className="bg-white rounded-2xl border border-navy-100 p-8 text-center">
                  <Monitor size={32} className="text-navy-200 mx-auto mb-2" />
                  <p className="text-navy-400 text-sm">Aucune session tatami pour cette compétition</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {sessions.map(session => {
                    const sc = statusColors[session.tatami_status];
                    const tatamiRefs = getRefereesForTatami(session.tatami_number);
                    const tatamiProtests = getProtestsForTatami(session.tatami_number);
                    const isExpanded = expandedTatami[session.id];

                    return (
                      <div key={session.id} className={`bg-white rounded-2xl border overflow-hidden transition-all ${session.tatami_status === 'active' ? 'border-green-300 shadow-md shadow-green-50' : 'border-navy-100'}`}>
                        {/* Tatami Header */}
                        <div className={`px-4 py-3 flex items-center justify-between ${session.tatami_status === 'active' ? 'bg-green-50' : 'bg-navy-50'}`}>
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${sc.dot} ${session.tatami_status === 'active' ? 'animate-pulse' : ''}`} />
                            <span className="font-700 text-navy-800 text-sm">{session.tatami_name || `Tatami ${session.tatami_number}`}</span>
                            {tatamiProtests.length > 0 && (
                              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 text-xs font-600">
                                <AlertTriangle size={10} /> {tatamiProtests.length}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${sc.bg} ${sc.text}`}>
                              {statusLabels[session.tatami_status]}
                            </span>
                            <button
                              onClick={() => setExpandedTatami(prev => ({ ...prev, [session.id]: !prev[session.id] }))}
                              className="p-1 rounded-lg hover:bg-navy-100 transition-all min-w-[32px] min-h-[32px] flex items-center justify-center"
                            >
                              {isExpanded ? <ChevronUp size={14} className="text-navy-500" /> : <ChevronDown size={14} className="text-navy-500" />}
                            </button>
                          </div>
                        </div>

                        {/* Score Board */}
                        {session.tatami_status === 'active' && (
                          <div className="px-4 py-3">
                            <div className="flex items-center justify-between gap-2">
                              {/* Red */}
                              <div className="flex-1 text-center">
                                <div className="w-3 h-3 rounded-full bg-red-500 mx-auto mb-1" />
                                <p className="text-xs font-600 text-navy-700 truncate">{session.red_athlete || '—'}</p>
                                <p className="text-xs text-navy-400 truncate">{session.red_club}</p>
                                <p className="text-3xl font-800 text-red-600 mt-1">{session.red_score}</p>
                                {session.red_gam_jeom > 0 && (
                                  <p className="text-xs text-red-500">GJ: {session.red_gam_jeom}</p>
                                )}
                              </div>
                              {/* Timer */}
                              <div className="text-center px-2">
                                <div className={`text-lg font-800 font-mono ${session.time_remaining_secs <= 30 ? 'text-red-600' : 'text-navy-700'}`}>
                                  {formatTime(session.time_remaining_secs)}
                                </div>
                                <p className="text-xs text-navy-400">R{session.round_number}</p>
                                {session.is_running && (
                                  <span className="text-xs text-green-600 font-600 flex items-center gap-1 justify-center">
                                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" /> Live
                                  </span>
                                )}
                              </div>
                              {/* Blue */}
                              <div className="flex-1 text-center">
                                <div className="w-3 h-3 rounded-full bg-blue-500 mx-auto mb-1" />
                                <p className="text-xs font-600 text-navy-700 truncate">{session.blue_athlete || '—'}</p>
                                <p className="text-xs text-navy-400 truncate">{session.blue_club}</p>
                                <p className="text-3xl font-800 text-blue-600 mt-1">{session.blue_score}</p>
                                {session.blue_gam_jeom > 0 && (
                                  <p className="text-xs text-blue-500">GJ: {session.blue_gam_jeom}</p>
                                )}
                              </div>
                            </div>
                            {session.category_name && (
                              <p className="text-center text-xs text-navy-400 mt-2 font-500">{session.category_name}</p>
                            )}
                          </div>
                        )}

                        {/* Expanded Details */}
                        {isExpanded && (
                          <div className="px-4 pb-3 border-t border-navy-50 pt-3 space-y-2">
                            {/* Referee */}
                            {session.referee_name && (
                              <div className="flex items-center gap-2 text-xs text-navy-600">
                                <Shield size={12} className="text-blue-500 shrink-0" />
                                <span className="font-600">Arbitre:</span> {session.referee_name}
                              </div>
                            )}
                            {/* Assigned referees */}
                            {tatamiRefs.length > 0 && (
                              <div className="space-y-1">
                                {tatamiRefs.map(r => (
                                  <div key={r.id} className="flex items-center gap-2 text-xs text-navy-600">
                                    <Shield size={10} className="text-navy-400 shrink-0" />
                                    <span>{r.referee_name}</span>
                                    <span className="text-navy-400">— {r.referee_role}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {/* Protests */}
                            {tatamiProtests.length > 0 && (
                              <div className="mt-2 p-2 rounded-xl bg-red-50 border border-red-200">
                                <p className="text-xs font-700 text-red-700 mb-1 flex items-center gap-1">
                                  <AlertTriangle size={10} /> Réclamations actives
                                </p>
                                {tatamiProtests.map(p => (
                                  <p key={p.id} className="text-xs text-red-600">{p.protesting_club}: {p.protest_reason}</p>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Open Protests Panel */}
              {openProtests.length > 0 && (
                <div className="bg-white rounded-2xl border border-red-200 overflow-hidden">
                  <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex items-center gap-2">
                    <AlertTriangle size={16} className="text-red-600" />
                    <h3 className="font-700 text-red-800 text-sm">Réclamations en cours ({openProtests.length})</h3>
                  </div>
                  <div className="divide-y divide-red-50">
                    {openProtests.map(p => (
                      <div key={p.id} className="px-4 py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{p.protesting_club}</p>
                          <p className="text-xs text-navy-500">{p.protest_reason} — Match: {p.match_reference}</p>
                          {p.tatami_number && <p className="text-xs text-navy-400">Tatami {p.tatami_number}</p>}
                        </div>
                        <div className="shrink-0">
                          <span className={`px-2 py-1 rounded-full text-xs font-600 ${p.protest_status === 'submitted' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                            {p.protest_status === 'submitted' ? 'Soumise' : 'En examen'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Referee Assignments + Timeline */}
            <div className="space-y-4">

              {/* Referee Assignments */}
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="px-4 py-3 border-b border-navy-100 flex items-center gap-2">
                  <Shield size={16} className="text-blue-500" />
                  <h3 className="font-700 text-navy-800 text-sm">Arbitres ({referees.length})</h3>
                </div>
                {referees.length === 0 ? (
                  <div className="p-6 text-center text-navy-400 text-sm">Aucun arbitre assigné</div>
                ) : (
                  <div className="divide-y divide-navy-50 max-h-64 overflow-y-auto">
                    {referees.map(r => (
                      <div key={r.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{r.referee_name}</p>
                          <p className="text-xs text-navy-400">{r.referee_role}{r.tatami_number ? ` — T${r.tatami_number}` : ''}</p>
                        </div>
                        <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-600 ${
                          r.assignment_status === 'confirmed' ? 'bg-green-100 text-green-700' :
                          r.assignment_status === 'assigned'? 'bg-blue-100 text-blue-700' : 'bg-navy-100 text-navy-600'
                        }`}>
                          {r.assignment_status === 'confirmed' ? 'Confirmé' : r.assignment_status === 'assigned' ? 'Assigné' : r.assignment_status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Unified Timeline */}
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="px-4 py-3 border-b border-navy-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity size={16} className="text-primary-500" />
                    <h3 className="font-700 text-navy-800 text-sm">Fil d'événements</h3>
                  </div>
                  {timeline.length > 0 && (
                    <button onClick={() => setTimeline([])} className="text-xs text-navy-400 hover:text-navy-600 transition-colors min-h-[32px] px-2">
                      Effacer
                    </button>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto">
                  {timeline.length === 0 ? (
                    <div className="p-6 text-center">
                      <Activity size={28} className="text-navy-200 mx-auto mb-2" />
                      <p className="text-navy-400 text-sm">Les événements apparaîtront ici en temps réel</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {timeline.map(event => {
                        const sc = severityConfig[event.severity];
                        return (
                          <div key={event.id} className={`px-4 py-3 ${sc.bg} border-l-2 ${sc.border}`}>
                            <div className="flex items-start gap-2">
                              <span className={`w-2 h-2 rounded-full ${sc.dot} mt-1.5 shrink-0`} />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-700 text-navy-800">{event.title}</p>
                                <p className="text-xs text-navy-500 mt-0.5">{event.description}</p>
                                <p className="text-xs text-navy-400 mt-1">{timeAgo(event.timestamp)}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
