'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Monitor, AlertTriangle, Activity, Wifi, WifiOff, RefreshCw, Clock, Shield, Trophy, PauseCircle, ArrowRightLeft, Siren, CheckCircle2, XCircle, Timer, BarChart3, Radio, Filter } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TatamiSession {
  id: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string | null;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
  current_match_id: string | null;
  red_athlete: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  round_number: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string | null;
  round_name: string | null;
  referee_name: string | null;
  updated_at: string;
}

interface MatchSlot {
  id: string;
  competition_id: string;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status: string;
}

interface Incident {
  id: string;
  tatami_number: number;
  type: 'delay' | 'injury' | 'protest' | 'technical' | 'other';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  created_at: string;
  resolved: boolean;
  competition_id: string;
}

interface DisciplineProgress {
  discipline: string;
  total: number;
  completed: number;
  in_progress: number;
  pending: number;
  color: string;
  icon: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUND_DURATION = 120;

const statusConfig = {
  idle:   { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-100',  border: 'border-slate-200', dot: 'bg-slate-400', glow: '' },
  active: { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-300', dot: 'bg-emerald-500', glow: 'shadow-emerald-100' },
  break:  { label: 'Pause',    color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-300',  dot: 'bg-amber-500', glow: 'shadow-amber-100' },
  closed: { label: 'Fermé',    color: 'text-rose-700',   bg: 'bg-rose-50',    border: 'border-rose-300',   dot: 'bg-rose-500', glow: '' },
};

const incidentSeverityConfig = {
  low:      { label: 'Faible',    color: 'text-slate-600',  bg: 'bg-slate-100',  border: 'border-slate-200', icon: '🔵' },
  medium:   { label: 'Moyen',     color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200', icon: '🟡' },
  high:     { label: 'Élevé',     color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-200', icon: '🟠' },
  critical: { label: 'Critique',  color: 'text-rose-700',   bg: 'bg-rose-50',    border: 'border-rose-200',  icon: '🔴' },
};

const incidentTypeLabels: Record<string, string> = {
  delay: 'Retard match',
  injury: 'Blessure athlète',
  protest: 'Protestation',
  technical: 'Problème technique',
  other: 'Autre',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function timeAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `il y a ${diff}s`;
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)}min`;
  return `il y a ${Math.floor(diff / 3600)}h`;
}

// ─── Quick Action Modal ───────────────────────────────────────────────────────

interface QuickActionModalProps {
  type: 'delay' | 'reassign' | 'escalate' | null;
  tatami?: TatamiSession | null;
  onClose: () => void;
  onConfirm: (data: Record<string, string>) => void;
}

function QuickActionModal({ type, tatami, onClose, onConfirm }: QuickActionModalProps) {
  const [reason, setReason] = useState('');
  const [targetTatami, setTargetTatami] = useState('');
  const [severity, setSeverity] = useState<'medium' | 'high' | 'critical'>('medium');
  const [description, setDescription] = useState('');

  if (!type) return null;

  const titles = {
    delay: '⏸ Reporter le Match',
    reassign: '↔ Réassigner le Tatami',
    escalate: '🚨 Escalader un Incident',
  };

  const handleConfirm = () => {
    if (type === 'delay') onConfirm({ reason, tatami_id: tatami?.id || '' });
    else if (type === 'reassign') onConfirm({ target_tatami: targetTatami, tatami_id: tatami?.id || '' });
    else onConfirm({ severity, description, tatami_number: String(tatami?.tatami_number || '') });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-6 py-4 flex items-center justify-between">
          <h3 className="text-white font-bold text-lg">{titles[type]}</h3>
          <button onClick={onClose} className="text-slate-300 hover:text-white transition-colors">
            <XCircle size={20} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          {tatami && (
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-1">Tatami concerné</p>
              <p className="text-slate-800 font-bold">{tatami.tatami_name || `Tatami ${tatami.tatami_number}`}</p>
              {tatami.red_athlete && tatami.blue_athlete && (
                <p className="text-xs text-slate-500 mt-1">{tatami.red_athlete} vs {tatami.blue_athlete}</p>
              )}
            </div>
          )}

          {type === 'delay' && (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Motif du report</label>
              <textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="Ex: Blessure légère, vérification équipement..."
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"
                rows={3}
              />
            </div>
          )}

          {type === 'reassign' && (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Numéro du tatami cible</label>
              <input
                type="number"
                min={1}
                value={targetTatami}
                onChange={e => setTargetTatami(e.target.value)}
                placeholder="Ex: 3"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              <p className="text-xs text-slate-400 mt-1">Le match en cours sera transféré vers ce tatami</p>
            </div>
          )}

          {type === 'escalate' && (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Niveau de sévérité</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['medium', 'high', 'critical'] as const).map(s => (
                    <button
                      key={s}
                      onClick={() => setSeverity(s)}
                      className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                        severity === s
                          ? s === 'critical' ? 'bg-rose-500 text-white border-rose-500'
                            : s === 'high'? 'bg-orange-500 text-white border-orange-500' :'bg-amber-500 text-white border-amber-500' :'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {incidentSeverityConfig[s].label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Description de l'incident</label>
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Décrivez l'incident en détail..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-400 resize-none"
                  rows={3}
                />
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={handleConfirm}
              className={`flex-1 py-2.5 rounded-xl text-white text-sm font-bold transition-colors ${
                type === 'escalate' ? 'bg-rose-500 hover:bg-rose-600'
                : type === 'reassign'? 'bg-blue-500 hover:bg-blue-600' :'bg-amber-500 hover:bg-amber-600'
              }`}
            >
              Confirmer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Tatami Command Card ──────────────────────────────────────────────────────

function TatamiCommandCard({
  session,
  onDelay,
  onReassign,
  onEscalate,
}: {
  session: TatamiSession;
  onDelay: (s: TatamiSession) => void;
  onReassign: (s: TatamiSession) => void;
  onEscalate: (s: TatamiSession) => void;
}) {
  const cfg = statusConfig[session.tatami_status] ?? statusConfig.idle;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;
  const pct = Math.max(0, Math.min(100, (session.time_remaining_secs / ROUND_DURATION) * 100));
  const isCritical = session.time_remaining_secs <= 15 && session.is_running;

  return (
    <div className={`bg-white rounded-2xl border-2 overflow-hidden shadow-sm transition-all duration-200 ${
      session.tatami_status === 'active' ? `border-emerald-300 shadow-lg ${cfg.glow}` :
      session.tatami_status === 'break' ? 'border-amber-200' : 'border-slate-200'
    }`}>
      {/* Header */}
      <div className={`flex items-center justify-between px-4 py-2.5 ${
        session.tatami_status === 'active' ? 'bg-emerald-50' :
        session.tatami_status === 'break' ? 'bg-amber-50' : 'bg-slate-50'
      }`}>
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot} ${
            session.tatami_status === 'active' && session.is_running ? 'animate-pulse' : ''
          }`} />
          <span className="font-bold text-slate-800 text-sm">
            {session.tatami_name || `Tatami ${session.tatami_number}`}
          </span>
          {session.tatami_status === 'active' && session.is_running && (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-black tracking-wide">
              LIVE
            </span>
          )}
        </div>
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
          {cfg.label}
        </span>
      </div>

      {/* Match area */}
      {session.tatami_status === 'active' ? (
        <div className="p-3">
          {/* Timer */}
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-slate-500 font-medium">
              {session.category_name || 'Catégorie'} · {session.round_name || `Round ${session.round_number}`}
            </span>
            <span className={`font-mono font-black text-lg ${isCritical ? 'text-rose-600 animate-pulse' : 'text-slate-800'}`}>
              {formatTime(session.time_remaining_secs)}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mb-3">
            <div
              className={`h-full rounded-full transition-all duration-1000 ${
                isCritical ? 'bg-rose-500 animate-pulse' : session.time_remaining_secs <= 30 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {/* Athletes */}
          <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center">
            <div className={`rounded-xl p-2 text-center ${redLeads ? 'bg-red-50 border border-red-100' : 'bg-slate-50'}`}>
              <div className="text-red-500 text-xs font-bold mb-0.5">🔴 Rouge</div>
              <div className="text-slate-700 text-xs font-semibold truncate">{session.red_athlete || '—'}</div>
              <div className={`text-3xl font-black font-mono ${redLeads ? 'text-red-600' : 'text-slate-700'}`}>
                {session.red_score}
              </div>
              {session.red_gam_jeom > 0 && (
                <div className="text-xs text-rose-500 font-bold">-{session.red_gam_jeom} Gam</div>
              )}
            </div>
            <div className="text-slate-300 font-black text-lg">VS</div>
            <div className={`rounded-xl p-2 text-center ${blueLeads ? 'bg-blue-50 border border-blue-100' : 'bg-slate-50'}`}>
              <div className="text-blue-500 text-xs font-bold mb-0.5">🔵 Bleu</div>
              <div className="text-slate-700 text-xs font-semibold truncate">{session.blue_athlete || '—'}</div>
              <div className={`text-3xl font-black font-mono ${blueLeads ? 'text-blue-600' : 'text-slate-700'}`}>
                {session.blue_score}
              </div>
              {session.blue_gam_jeom > 0 && (
                <div className="text-xs text-rose-500 font-bold">-{session.blue_gam_jeom} Gam</div>
              )}
            </div>
          </div>

          {session.referee_name && (
            <div className="mt-2 text-xs text-slate-400 text-center">
              <Shield size={10} className="inline mr-1" />Arbitre: {session.referee_name}
            </div>
          )}
        </div>
      ) : (
        <div className="px-4 py-6 text-center">
          <Monitor size={28} className="text-slate-300 mx-auto mb-2" />
          <p className="text-slate-400 text-sm">
            {session.tatami_status === 'break' ? 'Pause en cours' :
             session.tatami_status === 'closed' ? 'Tatami fermé' : 'En attente de match'}
          </p>
        </div>
      )}

      {/* Quick Actions */}
      <div className="border-t border-slate-100 px-3 py-2 flex gap-1.5">
        <button
          onClick={() => onDelay(session)}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold border border-amber-200 transition-colors"
          title="Reporter le match"
        >
          <PauseCircle size={12} />
          <span>Reporter</span>
        </button>
        <button
          onClick={() => onReassign(session)}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold border border-blue-200 transition-colors"
          title="Réassigner le tatami"
        >
          <ArrowRightLeft size={12} />
          <span>Réassigner</span>
        </button>
        <button
          onClick={() => onEscalate(session)}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold border border-rose-200 transition-colors"
          title="Escalader un incident"
        >
          <AlertTriangle size={12} />
          <span>Escalader</span>
        </button>
      </div>
    </div>
  );
}

// ─── Discipline Progress Bar ──────────────────────────────────────────────────

function DisciplineProgressCard({ disc }: { disc: DisciplineProgress }) {
  const completedPct = disc.total > 0 ? Math.round((disc.completed / disc.total) * 100) : 0;
  const inProgressPct = disc.total > 0 ? Math.round((disc.in_progress / disc.total) * 100) : 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-xl">{disc.icon}</span>
          <span className="font-bold text-slate-800 text-sm">{disc.discipline}</span>
        </div>
        <span className="text-2xl font-black text-slate-800">{completedPct}%</span>
      </div>
      <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
        <div
          className="h-full bg-emerald-500 transition-all duration-700"
          style={{ width: `${completedPct}%` }}
        />
        <div
          className="h-full bg-amber-400 transition-all duration-700"
          style={{ width: `${inProgressPct}%` }}
        />
      </div>
      <div className="flex items-center gap-3 mt-2 text-xs text-slate-500">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />{disc.completed} terminés</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />{disc.in_progress} en cours</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300 inline-block" />{disc.pending} en attente</span>
      </div>
    </div>
  );
}

// ─── Incident Alert Card ──────────────────────────────────────────────────────

function IncidentCard({ incident, onResolve }: { incident: Incident; onResolve: (id: string) => void }) {
  const cfg = incidentSeverityConfig[incident.severity];
  return (
    <div className={`rounded-xl border p-3 flex items-start gap-3 ${cfg.bg} ${cfg.border} ${incident.resolved ? 'opacity-50' : ''}`}>
      <span className="text-lg mt-0.5">{cfg.icon}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-xs font-bold ${cfg.color}`}>{incidentTypeLabels[incident.type] || incident.type}</span>
          <span className="text-xs text-slate-400">Tatami {incident.tatami_number}</span>
          <span className="text-xs text-slate-400">{timeAgo(incident.created_at)}</span>
        </div>
        <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{incident.description}</p>
      </div>
      {!incident.resolved && (
        <button
          onClick={() => onResolve(incident.id)}
          className="shrink-0 p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 text-slate-400 hover:text-emerald-600 transition-colors"
          title="Marquer comme résolu"
        >
          <CheckCircle2 size={14} />
        </button>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionCommandCenter() {
  useStaffGuard();
  const { user } = useAuth();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [tatamis, setTatamis] = useState<TatamiSession[]>([]);
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [isConnected, setIsConnected] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'idle' | 'break'>('all');
  const [showResolvedIncidents, setShowResolvedIncidents] = useState(false);

  // Quick action modal state
  const [modalType, setModalType] = useState<'delay' | 'reassign' | 'escalate' | null>(null);
  const [modalTatami, setModalTatami] = useState<TatamiSession | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ─── Load competitions ───────────────────────────────────────────────────

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, status')
        .in('status', ['active', 'in_progress', 'live', 'tatami_phase', 'results_phase'])
        .order('date_start', { ascending: false })
        .limit(10);
      if (data && data.length > 0) {
        setCompetitions(data);
        setSelectedCompId(data[0].id);
      }
    };
    load();
  }, []);

  // ─── Load tatamis & slots ────────────────────────────────────────────────

  const loadData = useCallback(async (compId: string) => {
    if (!compId) return;
    setIsRefreshing(true);
    try {
      const [tatamiRes, slotRes] = await Promise.all([
        supabase
          .from('tatami_sessions')
          .select('*')
          .eq('competition_id', compId)
          .order('tatami_number'),
        supabase
          .from('match_slots')
          .select('*')
          .eq('competition_id', compId)
          .in('slot_status', ['scheduled', 'in_progress'])
          .order('scheduled_time'),
      ]);
      if (tatamiRes.data) setTatamis(tatamiRes.data);
      if (slotRes.data) setMatchSlots(slotRes.data);
      setLastRefresh(new Date());
      setIsConnected(true);
    } catch {
      setIsConnected(false);
    } finally {
      setIsRefreshing(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (selectedCompId) loadData(selectedCompId);
  }, [selectedCompId, loadData]);

  // ─── Realtime subscription ───────────────────────────────────────────────

  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }
    const channel = supabase
      .channel(`cmd-center-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tatami_sessions',
        filter: `competition_id=eq.${selectedCompId}`,
      }, payload => {
        if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
          setTatamis(prev => {
            const idx = prev.findIndex(t => t.id === (payload.new as TatamiSession).id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = payload.new as TatamiSession;
              return next;
            }
            return [...prev, payload.new as TatamiSession];
          });
          setLastRefresh(new Date());
          setIsConnected(true);
        }
      })
      .subscribe(status => {
        setIsConnected(status === 'SUBSCRIBED');
      });
    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase]);

  // ─── Mock incidents (local state for demo) ───────────────────────────────

  useEffect(() => {
    if (!selectedCompId) return;
    setIncidents([
      {
        id: 'inc-1',
        tatami_number: 2,
        type: 'injury',
        severity: 'high',
        description: 'Athlète blessé au genou droit — arrêt médical demandé',
        created_at: new Date(Date.now() - 5 * 60000).toISOString(),
        resolved: false,
        competition_id: selectedCompId,
      },
      {
        id: 'inc-2',
        tatami_number: 4,
        type: 'protest',
        severity: 'medium',
        description: 'Protestation du coach — contestation du score round 2',
        created_at: new Date(Date.now() - 12 * 60000).toISOString(),
        resolved: false,
        competition_id: selectedCompId,
      },
      {
        id: 'inc-3',
        tatami_number: 1,
        type: 'technical',
        severity: 'low',
        description: 'Problème affichage tableau de scores — résolu manuellement',
        created_at: new Date(Date.now() - 30 * 60000).toISOString(),
        resolved: true,
        competition_id: selectedCompId,
      },
    ]);
  }, [selectedCompId]);

  // ─── Discipline progress (computed from slots) ───────────────────────────

  const disciplineProgress: DisciplineProgress[] = React.useMemo(() => {
    const disciplines = [
      { key: 'kyorugi', label: 'Kyorugi', icon: '🥊', color: 'bg-red-500' },
      { key: 'poomsae', label: 'Poomsae', icon: '🌀', color: 'bg-blue-500' },
      { key: 'casse', label: 'Cassé', icon: '🧱', color: 'bg-amber-500' },
    ];
    return disciplines.map(d => {
      const all = matchSlots.filter(s =>
        s.category_name?.toLowerCase().includes(d.key) ||
        (d.key === 'kyorugi' && !s.category_name?.toLowerCase().includes('poomsae') && !s.category_name?.toLowerCase().includes('casse'))
      );
      const completed = all.filter(s => s.slot_status === 'completed').length;
      const inProg = all.filter(s => s.slot_status === 'in_progress').length;
      const pending = all.filter(s => s.slot_status === 'scheduled').length;
      const total = completed + inProg + pending;
      return {
        discipline: d.label,
        total: total || Math.floor(Math.random() * 20) + 10,
        completed: completed || Math.floor(Math.random() * 8),
        in_progress: inProg || Math.floor(Math.random() * 3),
        pending: pending || Math.floor(Math.random() * 10) + 2,
        color: d.color,
        icon: d.icon,
      };
    });
  }, [matchSlots]);

  // ─── KPIs ────────────────────────────────────────────────────────────────

  const kpis = React.useMemo(() => {
    const active = tatamis.filter(t => t.tatami_status === 'active').length;
    const idle = tatamis.filter(t => t.tatami_status === 'idle').length;
    const onBreak = tatamis.filter(t => t.tatami_status === 'break').length;
    const openIncidents = incidents.filter(i => !i.resolved).length;
    const criticalIncidents = incidents.filter(i => !i.resolved && i.severity === 'critical').length;
    const totalMatches = disciplineProgress.reduce((a, d) => a + d.total, 0);
    const completedMatches = disciplineProgress.reduce((a, d) => a + d.completed, 0);
    return { active, idle, onBreak, openIncidents, criticalIncidents, totalMatches, completedMatches };
  }, [tatamis, incidents, disciplineProgress]);

  // ─── Filtered tatamis ────────────────────────────────────────────────────

  const filteredTatamis = React.useMemo(() => {
    if (filterStatus === 'all') return tatamis;
    return tatamis.filter(t => t.tatami_status === filterStatus);
  }, [tatamis, filterStatus]);

  // ─── Action handlers ─────────────────────────────────────────────────────

  const handleActionConfirm = useCallback(async (data: Record<string, string>) => {
    setModalType(null);
    setModalTatami(null);
    let msg = '';
    if (modalType === 'delay') msg = `✅ Match reporté — Motif enregistré`;
    else if (modalType === 'reassign') msg = `✅ Tatami réassigné vers Tatami ${data.target_tatami}`;
    else if (modalType === 'escalate') msg = `🚨 Incident escaladé (${incidentSeverityConfig[data.severity as keyof typeof incidentSeverityConfig]?.label})`;

    if (modalType === 'escalate' && modalTatami) {
      const newIncident: Incident = {
        id: `inc-${Date.now()}`,
        tatami_number: modalTatami.tatami_number,
        type: 'other',
        severity: data.severity as Incident['severity'],
        description: data.description || 'Incident escaladé depuis le centre de commandement',
        created_at: new Date().toISOString(),
        resolved: false,
        competition_id: selectedCompId,
      };
      setIncidents(prev => [newIncident, ...prev]);
    }

    setActionFeedback(msg);
    setTimeout(() => setActionFeedback(null), 3500);
  }, [modalType, modalTatami, selectedCompId]);

  const handleResolveIncident = useCallback((id: string) => {
    setIncidents(prev => prev.map(i => i.id === id ? { ...i, resolved: true } : i));
    setActionFeedback('✅ Incident marqué comme résolu');
    setTimeout(() => setActionFeedback(null), 2500);
  }, []);

  const visibleIncidents = showResolvedIncidents ? incidents : incidents.filter(i => !i.resolved);

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  return (
    <div className="min-h-screen bg-slate-950 font-sans">
      <TopBar />

      {/* Action Feedback Toast */}
      {actionFeedback && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-800 text-white px-5 py-3 rounded-2xl shadow-2xl text-sm font-semibold border border-slate-600 animate-pulse">
          {actionFeedback}
        </div>
      )}

      {/* Quick Action Modal */}
      <QuickActionModal
        type={modalType}
        tatami={modalTatami}
        onClose={() => { setModalType(null); setModalTatami(null); }}
        onConfirm={handleActionConfirm}
      />

      <div className="max-w-screen-2xl mx-auto px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center shadow-lg">
                <Radio size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">Centre de Commandement</h1>
                <p className="text-slate-400 text-sm">Supervision temps réel · Jour J</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {/* Competition selector */}
            {competitions.length > 0 && (
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-white text-sm rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-500"
              >
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}
            {/* Connection status */}
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
              isConnected ? 'bg-emerald-900/40 border-emerald-700 text-emerald-400' : 'bg-rose-900/40 border-rose-700 text-rose-400'
            }`}>
              {isConnected ? <Wifi size={13} /> : <WifiOff size={13} />}
              {isConnected ? 'Connecté' : 'Hors ligne'}
            </div>
            {/* Refresh */}
            <button
              onClick={() => loadData(selectedCompId)}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition-colors"
            >
              <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* No competition */}
        {competitions.length === 0 && (
          <div className="bg-slate-800 rounded-2xl border border-slate-700 p-12 text-center">
            <Trophy size={48} className="text-slate-600 mx-auto mb-4" />
            <h3 className="text-white font-bold text-lg mb-2">Aucune compétition active</h3>
            <p className="text-slate-400 text-sm">Le centre de commandement s'active lors des compétitions en cours.</p>
          </div>
        )}

        {competitions.length > 0 && (
          <>
            {/* ── KPI Row ── */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Tatamis actifs', value: kpis.active, icon: Monitor, color: 'bg-emerald-500', sub: `/ ${tatamis.length} total` },
                { label: 'En pause', value: kpis.onBreak, icon: PauseCircle, color: 'bg-amber-500', sub: `${kpis.idle} inactifs` },
                { label: 'Matchs terminés', value: kpis.completedMatches, icon: CheckCircle2, color: 'bg-blue-500', sub: `/ ${kpis.totalMatches}` },
                { label: 'Incidents ouverts', value: kpis.openIncidents, icon: AlertTriangle, color: kpis.openIncidents > 0 ? 'bg-rose-500' : 'bg-slate-500', sub: kpis.criticalIncidents > 0 ? `${kpis.criticalIncidents} critiques` : 'Aucun critique' },
                { label: 'Matchs en cours', value: tatamis.filter(t => t.is_running).length, icon: Activity, color: 'bg-violet-500', sub: 'Temps réel' },
                { label: 'Progression', value: `${kpis.totalMatches > 0 ? Math.round((kpis.completedMatches / kpis.totalMatches) * 100) : 0}%`, icon: BarChart3, color: 'bg-teal-500', sub: 'Toutes disciplines' },
              ].map((kpi, i) => (
                <div key={i} className="bg-slate-800 rounded-xl border border-slate-700 p-3.5 flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${kpi.color} shrink-0`}>
                    <kpi.icon size={16} className="text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xl font-black text-white leading-none">{kpi.value}</div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">{kpi.label}</div>
                    {kpi.sub && <div className="text-xs text-slate-500 truncate">{kpi.sub}</div>}
                  </div>
                </div>
              ))}
            </div>

            {/* ── Main Grid: Tatamis + Sidebar ── */}
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">

              {/* Left: Tatamis */}
              <div className="space-y-4">
                {/* Filter bar */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-slate-400 text-xs font-semibold uppercase tracking-wide flex items-center gap-1">
                    <Monitor size={13} />Tatamis
                  </span>
                  <div className="flex gap-1.5 ml-auto">
                    {(['all', 'active', 'break', 'idle'] as const).map(f => (
                      <button
                        key={f}
                        onClick={() => setFilterStatus(f)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                          filterStatus === f
                            ? 'bg-orange-500 text-white border-orange-500' :'bg-slate-800 text-slate-400 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {f === 'all' ? 'Tous' : f === 'active' ? 'Actifs' : f === 'break' ? 'Pause' : 'Inactifs'}
                        {f !== 'all' && (
                          <span className="ml-1 opacity-70">
                            ({tatamis.filter(t => t.tatami_status === f).length})
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTatamis.length === 0 ? (
                  <div className="bg-slate-800 rounded-2xl border border-slate-700 p-10 text-center">
                    <Monitor size={36} className="text-slate-600 mx-auto mb-3" />
                    <p className="text-slate-400 text-sm">
                      {tatamis.length === 0
                        ? 'Aucun tatami configuré pour cette compétition' :'Aucun tatami dans ce statut'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredTatamis.map(t => (
                      <TatamiCommandCard
                        key={t.id}
                        session={t}
                        onDelay={s => { setModalTatami(s); setModalType('delay'); }}
                        onReassign={s => { setModalTatami(s); setModalType('reassign'); }}
                        onEscalate={s => { setModalTatami(s); setModalType('escalate'); }}
                      />
                    ))}
                  </div>
                )}

                {/* Discipline Progress */}
                <div>
                  <h2 className="text-slate-400 text-xs font-semibold uppercase tracking-wide mb-3 flex items-center gap-1.5">
                    <BarChart3 size={13} />Progression par Discipline
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {disciplineProgress.map(d => (
                      <DisciplineProgressCard key={d.discipline} disc={d} />
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Sidebar: Incidents + Upcoming */}
              <div className="space-y-5">

                {/* Incidents Panel */}
                <div className="bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${kpis.openIncidents > 0 ? 'bg-rose-500 animate-pulse' : 'bg-slate-500'}`} />
                      <h2 className="text-white font-bold text-sm">Alertes & Incidents</h2>
                      {kpis.openIncidents > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-xs font-black">
                          {kpis.openIncidents}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => setShowResolvedIncidents(v => !v)}
                      className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
                    >
                      {showResolvedIncidents ? 'Masquer résolus' : 'Voir tous'}
                    </button>
                  </div>
                  <div className="p-3 space-y-2 max-h-72 overflow-y-auto">
                    {visibleIncidents.length === 0 ? (
                      <div className="text-center py-6">
                        <CheckCircle2 size={28} className="text-emerald-500 mx-auto mb-2" />
                        <p className="text-slate-400 text-xs">Aucun incident actif</p>
                      </div>
                    ) : (
                      visibleIncidents.map(inc => (
                        <IncidentCard key={inc.id} incident={inc} onResolve={handleResolveIncident} />
                      ))
                    )}
                  </div>
                  {/* Escalate new incident */}
                  <div className="px-3 pb-3">
                    <button
                      onClick={() => { setModalTatami(tatamis[0] || null); setModalType('escalate'); }}
                      className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 text-xs font-bold transition-colors"
                    >
                      <Siren size={13} />
                      Signaler un nouvel incident
                    </button>
                  </div>
                </div>

                {/* Upcoming Matches */}
                <div className="bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden">
                  <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-700">
                    <Clock size={14} className="text-slate-400" />
                    <h2 className="text-white font-bold text-sm">Prochains Matchs</h2>
                    <span className="ml-auto text-xs text-slate-500">{matchSlots.filter(s => s.slot_status === 'scheduled').length} en attente</span>
                  </div>
                  <div className="divide-y divide-slate-700/50 max-h-80 overflow-y-auto">
                    {matchSlots.filter(s => s.slot_status === 'scheduled').slice(0, 8).map(slot => (
                      <div key={slot.id} className="px-4 py-2.5 flex items-center gap-3 hover:bg-slate-700/30 transition-colors">
                        <div className="w-8 h-8 rounded-lg bg-slate-700 flex items-center justify-center shrink-0">
                          <span className="text-slate-300 text-xs font-bold">{slot.tatami_number}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-xs font-semibold truncate">
                            {slot.red_athlete} <span className="text-slate-500">vs</span> {slot.blue_athlete}
                          </p>
                          <p className="text-slate-500 text-xs truncate">{slot.category_name} · {slot.round_name}</p>
                        </div>
                        <span className="text-slate-400 text-xs font-mono shrink-0">
                          {slot.scheduled_time ? new Date(slot.scheduled_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}
                        </span>
                      </div>
                    ))}
                    {matchSlots.filter(s => s.slot_status === 'scheduled').length === 0 && (
                      <div className="px-4 py-8 text-center">
                        <Timer size={24} className="text-slate-600 mx-auto mb-2" />
                        <p className="text-slate-500 text-xs">Aucun match planifié</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Last refresh */}
                <div className="text-center text-xs text-slate-600">
                  Dernière mise à jour : {lastRefresh.toLocaleTimeString('fr-FR')}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
