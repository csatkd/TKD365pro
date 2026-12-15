'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import {
  Swords, Save, Play, CheckCircle2, Clock, X, ChevronDown, ChevronRight,
  Loader2, Wifi, WifiOff, Trophy, AlertTriangle, Plus, Minus, RefreshCw,
  Shield, Zap, Target, Users, Filter,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type Gender = 'H' | 'F' | 'Mixte';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface MatchPairing {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: Gender;
  format: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_license: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_license: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  time_slot: string | null;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  notes: string;
}

interface ScoreEntry {
  points1: number;
  points2: number;
  penalties1: number;
  penalties2: number;
  winner: 'athlete1' | 'athlete2' | '';
  notes: string;
}

interface CategoryGroup {
  key: string;
  weight_category: string;
  age_category: string;
  gender: Gender;
  matches: MatchPairing[];
  expanded: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:     { label: 'En attente',  color: 'bg-slate-100 text-slate-600',   icon: <Clock size={12} /> },
  in_progress: { label: 'En cours',    color: 'bg-amber-100 text-amber-700',   icon: <Play size={12} /> },
  completed:   { label: 'Terminé',     color: 'bg-green-100 text-green-700',   icon: <CheckCircle2 size={12} /> },
  cancelled:   { label: 'Annulé',      color: 'bg-red-100 text-red-600',       icon: <X size={12} /> },
};

// ─── Score Counter ────────────────────────────────────────────────────────────

function ScoreCounter({
  value, onChange, disabled, label, color = 'blue', max = 99,
}: {
  value: number; onChange: (v: number) => void; disabled?: boolean;
  label: string; color?: 'red' | 'blue' | 'amber'; max?: number;
}) {
  const colorMap = {
    red:   { btn: 'bg-red-500 hover:bg-red-600',   text: 'text-red-700',   border: 'border-red-200',   label: 'text-red-600' },
    blue:  { btn: 'bg-blue-500 hover:bg-blue-600', text: 'text-blue-700',  border: 'border-blue-200',  label: 'text-blue-600' },
    amber: { btn: 'bg-amber-500 hover:bg-amber-600', text: 'text-amber-700', border: 'border-amber-200', label: 'text-amber-600' },
  };
  const c = colorMap[color];
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className={`text-xs font-700 uppercase tracking-wide ${c.label}`}>{label}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-9 h-9 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed font-bold"
        >
          <Minus size={14} />
        </button>
        <div className={`w-16 h-12 flex items-center justify-center text-2xl font-800 ${c.text} border-2 ${c.border} rounded-xl bg-white`}>
          {value}
        </div>
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={disabled || value >= max}
          className={`w-9 h-9 rounded-xl text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${c.btn}`}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Match Score Card ─────────────────────────────────────────────────────────

function MatchScoreCard({
  match,
  onSave,
  saving,
}: {
  match: MatchPairing;
  onSave: (matchId: string, entry: ScoreEntry, newStatus: MatchStatus) => Promise<void>;
  saving: boolean;
}) {
  const [entry, setEntry] = useState<ScoreEntry>({
    points1: parseInt(match.score_athlete1) || 0,
    points2: parseInt(match.score_athlete2) || 0,
    penalties1: 0,
    penalties2: 0,
    winner: match.winner_name === match.athlete1_name ? 'athlete1'
           : match.winner_name === match.athlete2_name ? 'athlete2' : '',
    notes: match.notes || '',
  });
  const [localSaving, setLocalSaving] = useState(false);
  const [expanded, setExpanded] = useState(match.status === 'in_progress');

  // Parse penalties from score string if stored as "pts|pen" format
  useEffect(() => {
    const s1 = match.score_athlete1 || '';
    const s2 = match.score_athlete2 || '';
    const [p1, pen1] = s1.includes('|') ? s1.split('|').map(Number) : [parseInt(s1) || 0, 0];
    const [p2, pen2] = s2.includes('|') ? s2.split('|').map(Number) : [parseInt(s2) || 0, 0];
    setEntry({
      points1: p1,
      points2: p2,
      penalties1: pen1,
      penalties2: pen2,
      winner: match.winner_name === match.athlete1_name ? 'athlete1'
             : match.winner_name === match.athlete2_name ? 'athlete2' : '',
      notes: match.notes || '',
    });
  }, [match.id, match.score_athlete1, match.score_athlete2, match.winner_name]);

  const handleSave = async (newStatus: MatchStatus) => {
    setLocalSaving(true);
    try {
      await onSave(match.id, entry, newStatus);
    } finally {
      setLocalSaving(false);
    }
  };

  const isBusy = localSaving || saving;
  const isCompleted = match.status === 'completed';

  const score1Display = entry.points1 + (entry.penalties1 > 0 ? ` (-${entry.penalties1})` : '');
  const score2Display = entry.points2 + (entry.penalties2 > 0 ? ` (-${entry.penalties2})` : '');
  const net1 = entry.points1 - entry.penalties1 * 0.5;
  const net2 = entry.points2 - entry.penalties2 * 0.5;

  return (
    <div className={`border rounded-2xl overflow-hidden transition-all ${
      isCompleted ? 'border-green-200 bg-green-50/30' :
      match.status === 'in_progress' ? 'border-amber-300 bg-amber-50/30 shadow-md' :
      'border-navy-200 bg-white'
    }`}>
      {/* Header */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className="text-sm font-700 text-navy-600">Match #{match.match_number}</span>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${STATUS_CONFIG[match.status].color}`}>
            {STATUS_CONFIG[match.status].icon}
            {STATUS_CONFIG[match.status].label}
          </span>
          {match.tatami && (
            <span className="text-xs text-navy-400 bg-slate-100 px-2 py-0.5 rounded-full">{match.tatami}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {isCompleted && match.winner_name && (
            <span className="flex items-center gap-1 text-xs font-600 text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
              <Trophy size={11} /> {match.winner_name}
            </span>
          )}
          {expanded ? <ChevronDown size={16} className="text-navy-400" /> : <ChevronRight size={16} className="text-navy-400" />}
        </div>
      </button>

      {/* Athlete names summary (always visible) */}
      <div className="px-4 pb-3 flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2">
          <div className="w-3 h-3 rounded-full bg-red-500 flex-shrink-0" />
          <span className="text-sm font-600 text-navy-800 truncate">{match.athlete1_name}</span>
          {match.athlete1_club && <span className="text-xs text-navy-400 truncate hidden sm:block">({match.athlete1_club})</span>}
        </div>
        <div className="flex items-center gap-1 text-navy-400 font-700 text-sm">
          {isCompleted ? (
            <span className="text-base font-800 text-navy-700">{match.score_athlete1?.split('|')[0] || '0'} — {match.score_athlete2?.split('|')[0] || '0'}</span>
          ) : (
            <span className="text-xs">VS</span>
          )}
        </div>
        <div className="flex-1 flex items-center justify-end gap-2">
          {match.athlete2_club && <span className="text-xs text-navy-400 truncate hidden sm:block">({match.athlete2_club})</span>}
          <span className="text-sm font-600 text-navy-800 truncate">{match.athlete2_name}</span>
          <div className="w-3 h-3 rounded-full bg-blue-500 flex-shrink-0" />
        </div>
      </div>

      {/* Expanded scoring panel */}
      {expanded && !match.is_bye && (
        <div className="border-t border-navy-100 px-4 py-4 bg-white/80">
          {/* Score inputs grid */}
          <div className="grid grid-cols-2 gap-6 mb-5">
            {/* Athlete 1 — Red corner */}
            <div className="bg-red-50 border border-red-100 rounded-xl p-4 flex flex-col gap-4">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-3 h-3 rounded-full bg-red-500" />
                <span className="text-sm font-700 text-red-700 truncate">{match.athlete1_name}</span>
              </div>
              <ScoreCounter
                value={entry.points1}
                onChange={v => setEntry(e => ({ ...e, points1: v }))}
                disabled={isBusy || isCompleted}
                label="Points"
                color="red"
              />
              <ScoreCounter
                value={entry.penalties1}
                onChange={v => setEntry(e => ({ ...e, penalties1: v }))}
                disabled={isBusy || isCompleted}
                label="Gam-Jeom"
                color="amber"
                max={20}
              />
              <div className="text-center">
                <span className="text-xs text-navy-500">Score net: </span>
                <span className="text-sm font-800 text-red-700">{net1.toFixed(1)}</span>
              </div>
            </div>

            {/* Athlete 2 — Blue corner */}
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex flex-col gap-4">
              <div className="flex items-center gap-2 mb-1 justify-end">
                <span className="text-sm font-700 text-blue-700 truncate">{match.athlete2_name}</span>
                <div className="w-3 h-3 rounded-full bg-blue-500" />
              </div>
              <ScoreCounter
                value={entry.points2}
                onChange={v => setEntry(e => ({ ...e, points2: v }))}
                disabled={isBusy || isCompleted}
                label="Points"
                color="blue"
              />
              <ScoreCounter
                value={entry.penalties2}
                onChange={v => setEntry(e => ({ ...e, penalties2: v }))}
                disabled={isBusy || isCompleted}
                label="Gam-Jeom"
                color="amber"
                max={20}
              />
              <div className="text-center">
                <span className="text-xs text-navy-500">Score net: </span>
                <span className="text-sm font-800 text-blue-700">{net2.toFixed(1)}</span>
              </div>
            </div>
          </div>

          {/* Winner selection */}
          {!isCompleted && (
            <div className="mb-4">
              <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Désigner le vainqueur</p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setEntry(e => ({ ...e, winner: e.winner === 'athlete1' ? '' : 'athlete1' }))}
                  disabled={isBusy}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 transition-all text-sm font-600 ${
                    entry.winner === 'athlete1'
                      ? 'border-red-500 bg-red-50 text-red-700' :'border-slate-200 bg-white text-navy-600 hover:border-red-300'
                  }`}
                >
                  <Trophy size={14} className={entry.winner === 'athlete1' ? 'text-red-500' : 'text-slate-400'} />
                  <span className="truncate">{match.athlete1_name}</span>
                </button>
                <button
                  onClick={() => setEntry(e => ({ ...e, winner: e.winner === 'athlete2' ? '' : 'athlete2' }))}
                  disabled={isBusy}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 transition-all text-sm font-600 ${
                    entry.winner === 'athlete2'
                      ? 'border-blue-500 bg-blue-50 text-blue-700' :'border-slate-200 bg-white text-navy-600 hover:border-blue-300'
                  }`}
                >
                  <Trophy size={14} className={entry.winner === 'athlete2' ? 'text-blue-500' : 'text-slate-400'} />
                  <span className="truncate">{match.athlete2_name}</span>
                </button>
              </div>
            </div>
          )}

          {/* Notes */}
          {!isCompleted && (
            <div className="mb-4">
              <label className="text-xs font-700 text-navy-500 uppercase tracking-wide block mb-1.5">Notes (optionnel)</label>
              <textarea
                value={entry.notes}
                onChange={e => setEntry(prev => ({ ...prev, notes: e.target.value }))}
                disabled={isBusy}
                rows={2}
                placeholder="Observations, incidents, décisions arbitrales..."
                className="w-full text-sm border border-navy-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none disabled:bg-slate-50"
              />
            </div>
          )}

          {/* Action buttons */}
          {!isCompleted ? (
            <div className="flex gap-2 flex-wrap">
              {match.status === 'pending' && (
                <button
                  onClick={() => handleSave('in_progress')}
                  disabled={isBusy}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-600 transition-colors disabled:opacity-50"
                >
                  {localSaving ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  Démarrer
                </button>
              )}
              <button
                onClick={() => handleSave(match.status === 'pending' ? 'in_progress' : match.status)}
                disabled={isBusy}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-600 transition-colors disabled:opacity-50"
              >
                {localSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Sauvegarder
              </button>
              <button
                onClick={() => handleSave('completed')}
                disabled={isBusy || !entry.winner}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-sm font-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {localSaving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Terminer le match
              </button>
              {!entry.winner && (
                <span className="flex items-center gap-1 text-xs text-amber-600 self-center">
                  <AlertTriangle size={12} /> Sélectionnez un vainqueur pour terminer
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm text-green-700 font-600">
              <CheckCircle2 size={16} />
              Match terminé — Vainqueur : <span className="font-800">{match.winner_name}</span>
            </div>
          )}
        </div>
      )}

      {/* BYE match */}
      {expanded && match.is_bye && (
        <div className="border-t border-navy-100 px-4 py-3 bg-slate-50 text-sm text-navy-500 italic">
          Match BYE — exemption automatique
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffKyorugiScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [matches, setMatches] = useState<MatchPairing[]>([]);
  const [categories, setCategories] = useState<CategoryGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterTatami, setFilterTatami] = useState<string>('all');
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .order('date_start', { ascending: false })
        .limit(30);
      if (data) setCompetitions(data);
    };
    load();
  }, []);

  // ── Load matches ───────────────────────────────────────────────────────────
  const loadMatches = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('kyorugi_match_pairings')
        .select('*')
        .eq('competition_id', selectedCompId)
        .order('round_number', { ascending: true })
        .order('match_number', { ascending: true });
      if (error) throw error;
      setMatches(data || []);
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur chargement matchs: ${err.message}` });
    } finally {
      setLoading(false);
    }
  }, [selectedCompId]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  // ── Group matches by category ──────────────────────────────────────────────
  useEffect(() => {
    const grouped = new Map<string, CategoryGroup>();
    matches.forEach(m => {
      const key = `${m.weight_category}|${m.age_category}|${m.gender}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          key,
          weight_category: m.weight_category,
          age_category: m.age_category,
          gender: m.gender,
          matches: [],
          expanded: true,
        });
      }
      grouped.get(key)!.matches.push(m);
    });
    setCategories(Array.from(grouped.values()));
  }, [matches]);

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }

    const channel = supabase
      .channel(`kyorugi-scoring-${selectedCompId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'kyorugi_match_pairings',
          filter: `competition_id=eq.${selectedCompId}`,
        },
        (payload) => {
          if (payload.eventType === 'UPDATE') {
            const updated = payload.new as MatchPairing;
            setMatches(prev => prev.map(m => m.id === updated.id ? updated : m));
          }
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      setRealtimeConnected(false);
    };
  }, [selectedCompId]);

  // ── Save score ─────────────────────────────────────────────────────────────
  const handleSaveScore = useCallback(async (
    matchId: string,
    entry: ScoreEntry,
    newStatus: MatchStatus
  ) => {
    setSaving(true);
    try {
      const match = matches.find(m => m.id === matchId);
      if (!match) return;

      const winnerName = entry.winner === 'athlete1' ? match.athlete1_name
                       : entry.winner === 'athlete2' ? match.athlete2_name : '';

      // Store score as "points|penalties" format for full fidelity
      const score1 = `${entry.points1}|${entry.penalties1}`;
      const score2 = `${entry.points2}|${entry.penalties2}`;

      const { error } = await supabase
        .from('kyorugi_match_pairings')
        .update({
          score_athlete1: score1,
          score_athlete2: score2,
          winner_name: winnerName,
          status: newStatus,
          notes: entry.notes,
        })
        .eq('id', matchId);

      if (error) throw error;

      // Optimistic local update
      setMatches(prev => prev.map(m =>
        m.id === matchId
          ? { ...m, score_athlete1: score1, score_athlete2: score2, winner_name: winnerName, status: newStatus, notes: entry.notes }
          : m
      ));

      const statusLabel = newStatus === 'completed' ? 'Match terminé' : 'Score sauvegardé';
      addToast({ type: 'success', message: `✓ ${statusLabel} — Match #${match.match_number}` });
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur sauvegarde: ${err.message}` });
    } finally {
      setSaving(false);
    }
  }, [matches]);

  // ── Toggle category ────────────────────────────────────────────────────────
  const toggleCategory = (key: string) => {
    setCategories(prev => prev.map(c => c.key === key ? { ...c, expanded: !c.expanded } : c));
  };

  // ── Filtered matches ───────────────────────────────────────────────────────
  const filteredCategories = categories.map(cat => ({
    ...cat,
    matches: cat.matches.filter(m => {
      if (filterStatus !== 'all' && m.status !== filterStatus) return false;
      if (filterTatami !== 'all' && m.tatami !== filterTatami) return false;
      return true;
    }),
  })).filter(cat => cat.matches.length > 0);

  const allTatamis = [...new Set(matches.map(m => m.tatami).filter(Boolean))];

  // ── Stats ──────────────────────────────────────────────────────────────────
  const stats = {
    total: matches.length,
    pending: matches.filter(m => m.status === 'pending').length,
    inProgress: matches.filter(m => m.status === 'in_progress').length,
    completed: matches.filter(m => m.status === 'completed').length,
  };

  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-2xl bg-primary-600 flex items-center justify-center">
              <Swords size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-800 text-navy-900">Saisie Scores Kyorugi — Temps Réel</h1>
              <p className="text-sm text-navy-500">Points, pénalités, vainqueur — sauvegarde instantanée dans le bracket</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {realtimeConnected ? (
                <span className="flex items-center gap-1.5 text-xs font-600 text-green-700 bg-green-100 px-3 py-1.5 rounded-full">
                  <Wifi size={12} /> Temps réel actif
                </span>
              ) : selectedCompId ? (
                <span className="flex items-center gap-1.5 text-xs font-600 text-slate-500 bg-slate-100 px-3 py-1.5 rounded-full">
                  <WifiOff size={12} /> Hors ligne
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Competition selector */}
        <div className="bg-white border border-navy-200 rounded-2xl p-4 mb-5 shadow-sm">
          <label className="block text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Compétition</label>
          <select
            value={selectedCompId}
            onChange={e => setSelectedCompId(e.target.value)}
            className="w-full border border-navy-200 rounded-xl px-3 py-2.5 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
          >
            <option value="">— Sélectionner une compétition —</option>
            {competitions.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Stats strip */}
        {selectedCompId && !loading && matches.length > 0 && (
          <div className="grid grid-cols-4 gap-3 mb-5">
            {[
              { label: 'Total', value: stats.total, color: 'bg-slate-100 text-slate-700', icon: <Target size={14} /> },
              { label: 'En attente', value: stats.pending, color: 'bg-slate-100 text-slate-600', icon: <Clock size={14} /> },
              { label: 'En cours', value: stats.inProgress, color: 'bg-amber-100 text-amber-700', icon: <Zap size={14} /> },
              { label: 'Terminés', value: stats.completed, color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={14} /> },
            ].map(s => (
              <div key={s.label} className={`rounded-xl px-3 py-2.5 flex items-center gap-2 ${s.color}`}>
                {s.icon}
                <div>
                  <div className="text-lg font-800 leading-none">{s.value}</div>
                  <div className="text-xs opacity-70 mt-0.5">{s.label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Filters */}
        {selectedCompId && matches.length > 0 && (
          <div className="flex flex-wrap gap-3 mb-5">
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-navy-400" />
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="border border-navy-200 rounded-xl px-3 py-1.5 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="pending">En attente</option>
                <option value="in_progress">En cours</option>
                <option value="completed">Terminés</option>
              </select>
            </div>
            {allTatamis.length > 1 && (
              <select
                value={filterTatami}
                onChange={e => setFilterTatami(e.target.value)}
                className="border border-navy-200 rounded-xl px-3 py-1.5 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous les tatamis</option>
                {allTatamis.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
            <button
              onClick={loadMatches}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={28} className="animate-spin text-primary-500" />
          </div>
        )}

        {/* No competition selected */}
        {!selectedCompId && !loading && (
          <div className="text-center py-16 text-navy-400">
            <Swords size={40} className="mx-auto mb-3 opacity-30" />
            <p className="font-600">Sélectionnez une compétition pour saisir les scores</p>
          </div>
        )}

        {/* No matches */}
        {selectedCompId && !loading && matches.length === 0 && (
          <div className="text-center py-16 text-navy-400">
            <Users size={40} className="mx-auto mb-3 opacity-30" />
            <p className="font-600">Aucun match trouvé pour cette compétition</p>
            <p className="text-sm mt-1">Générez les appariements depuis le Générateur de Brackets</p>
          </div>
        )}

        {/* Match categories */}
        {!loading && filteredCategories.map(cat => (
          <div key={cat.key} className="mb-5">
            {/* Category header */}
            <button
              onClick={() => toggleCategory(cat.key)}
              className="w-full flex items-center justify-between bg-navy-800 text-white px-4 py-3 rounded-2xl mb-3 hover:bg-navy-700 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Shield size={16} />
                <span className="font-700 text-sm">
                  {cat.weight_category} — {cat.age_category} — {cat.gender}
                </span>
                <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
                  {cat.matches.length} match{cat.matches.length > 1 ? 's' : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-white/60">
                  {cat.matches.filter(m => m.status === 'completed').length}/{cat.matches.length} terminés
                </span>
                {cat.expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </div>
            </button>

            {cat.expanded && (
              <div className="space-y-3 pl-1">
                {cat.matches.map(match => (
                  <MatchScoreCard
                    key={match.id}
                    match={match}
                    onSave={handleSaveScore}
                    saving={saving}
                  />
                ))}
              </div>
            )}
          </div>
        ))}

        {/* No results after filter */}
        {selectedCompId && !loading && matches.length > 0 && filteredCategories.length === 0 && (
          <div className="text-center py-10 text-navy-400">
            <Filter size={32} className="mx-auto mb-2 opacity-30" />
            <p className="font-600">Aucun match ne correspond aux filtres sélectionnés</p>
          </div>
        )}
      </div>
    </div>
  );
}
