'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Radio, Swords, Trophy, AlertTriangle, CheckCircle2, Clock, Pause, RefreshCw, WifiOff, Wifi, ChevronDown, ChevronUp, Send, Flag, BarChart2, Activity, Zap, Bell, X, Eye, ArrowRight, Shield } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';




export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
interface ActiveBout {
  id: string;
  competition_id: string | null;
  bout_type: 'kyorugi' | 'poomsae';
  bout_status: 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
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
  winner: 'red' | 'blue' | 'draw' | 'none';
  time_remaining_secs: number;
  is_running: boolean;
  referee_name: string | null;
  updated_at?: string;
}

interface BracketEntry {
  id: string;
  competition_id: string;
  category_name: string;
  round_name: string;
  match_number: number;
  red_athlete: string;
  red_club: string;
  blue_athlete: string;
  blue_club: string;
  winner_side: 'red' | 'blue' | null;
  match_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  tatami_number: number | null;
  discipline: string;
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
  updated_at: string;
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status: string;
}

interface BroadcastMessage {
  id: string;
  message: string;
  type: 'info' | 'warning' | 'result' | 'announcement';
  sent_at: string;
  sent_by: string;
}

interface OrchestratorStats {
  activeBouts: number;
  completedBouts: number;
  pendingBouts: number;
  openProtests: number;
  totalTatamis: number;
  activeTatamis: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(Math.abs(secs) / 60);
  const s = Math.abs(secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const BOUT_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  in_progress: 'En cours',
  paused: 'Pause',
  completed: 'Terminé',
  cancelled: 'Annulé',
};

const BOUT_STATUS_COLORS: Record<string, string> = {
  pending: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-green-100 text-green-700',
  paused: 'bg-amber-100 text-amber-700',
  completed: 'bg-blue-100 text-blue-700',
  cancelled: 'bg-red-100 text-red-600',
};

const PROTEST_STATUS_LABELS: Record<string, string> = { submitted: 'En attente', under_review: 'En examen', accepted: 'Acceptée', rejected: 'Rejetée', withdrawn: 'Retirée' };
const PROTEST_STATUS_COLORS: Record<string, string> = { submitted: 'bg-amber-100 text-amber-700', under_review: 'bg-blue-100 text-blue-700', accepted: 'bg-green-100 text-green-700', rejected: 'bg-red-100 text-red-600', withdrawn: 'bg-slate-100 text-slate-600' };

const BROADCAST_TYPE_COLORS: Record<string, string> = {
  info: 'bg-blue-50 border-blue-200 text-blue-800',
  warning: 'bg-amber-50 border-amber-200 text-amber-800',
  result: 'bg-green-50 border-green-200 text-green-800',
  announcement: 'bg-purple-50 border-purple-200 text-purple-800',
};

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon: Icon, color }: { label: string; value: number; icon: React.ElementType; color: string }) {
  return (
    <div className="bg-white rounded-xl border border-border p-3 sm:p-4 flex items-center gap-2.5 min-w-[120px] sm:min-w-0">
      <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shrink-0 ${color}`}>
        {Icon && <Icon className="w-4 h-4 sm:w-5 sm:h-5" />}
      </div>
      <div className="min-w-0">
        <p className="text-xl sm:text-2xl font-bold text-foreground font-tabular leading-none">{value}</p>
        <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 leading-tight">{label}</p>
      </div>
    </div>
  );
}

// ─── Bout Card ────────────────────────────────────────────────────────────────
function BoutCard({ bout, onAdvanceBracket }: { bout: ActiveBout; onAdvanceBracket: (boutId: string, winner: 'red' | 'blue') => void }) {
  const [expanded, setExpanded] = useState(false);
  const isActive = bout.bout_status === 'in_progress';
  const isCompleted = bout.bout_status === 'completed';

  return (
    <div className={`bg-white rounded-xl border transition-all ${isActive ? 'border-green-300 shadow-md shadow-green-50' : 'border-border'}`}>
      {/* Active indicator strip */}
      {isActive && <div className="h-1 w-full rounded-t-xl bg-gradient-to-r from-green-400 to-emerald-500" />}

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${BOUT_STATUS_COLORS[bout.bout_status]}`}>
            {isActive && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
            {BOUT_STATUS_LABELS[bout.bout_status]}
          </span>
          <span className="text-xs text-muted-foreground shrink-0">T{bout.tatami_number}</span>
          {bout.category_name && <span className="text-xs font-medium text-foreground truncate">{bout.category_name}</span>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {bout.bout_type === 'kyorugi' && (
            <span className={`text-base font-bold font-tabular ${isActive ? 'text-green-600' : 'text-muted-foreground'}`}>
              {formatTime(bout.time_remaining_secs)}
            </span>
          )}
          <button onClick={() => setExpanded(!expanded)} className="p-1.5 rounded-lg hover:bg-muted transition-colors min-w-[32px] min-h-[32px] flex items-center justify-center">
            {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
        </div>
      </div>

      {/* Score Row — larger on mobile for live viewing */}
      <div className="px-3 py-4 grid grid-cols-3 items-center gap-2">
        {/* Red */}
        <div className="text-left">
          <p className="text-sm font-semibold text-red-700 truncate leading-tight">{bout.red_athlete_name || '—'}</p>
          <p className="text-[11px] text-muted-foreground truncate mt-0.5">{bout.red_club || ''}</p>
          {bout.red_gam_jeom > 0 && <p className="text-[11px] text-red-500 mt-0.5">GJ: {bout.red_gam_jeom}</p>}
        </div>
        {/* Score — prominent for live viewing */}
        <div className="text-center">
          <div className="flex items-center justify-center gap-1.5">
            <span className={`text-3xl font-bold font-tabular leading-none ${bout.winner === 'red' ? 'text-red-600' : 'text-foreground'}`}>{bout.red_score}</span>
            <span className="text-muted-foreground text-sm font-medium">–</span>
            <span className={`text-3xl font-bold font-tabular leading-none ${bout.winner === 'blue' ? 'text-blue-600' : 'text-foreground'}`}>{bout.blue_score}</span>
          </div>
          {bout.round_name && <p className="text-[10px] text-muted-foreground mt-1">{bout.round_name}</p>}
        </div>
        {/* Blue */}
        <div className="text-right">
          <p className="text-sm font-semibold text-blue-700 truncate leading-tight">{bout.blue_athlete_name || '—'}</p>
          <p className="text-[11px] text-muted-foreground truncate mt-0.5">{bout.blue_club || ''}</p>
          {bout.blue_gam_jeom > 0 && <p className="text-[11px] text-blue-500 mt-0.5">GJ: {bout.blue_gam_jeom}</p>}
        </div>
      </div>

      {/* Expanded: Bracket Advancement */}
      {expanded && isCompleted && bout.winner === 'none' && (
        <div className="px-4 pb-4 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground mb-2">Avancer le tableau :</p>
          <div className="flex gap-2">
            <button
              onClick={() => onAdvanceBracket(bout.id, 'red')}
              className="flex-1 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-medium hover:bg-red-100 active:bg-red-200 transition-colors min-h-[44px]"
            >
              Victoire Rouge
            </button>
            <button
              onClick={() => onAdvanceBracket(bout.id, 'blue')}
              className="flex-1 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-sm font-medium hover:bg-blue-100 active:bg-blue-200 transition-colors min-h-[44px]"
            >
              Victoire Bleue
            </button>
          </div>
        </div>
      )}

      {expanded && isCompleted && bout.winner !== 'none' && (
        <div className="px-4 pb-3 border-t border-border pt-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-green-600" />
          <span className="text-xs text-green-700 font-medium">
            Vainqueur : {bout.winner === 'red' ? (bout.red_athlete_name || 'Rouge') : (bout.blue_athlete_name || 'Bleu')}
          </span>
        </div>
      )}

      {expanded && bout.referee_name && (
        <div className="px-4 pb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Shield className="w-3.5 h-3.5" />
          <span>Arbitre : {bout.referee_name}</span>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function EventOrchestrationPage() {
  useStaffGuard();
  const { user } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [bouts, setBouts] = useState<ActiveBout[]>([]);
  const [brackets, setBrackets] = useState<BracketEntry[]>([]);
  const [protests, setProtests] = useState<Protest[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastMessage[]>([]);
  const [stats, setStats] = useState<OrchestratorStats>({ activeBouts: 0, completedBouts: 0, pendingBouts: 0, openProtests: 0, totalTatamis: 0, activeTatamis: 0 });

  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [activeTab, setActiveTab] = useState<'bouts' | 'bracket' | 'protests' | 'broadcast'>('bouts');
  const [boutFilter, setBoutFilter] = useState<'all' | 'in_progress' | 'pending' | 'completed'>('all');

  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastType, setBroadcastType] = useState<'info' | 'warning' | 'result' | 'announcement'>('info');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const [protestFilter, setProtestFilter] = useState<'all' | 'submitted' | 'under_review'>('all');
  const [updatingProtest, setUpdatingProtest] = useState<string | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Load competitions ──────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, date_start, status')
      .order('date_start', { ascending: false })
      .limit(20);
    if (!error && data) {
      setCompetitions(data);
      if (data.length > 0 && !selectedCompId) setSelectedCompId(data[0].id);
    }
  }, [supabase, selectedCompId]);

  // ── Load bouts ─────────────────────────────────────────────────────────────
  const loadBouts = useCallback(async (compId: string) => {
    const { data, error } = await supabase
      .from('referee_bouts')
      .select('*')
      .eq('competition_id', compId)
      .order('tatami_number', { ascending: true });
    if (!error && data) {
      setBouts(data as ActiveBout[]);
      const active = data.filter((b: ActiveBout) => b.bout_status === 'in_progress').length;
      const completed = data.filter((b: ActiveBout) => b.bout_status === 'completed').length;
      const pending = data.filter((b: ActiveBout) => b.bout_status === 'pending').length;
      const tatamiNums = [...new Set(data.map((b: ActiveBout) => b.tatami_number))];
      const activeTatamis = [...new Set(data.filter((b: ActiveBout) => b.bout_status === 'in_progress').map((b: ActiveBout) => b.tatami_number))];
      setStats(prev => ({ ...prev, activeBouts: active, completedBouts: completed, pendingBouts: pending, totalTatamis: tatamiNums.length, activeTatamis: activeTatamis.length }));
    }
  }, [supabase]);

  // ── Load brackets ──────────────────────────────────────────────────────────
  const loadBrackets = useCallback(async (compId: string) => {
    const { data, error } = await supabase
      .from('competition_brackets')
      .select('*')
      .eq('competition_id', compId)
      
      .limit(50);
    if (!error && data) setBrackets(data as BracketEntry[]);
  }, [supabase]);

  // ── Load protests ──────────────────────────────────────────────────────────
  const loadProtests = useCallback(async (compId: string) => {
    const { data, error } = await supabase
      .from('match_protests')
      .select('*')
      .eq('competition_id', compId)
      .order('submitted_at', { ascending: false });
    if (!error && data) {
      setProtests(data as Protest[]);
      const open = data.filter((p: Protest) => ['submitted', 'under_review'].includes(p.protest_status)).length;
      setStats(prev => ({ ...prev, openProtests: open }));
    }
  }, [supabase]);

  // ── Load broadcasts ────────────────────────────────────────────────────────
  const loadBroadcasts = useCallback(async (compId: string) => {
    const { data, error } = await supabase
      .from('event_orchestration_broadcasts')
      .select('*')
      .eq('competition_id', compId)
      .order('sent_at', { ascending: false })
      .limit(20);
    if (!error && data) setBroadcasts(data as BroadcastMessage[]);
  }, [supabase]);

  // ── Initial load ───────────────────────────────────────────────────────────
  useEffect(() => {
    loadCompetitions().finally(() => setLoading(false));
  }, [loadCompetitions]);

  useEffect(() => {
    if (!selectedCompId) return;
    setLoading(true);
    Promise.all([
      loadBouts(selectedCompId),
      loadBrackets(selectedCompId),
      loadProtests(selectedCompId),
      loadBroadcasts(selectedCompId),
    ]).finally(() => setLoading(false));
  }, [selectedCompId, loadBouts, loadBrackets, loadProtests, loadBroadcasts]);

  // ── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const channel = supabase
      .channel(`orchestration_${selectedCompId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts', filter: `competition_id=eq.${selectedCompId}` }, (payload) => {
        setConnected(true);
        if (payload.eventType === 'INSERT') {
          setBouts(prev => [...prev, payload.new as ActiveBout]);
        } else if (payload.eventType === 'UPDATE') {
          setBouts(prev => prev.map(b => b.id === payload.new.id ? payload.new as ActiveBout : b));
        } else if (payload.eventType === 'DELETE') {
          setBouts(prev => prev.filter(b => b.id !== payload.old.id));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_protests', filter: `competition_id=eq.${selectedCompId}` }, () => {
        loadProtests(selectedCompId);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_brackets', filter: `competition_id=eq.${selectedCompId}` }, () => {
        loadBrackets(selectedCompId);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_orchestration_broadcasts', filter: `competition_id=eq.${selectedCompId}` }, (payload) => {
        setBroadcasts(prev => [payload.new as BroadcastMessage, ...prev]);
      })
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase, loadProtests, loadBrackets]);

  // ── Advance bracket ────────────────────────────────────────────────────────
  const handleAdvanceBracket = useCallback(async (boutId: string, winner: 'red' | 'blue') => {
    const { error } = await supabase
      .from('referee_bouts')
      .update({ winner, bout_status: 'completed', updated_at: new Date().toISOString() })
      .eq('id', boutId);
    if (error) {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour du tableau.' });
    } else {
      addToast({ type: 'success', message: 'Tableau mis à jour avec succès.' });
    }
  }, [supabase, addToast]);

  // ── Update protest ─────────────────────────────────────────────────────────
  const handleUpdateProtest = useCallback(async (protestId: string, status: 'under_review' | 'accepted' | 'rejected') => {
    const row = protests.find(p => p.id === protestId && p.competition_id === selectedCompId);
    if (!row) return;
    const reason = status === 'under_review' ? '' : window.prompt('Motif détaillé de la décision :')?.trim();
    if (status !== 'under_review' && !reason) return;
    setUpdatingProtest(protestId);
    const { data, error } = await supabase.rpc('phase383_protest', {
      p_competition: selectedCompId, p_id: row.id, p_expected: row.updated_at,
      p_operation: status === 'under_review' ? 'review' : status === 'accepted' ? 'accept' : 'reject',
      p_fields: { resolution_notes: reason },
    });
    if (error || data?.status !== 'applied' || data.id !== row.id || data.row?.protest_status !== status) addToast({ type: 'error', message: 'Décision non confirmée.' });
    else { addToast({ type: 'success', message: 'Réclamation mise à jour.' }); loadProtests(selectedCompId); }
    setUpdatingProtest(null);
  }, [supabase, addToast, loadProtests, selectedCompId, protests]);

  // ── Send broadcast ─────────────────────────────────────────────────────────
  const handleSendBroadcast = useCallback(async () => {
    if (!broadcastMsg.trim() || !selectedCompId) return;
    setSendingBroadcast(true);
    const { error } = await supabase
      .from('event_orchestration_broadcasts')
      .insert({
        competition_id: selectedCompId,
        message: broadcastMsg.trim(),
        type: broadcastType,
        sent_by: user?.email || 'Staff',
        sent_at: new Date().toISOString(),
      });
    if (error) {
      addToast({ type: 'error', message: 'Erreur lors de l\'envoi du message.' });
    } else {
      addToast({ type: 'success', message: 'Message diffusé avec succès.' });
      setBroadcastMsg('');
    }
    setSendingBroadcast(false);
  }, [supabase, broadcastMsg, broadcastType, selectedCompId, user, addToast]);

  // ── Filtered bouts ─────────────────────────────────────────────────────────
  const filteredBouts = boutFilter === 'all' ? bouts : bouts.filter(b => b.bout_status === boutFilter);
  const filteredProtests = protestFilter === 'all' ? protests : protests.filter(p => p.protest_status === protestFilter);

  const TABS = [
    { key: 'bouts', label: 'Combats', icon: Swords, count: stats.activeBouts },
    { key: 'bracket', label: 'Tableau', icon: Trophy, count: brackets.filter(b => b.match_status !== 'completed').length },
    { key: 'protests', label: 'Réclamations', icon: Flag, count: stats.openProtests },
    { key: 'broadcast', label: 'Diffusion', icon: Radio, count: null },
  ] as const;

  return (
    <div className="min-h-screen bg-background pb-20 sm:pb-0">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Radio className="w-4 h-4 text-primary" />
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-foreground">Orchestration Événement</h1>
              <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${connected ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {connected ? 'En direct' : 'Déconnecté'}
              </span>
              {/* Live pulse on mobile */}
              {connected && stats.activeBouts > 0 && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-green-600 text-white">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  {stats.activeBouts} actif{stats.activeBouts > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground hidden sm:block">Supervision en temps réel des combats, tableaux et diffusion des résultats</p>
          </div>

          {/* Competition selector */}
          <div className="flex items-center gap-2">
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="text-sm border border-border rounded-lg px-3 py-2.5 bg-white text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 flex-1 sm:min-w-[200px] min-h-[44px]"
            >
              <option value="">— Sélectionner —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              onClick={() => { if (selectedCompId) { loadBouts(selectedCompId); loadBrackets(selectedCompId); loadProtests(selectedCompId); } }}
              className="p-2.5 rounded-lg border border-border bg-white hover:bg-muted transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
              title="Actualiser"
            >
              <RefreshCw className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
        </div>

        {/* ── Stats Row — horizontal scroll on mobile ── */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none -mx-3 px-3 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label="Combats actifs" value={stats.activeBouts} icon={Activity} color="bg-green-100 text-green-700" />
          <StatCard label="En attente" value={stats.pendingBouts} icon={Clock} color="bg-amber-100 text-amber-700" />
          <StatCard label="Terminés" value={stats.completedBouts} icon={CheckCircle2} color="bg-blue-100 text-blue-700" />
          <StatCard label="Réclamations" value={stats.openProtests} icon={AlertTriangle} color="bg-red-100 text-red-600" />
          <StatCard label="Tatamis actifs" value={stats.activeTatamis} icon={Zap} color="bg-purple-100 text-purple-700" />
          <StatCard label="Total tatamis" value={stats.totalTatamis} icon={BarChart2} color="bg-navy-100 text-navy-700" />
        </div>

        {/* ── Tabs — desktop inline, mobile bottom-fixed ── */}
        {/* Desktop tabs */}
        <div className="hidden sm:flex gap-1 bg-muted rounded-xl p-1 w-full overflow-x-auto scrollbar-none">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all flex-1 justify-center ${activeTab === tab.key ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.key === 'bouts' ? 'Combats Actifs' : tab.label}
              {tab.count !== null && tab.count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${activeTab === tab.key ? 'bg-primary text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Content ── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-muted-foreground">Chargement en cours…</p>
            </div>
          </div>
        ) : !selectedCompId ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Trophy className="w-12 h-12 text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">Sélectionnez une compétition pour commencer l'orchestration.</p>
          </div>
        ) : (
          <>
            {/* ── BOUTS TAB ── */}
            {activeTab === 'bouts' && (
              <div className="space-y-4">
                {/* Filter bar — scrollable on mobile */}
                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
                  {(['all', 'in_progress', 'pending', 'completed'] as const).map(f => (
                    <button
                      key={f}
                      onClick={() => setBoutFilter(f)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap min-h-[36px] ${boutFilter === f ? 'bg-primary text-white border-primary' : 'bg-white text-muted-foreground border-border hover:border-primary/50'}`}
                    >
                      {f === 'all' ? 'Tous' : BOUT_STATUS_LABELS[f]}
                      <span className="ml-1 opacity-70">
                        ({f === 'all' ? bouts.length : bouts.filter(b => b.bout_status === f).length})
                      </span>
                    </button>
                  ))}
                </div>

                {filteredBouts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Swords className="w-10 h-10 text-muted-foreground/30 mb-2" />
                    <p className="text-muted-foreground text-sm">Aucun combat trouvé.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
                    {filteredBouts.map(bout => (
                      <BoutCard key={bout.id} bout={bout} onAdvanceBracket={handleAdvanceBracket} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── BRACKET TAB ── */}
            {activeTab === 'bracket' && (
              <div className="space-y-3">
                {brackets.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Trophy className="w-10 h-10 text-muted-foreground/30 mb-2" />
                    <p className="text-muted-foreground text-sm">Aucun tableau disponible pour cette compétition.</p>
                  </div>
                ) : (
                  <>
                    {/* Mobile: card list */}
                    <div className="sm:hidden space-y-2">
                      {brackets.map(entry => (
                        <div key={entry.id} className={`bg-white rounded-xl border border-border p-3 ${entry.match_status === 'in_progress' ? 'border-green-300 bg-green-50/30' : ''}`}>
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-foreground">{entry.category_name}</span>
                              <span className="text-xs text-muted-foreground">· {entry.round_name}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {entry.tatami_number && <span className="text-xs text-muted-foreground">T{entry.tatami_number}</span>}
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${BOUT_STATUS_COLORS[entry.match_status] || 'bg-slate-100 text-slate-600'}`}>
                                {entry.match_status === 'in_progress' && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
                                {BOUT_STATUS_LABELS[entry.match_status] || entry.match_status}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 items-center gap-2">
                            <div>
                              <p className={`text-sm font-medium truncate ${entry.winner_side === 'red' ? 'text-red-700 font-bold' : 'text-foreground'}`}>{entry.red_athlete}</p>
                              <p className="text-xs text-muted-foreground truncate">{entry.red_club}</p>
                            </div>
                            <div className="text-center">
                              {entry.winner_side ? (
                                <ArrowRight className={`w-4 h-4 mx-auto ${entry.winner_side === 'red' ? 'text-red-500 rotate-180' : 'text-blue-500'}`} />
                              ) : (
                                <span className="text-muted-foreground text-xs font-bold">vs</span>
                              )}
                            </div>
                            <div className="text-right">
                              <p className={`text-sm font-medium truncate ${entry.winner_side === 'blue' ? 'text-blue-700 font-bold' : 'text-foreground'}`}>{entry.blue_athlete}</p>
                              <p className="text-xs text-muted-foreground truncate">{entry.blue_club}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {/* Desktop: table */}
                    <div className="hidden sm:block bg-white rounded-xl border border-border overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-muted/50 border-b border-border">
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Catégorie</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tour</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Rouge</th>
                              <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">vs</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Bleu</th>
                              <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tatami</th>
                              <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Statut</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {brackets.map(entry => (
                              <tr key={entry.id} className={`hover:bg-muted/30 transition-colors ${entry.match_status === 'in_progress' ? 'bg-green-50/50' : ''}`}>
                                <td className="px-4 py-3">
                                  <p className="font-medium text-foreground text-xs">{entry.category_name}</p>
                                  <p className="text-xs text-muted-foreground">{entry.discipline}</p>
                                </td>
                                <td className="px-4 py-3 text-xs text-muted-foreground">{entry.round_name}</td>
                                <td className="px-4 py-3">
                                  <p className={`text-xs font-medium ${entry.winner_side === 'red' ? 'text-red-700 font-bold' : 'text-foreground'}`}>{entry.red_athlete}</p>
                                  <p className="text-xs text-muted-foreground">{entry.red_club}</p>
                                </td>
                                <td className="px-4 py-3 text-center">
                                  {entry.winner_side ? (
                                    <ArrowRight className={`w-4 h-4 mx-auto ${entry.winner_side === 'red' ? 'text-red-500 rotate-180' : 'text-blue-500'}`} />
                                  ) : (
                                    <span className="text-muted-foreground text-xs">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <p className={`text-xs font-medium ${entry.winner_side === 'blue' ? 'text-blue-700 font-bold' : 'text-foreground'}`}>{entry.blue_athlete}</p>
                                  <p className="text-xs text-muted-foreground">{entry.blue_club}</p>
                                </td>
                                <td className="px-4 py-3 text-center text-xs text-muted-foreground">{entry.tatami_number ?? '—'}</td>
                                <td className="px-4 py-3 text-center">
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${BOUT_STATUS_COLORS[entry.match_status] || 'bg-slate-100 text-slate-600'}`}>
                                    {entry.match_status === 'in_progress' && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
                                    {BOUT_STATUS_LABELS[entry.match_status] || entry.match_status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ── PROTESTS TAB ── */}
            {activeTab === 'protests' && (
              <div className="space-y-4">
                {/* Filter */}
                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
                  {(['all', 'submitted', 'under_review'] as const).map(f => (
                    <button
                      key={f}
                      onClick={() => setProtestFilter(f)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap min-h-[36px] ${protestFilter === f ? 'bg-primary text-white border-primary' : 'bg-white text-muted-foreground border-border hover:border-primary/50'}`}
                    >
                      {f === 'all' ? 'Toutes' : PROTEST_STATUS_LABELS[f]}
                      <span className="ml-1 opacity-70">
                        ({f === 'all' ? protests.length : protests.filter(p => p.protest_status === f).length})
                      </span>
                    </button>
                  ))}
                </div>

                {filteredProtests.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Flag className="w-10 h-10 text-muted-foreground/30 mb-2" />
                    <p className="text-muted-foreground text-sm">Aucune réclamation pour cette compétition.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredProtests.map(protest => (
                      <div key={protest.id} className="bg-white rounded-xl border border-border p-4">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PROTEST_STATUS_COLORS[protest.protest_status]}`}>
                                {PROTEST_STATUS_LABELS[protest.protest_status]}
                              </span>
                              <span className="text-xs text-muted-foreground">{protest.category_name}</span>
                              {protest.tatami_number && <span className="text-xs text-muted-foreground">T{protest.tatami_number}</span>}
                            </div>
                            <p className="text-sm font-semibold text-foreground">{protest.protesting_club}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">Réf. : {protest.match_reference}</p>
                          </div>
                          <p className="text-xs text-muted-foreground whitespace-nowrap shrink-0">
                            {new Date(protest.submitted_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                        <p className="text-sm text-foreground bg-muted/50 rounded-lg px-3 py-2 mb-3">{protest.protest_reason}</p>
                        {['submitted', 'under_review'].includes(protest.protest_status) && (
                          <div className="flex gap-2 flex-wrap">
                            {protest.protest_status === 'submitted' && (
                              <button
                                onClick={() => handleUpdateProtest(protest.id, 'under_review')}
                                disabled={updatingProtest === protest.id}
                                className="flex-1 sm:flex-none px-3 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium hover:bg-blue-100 transition-colors disabled:opacity-50 min-h-[44px]"
                              >
                                <Eye className="w-3.5 h-3.5 inline mr-1" />
                                Examiner
                              </button>
                            )}
                            <button
                              onClick={() => handleUpdateProtest(protest.id, 'accepted')}
                              disabled={updatingProtest === protest.id}
                              className="flex-1 sm:flex-none px-3 py-2.5 rounded-lg bg-green-50 border border-green-200 text-green-700 text-xs font-medium hover:bg-green-100 transition-colors disabled:opacity-50 min-h-[44px]"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
                              Accepter
                            </button>
                            <button
                              onClick={() => handleUpdateProtest(protest.id, 'rejected')}
                              disabled={updatingProtest === protest.id}
                              className="flex-1 sm:flex-none px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium hover:bg-red-100 transition-colors disabled:opacity-50 min-h-[44px]"
                            >
                              <X className="w-3.5 h-3.5 inline mr-1" />
                              Rejeter
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── BROADCAST TAB ── */}
            {activeTab === 'broadcast' && (
              <div className="space-y-4">
                {/* Compose */}
                <div className="bg-white rounded-xl border border-border p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <Radio className="w-4 h-4 text-primary" />
                    Diffuser un message
                  </h3>
                  <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
                    {(['info', 'warning', 'result', 'announcement'] as const).map(t => (
                      <button
                        key={t}
                        onClick={() => setBroadcastType(t)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors capitalize whitespace-nowrap min-h-[36px] ${broadcastType === t ? 'bg-primary text-white border-primary' : 'bg-white text-muted-foreground border-border hover:border-primary/50'}`}
                      >
                        {t === 'info' ? 'Info' : t === 'warning' ? 'Avertissement' : t === 'result' ? 'Résultat' : 'Annonce'}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={broadcastMsg}
                    onChange={e => setBroadcastMsg(e.target.value)}
                    placeholder="Saisir le message à diffuser en direct…"
                    rows={3}
                    className="w-full border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                  />
                  <div className="flex justify-end">
                    <button
                      onClick={handleSendBroadcast}
                      disabled={!broadcastMsg.trim() || sendingBroadcast}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 min-h-[44px]"
                    >
                      {sendingBroadcast ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Send className="w-4 h-4" />}
                      Diffuser
                    </button>
                  </div>
                </div>

                {/* History */}
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">Historique des diffusions</h3>
                  {broadcasts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <Bell className="w-10 h-10 text-muted-foreground/30 mb-2" />
                      <p className="text-muted-foreground text-sm">Aucun message diffusé pour cette compétition.</p>
                    </div>
                  ) : (
                    broadcasts.map(b => (
                      <div key={b.id} className={`rounded-xl border px-4 py-3 ${BROADCAST_TYPE_COLORS[b.type]}`}>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium">{b.message}</p>
                          <span className="text-xs opacity-70 whitespace-nowrap shrink-0">
                            {new Date(b.sent_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-xs opacity-60 mt-1">Par {b.sent_by}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Mobile Bottom Tab Bar ── */}
      <div className="fixed bottom-0 left-0 right-0 z-40 sm:hidden bg-white border-t border-border shadow-lg">
        <div className="grid grid-cols-4 divide-x divide-border">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex flex-col items-center gap-1 py-3 px-1 transition-colors relative ${activeTab === tab.key ? 'text-primary bg-primary/5' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <tab.icon className="w-5 h-5" />
              <span className="text-[10px] font-600 leading-tight">{tab.label}</span>
              {tab.count !== null && tab.count > 0 && (
                <span className="absolute top-1.5 right-3 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {tab.count > 9 ? '9+' : tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
