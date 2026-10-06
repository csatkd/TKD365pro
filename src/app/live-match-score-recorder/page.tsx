'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Swords, Trophy, Play, CheckCircle2, Clock, X, Loader2, Wifi, WifiOff, RefreshCw, Plus, Minus, Crown, ChevronDown, ChevronRight, Save, Search, Zap, RotateCcw } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type WinnerSide = 'red' | 'blue' | '';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city?: string | null;
  status: string;
}

interface LiveMatch {
  id: string;
  competition_id: string | null;
  red_athlete_name: string;
  red_club: string;
  blue_athlete_name: string;
  blue_club: string;
  category_name: string | null;
  round_name: string | null;
  tatami_number: number;
  tatami_name: string | null;
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  bout_status: MatchStatus;
  winner: WinnerSide | 'draw' | 'none';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface NewMatchForm {
  red_athlete_name: string;
  red_club: string;
  blue_athlete_name: string;
  blue_club: string;
  category_name: string;
  round_name: string;
  tatami_number: string;
  tatami_name: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:     { label: 'En attente',  color: 'bg-slate-100 text-slate-600',   icon: <Clock size={12} /> },
  in_progress: { label: 'En cours',    color: 'bg-amber-100 text-amber-700',   icon: <Play size={12} /> },
  completed:   { label: 'Terminé',     color: 'bg-green-100 text-green-700',   icon: <CheckCircle2 size={12} /> },
  cancelled:   { label: 'Annulé',      color: 'bg-red-100 text-red-600',       icon: <X size={12} /> },
};

const ROUND_OPTIONS = ['Préliminaires', 'Quarts de finale', 'Demi-finales', 'Finale', 'Petite finale', 'Round 1', 'Round 2', 'Round 3'];
const CATEGORY_OPTIONS = ['Poids léger', 'Poids moyen', 'Poids lourd', 'Toutes catégories', '-45kg', '-49kg', '-53kg', '-57kg', '-62kg', '-67kg', '-73kg', '-80kg', '+80kg'];

// ─── Score Counter ────────────────────────────────────────────────────────────

function ScoreCounter({
  value, onChange, disabled, label, color = 'blue',
}: {
  value: number; onChange: (v: number) => void;
  disabled?: boolean; label: string; color?: 'red' | 'blue' | 'amber';
}) {
  const colorMap = {
    red:   { btn: 'bg-red-500 hover:bg-red-600',     text: 'text-red-700',   border: 'border-red-200',   label: 'text-red-600' },
    blue:  { btn: 'bg-blue-500 hover:bg-blue-600',   text: 'text-blue-700',  border: 'border-blue-200',  label: 'text-blue-600' },
    amber: { btn: 'bg-amber-500 hover:bg-amber-600', text: 'text-amber-700', border: 'border-amber-200', label: 'text-amber-600' },
  };
  const c = colorMap[color];
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className={`text-xs font-semibold uppercase tracking-wide ${c.label}`}>{label}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-9 h-9 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed font-bold"
        >
          <Minus size={14} />
        </button>
        <div className={`w-16 h-12 flex items-center justify-center text-2xl font-bold ${c.text} border-2 ${c.border} rounded-xl bg-white`}>
          {value}
        </div>
        <button
          onClick={() => onChange(Math.min(99, value + 1))}
          disabled={disabled || value >= 99}
          className={`w-9 h-9 rounded-xl text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${c.btn}`}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Match Card ───────────────────────────────────────────────────────────────

function MatchCard({
  match,
  onUpdate,
  onDelete,
}: {
  match: LiveMatch;
  onUpdate: (id: string, updates: Partial<LiveMatch>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(match.bout_status === 'in_progress');
  const [redScore, setRedScore] = useState(match.red_score);
  const [blueScore, setBlueScore] = useState(match.blue_score);
  const [redGamJeom, setRedGamJeom] = useState(match.red_gam_jeom);
  const [blueGamJeom, setBlueGamJeom] = useState(match.blue_gam_jeom);
  const [winner, setWinner] = useState<WinnerSide>(
    match.winner === 'red' ? 'red' : match.winner === 'blue' ? 'blue' : ''
  );
  const [notes, setNotes] = useState(match.notes || '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isCompleted = match.bout_status === 'completed';
  const isCancelled = match.bout_status === 'cancelled';
  const isLocked = isCompleted || isCancelled;

  // Effective scores (gam-jeom adds to opponent)
  const redEffective = redScore + Math.floor(blueGamJeom / 2);
  const blueEffective = blueScore + Math.floor(redGamJeom / 2);

  const handleSave = async (newStatus: MatchStatus) => {
    setSaving(true);
    try {
      const winnerValue = winner === 'red' ? 'red' : winner === 'blue' ? 'blue' : 'none';
      await onUpdate(match.id, {
        red_score: redScore,
        blue_score: blueScore,
        red_gam_jeom: redGamJeom,
        blue_gam_jeom: blueGamJeom,
        winner: winnerValue,
        bout_status: newStatus,
        notes: notes || null,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm('Supprimer ce match ?')) return;
    setDeleting(true);
    try {
      await onDelete(match.id);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className={`border rounded-2xl overflow-hidden transition-all ${
      isCompleted ? 'border-green-200 bg-green-50/20' :
      match.bout_status === 'in_progress' ? 'border-amber-300 bg-amber-50/20 shadow-md' :
      isCancelled ? 'border-red-200 bg-red-50/10 opacity-70': 'border-slate-200 bg-white'
    }`}>
      {/* Header */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50/50 transition-colors text-left"
      >
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 ${STATUS_CONFIG[match.bout_status].color}`}>
            {STATUS_CONFIG[match.bout_status].icon}
            {STATUS_CONFIG[match.bout_status].label}
          </span>
          {match.tatami_name && (
            <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full shrink-0">{match.tatami_name}</span>
          )}
          {match.category_name && (
            <span className="text-xs text-slate-500 shrink-0">{match.category_name}</span>
          )}
          {match.round_name && (
            <span className="text-xs font-medium text-slate-600 shrink-0">· {match.round_name}</span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          {isCompleted && match.winner !== 'none' && (
            <span className="flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
              <Trophy size={11} />
              {match.winner === 'red' ? match.red_athlete_name : match.blue_athlete_name}
            </span>
          )}
          {expanded ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
        </div>
      </button>

      {/* Athletes summary (always visible) */}
      <div className="px-4 pb-3 flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-red-500 shrink-0" />
            <span className="text-sm font-semibold text-slate-800 truncate">{match.red_athlete_name}</span>
            <span className="text-xs text-slate-400 truncate hidden sm:block">{match.red_club}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xl font-black text-red-600">{redEffective}</span>
          <span className="text-slate-300 font-bold">–</span>
          <span className="text-xl font-black text-blue-600">{blueEffective}</span>
        </div>
        <div className="flex-1 min-w-0 text-right">
          <div className="flex items-center justify-end gap-2">
            <span className="text-xs text-slate-400 truncate hidden sm:block">{match.blue_club}</span>
            <span className="text-sm font-semibold text-slate-800 truncate">{match.blue_athlete_name}</span>
            <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
          </div>
        </div>
      </div>

      {/* Expanded scoring panel */}
      {expanded && !isLocked && (
        <div className="border-t border-slate-100 px-4 pt-4 pb-4 space-y-4">
          {/* Score inputs */}
          <div className="grid grid-cols-2 gap-4 bg-slate-50 rounded-2xl p-4">
            {/* Red side */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-3 h-3 rounded-full bg-red-500" />
                <p className="text-xs font-bold text-red-600 uppercase tracking-wide truncate">{match.red_athlete_name}</p>
              </div>
              <ScoreCounter value={redScore} onChange={setRedScore} label="Points" color="red" />
              <ScoreCounter value={redGamJeom} onChange={setRedGamJeom} label="Gam-Jeom" color="amber" />
            </div>
            {/* Blue side */}
            <div className="space-y-3">
              <div className="flex items-center justify-end gap-2 mb-1">
                <p className="text-xs font-bold text-blue-600 uppercase tracking-wide truncate">{match.blue_athlete_name}</p>
                <span className="w-3 h-3 rounded-full bg-blue-500" />
              </div>
              <ScoreCounter value={blueScore} onChange={setBlueScore} label="Points" color="blue" />
              <ScoreCounter value={blueGamJeom} onChange={setBlueGamJeom} label="Gam-Jeom" color="amber" />
            </div>
          </div>

          {/* Effective score display */}
          <div className="flex items-center justify-center gap-4 bg-white border border-slate-200 rounded-xl py-3">
            <div className="text-center">
              <p className="text-xs text-slate-400 mb-0.5">Score effectif</p>
              <p className="text-3xl font-black text-red-600">{redEffective}</p>
            </div>
            <div className="text-slate-300 text-2xl font-bold">vs</div>
            <div className="text-center">
              <p className="text-xs text-slate-400 mb-0.5">Score effectif</p>
              <p className="text-3xl font-black text-blue-600">{blueEffective}</p>
            </div>
          </div>

          {/* Winner selection */}
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Désigner le vainqueur</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setWinner(winner === 'red' ? '' : 'red')}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 transition-all text-sm font-semibold ${
                  winner === 'red' ?'border-red-400 bg-red-50 text-red-700' :'border-slate-200 bg-white text-slate-600 hover:border-red-200'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-red-500 shrink-0" />
                <span className="truncate">{match.red_athlete_name}</span>
                {winner === 'red' && <Crown size={14} className="text-red-500 shrink-0 ml-auto" />}
              </button>
              <button
                onClick={() => setWinner(winner === 'blue' ? '' : 'blue')}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 transition-all text-sm font-semibold ${
                  winner === 'blue' ?'border-blue-400 bg-blue-50 text-blue-700' :'border-slate-200 bg-white text-slate-600 hover:border-blue-200'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
                <span className="truncate">{match.blue_athlete_name}</span>
                {winner === 'blue' && <Crown size={14} className="text-blue-500 shrink-0 ml-auto" />}
              </button>
            </div>
          </div>

          {/* Notes */}
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Notes (DSQ, RSC, abandon, blessure…)"
            rows={2}
            className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
          />

          {/* Action buttons */}
          <div className="flex gap-2 flex-wrap">
            {match.bout_status === 'pending' && (
              <button
                onClick={() => handleSave('in_progress')}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                Démarrer
              </button>
            )}
            {match.bout_status === 'in_progress' && (
              <button
                onClick={() => handleSave('in_progress')}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-600 hover:bg-slate-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Sauvegarder
              </button>
            )}
            <button
              onClick={() => handleSave('completed')}
              disabled={saving || !winner}
              className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Valider résultat
            </button>
            <button
              onClick={() => handleSave('cancelled')}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 bg-red-100 hover:bg-red-200 text-red-700 text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 ml-auto"
            >
              <X size={14} /> Annuler
            </button>
          </div>
        </div>
      )}

      {/* Completed result display */}
      {expanded && isCompleted && (
        <div className="border-t border-slate-100 px-4 pt-4 pb-4 space-y-3">
          <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2.5">
            <CheckCircle2 size={15} />
            <span>
              Résultat validé —{' '}
              <strong>
                {match.winner === 'red' ? match.red_athlete_name : match.winner === 'blue' ? match.blue_athlete_name : 'Nul'}
              </strong>{' '}
              remporte le match
            </span>
          </div>
          {match.notes && (
            <p className="text-xs text-slate-500 italic">{match.notes}</p>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => onUpdate(match.id, { bout_status: 'in_progress', winner: 'none' })}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <RotateCcw size={12} /> Rouvrir
            </button>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors ml-auto"
            >
              {deleting ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />} Supprimer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── New Match Form ───────────────────────────────────────────────────────────

function NewMatchModal({
  competitionId,
  onClose,
  onCreated,
  addToast,
}: {
  competitionId: string | null;
  onClose: () => void;
  onCreated: () => void;
  addToast: (t: { type: string; message: string }) => void;
}) {
  const supabase = createClient();
  const [form, setForm] = useState<NewMatchForm>({
    red_athlete_name: '',
    red_club: '',
    blue_athlete_name: '',
    blue_club: '',
    category_name: '',
    round_name: '',
    tatami_number: '1',
    tatami_name: 'Tatami 1',
  });
  const [saving, setSaving] = useState(false);

  const set = (k: keyof NewMatchForm, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleCreate = async () => {
    if (!form.red_athlete_name.trim() || !form.blue_athlete_name.trim()) {
      addToast({ type: 'error', message: 'Les noms des deux athlètes sont requis' });
      return;
    }
    setSaving(true);
    const { error } = await supabase.from('referee_bouts').insert({
      competition_id: competitionId || null,
      bout_type: 'kyorugi',
      bout_status: 'pending',
      red_athlete_name: form.red_athlete_name.trim(),
      red_club: form.red_club.trim() || null,
      blue_athlete_name: form.blue_athlete_name.trim(),
      blue_club: form.blue_club.trim() || null,
      category_name: form.category_name.trim() || null,
      round_name: form.round_name.trim() || null,
      tatami_number: parseInt(form.tatami_number) || 1,
      tatami_name: form.tatami_name.trim() || null,
      red_score: 0,
      blue_score: 0,
      red_gam_jeom: 0,
      blue_gam_jeom: 0,
      winner: 'none',
      duration_secs: 0,
      time_remaining_secs: 120,
      is_running: false,
    });
    setSaving(false);
    if (error) {
      addToast({ type: 'error', message: error.message });
      return;
    }
    addToast({ type: 'success', message: 'Match créé avec succès' });
    onCreated();
    onClose();
  };

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-100 sticky top-0 bg-white z-10">
          <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Swords size={16} className="text-primary-600" /> Nouveau match
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {/* Red athlete */}
          <div className="bg-red-50 border border-red-100 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-3 h-3 rounded-full bg-red-500" />
              <p className="text-sm font-bold text-red-700">Athlète Rouge</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nom *</label>
                <input className={inputCls} placeholder="Nom complet" value={form.red_athlete_name}
                  onChange={e => set('red_athlete_name', e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club</label>
                <input className={inputCls} placeholder="Club" value={form.red_club}
                  onChange={e => set('red_club', e.target.value)} />
              </div>
            </div>
          </div>

          {/* Blue athlete */}
          <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-3 h-3 rounded-full bg-blue-500" />
              <p className="text-sm font-bold text-blue-700">Athlète Bleu</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nom *</label>
                <input className={inputCls} placeholder="Nom complet" value={form.blue_athlete_name}
                  onChange={e => set('blue_athlete_name', e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club</label>
                <input className={inputCls} placeholder="Club" value={form.blue_club}
                  onChange={e => set('blue_club', e.target.value)} />
              </div>
            </div>
          </div>

          {/* Match details */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Catégorie</label>
              <select className={inputCls} value={form.category_name} onChange={e => set('category_name', e.target.value)}>
                <option value="">— Sélectionner —</option>
                {CATEGORY_OPTIONS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Round</label>
              <select className={inputCls} value={form.round_name} onChange={e => set('round_name', e.target.value)}>
                <option value="">— Sélectionner —</option>
                {ROUND_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">N° Tatami</label>
              <input type="number" min="1" max="20" className={inputCls} value={form.tatami_number}
                onChange={e => set('tatami_number', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Nom Tatami</label>
              <input className={inputCls} placeholder="ex: Tatami A" value={form.tatami_name}
                onChange={e => set('tatami_name', e.target.value)} />
            </div>
          </div>
        </div>
        <div className="flex gap-3 p-5 pt-0 sticky bottom-0 bg-white border-t border-slate-100">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">
            Annuler
          </button>
          <button
            onClick={handleCreate}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Créer le match
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function LiveMatchScoreRecorderPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { addToast, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [showNewModal, setShowNewModal] = useState(false);
  const [filterStatus, setFilterStatus] = useState<MatchStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [stats, setStats] = useState({ total: 0, pending: 0, inProgress: 0, completed: 0 });

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Load competitions ──
  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status')
      .in('status', ['active', 'in_progress', 'ongoing', 'published', 'open'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) {
      setCompetitions(data);
      setSelectedCompId(data[0].id);
    } else {
      // Load any competitions if no active ones
      const { data: all } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, status')
        .order('date_start', { ascending: false })
        .limit(10);
      if (all) {
        setCompetitions(all);
        if (all.length > 0) setSelectedCompId(all[0].id);
      }
    }
  }, [supabase]);

  // ── Load matches ──
  const loadMatches = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('referee_bouts')
      .select('*')
      .eq('bout_type', 'kyorugi')
      .order('created_at', { ascending: false });

    if (selectedCompId) {
      query = query.eq('competition_id', selectedCompId);
    }

    const { data, error } = await query;
    setLoading(false);
    if (error) {
      addToast({ type: 'error', message: error.message });
      return;
    }
    const rows = (data || []) as LiveMatch[];
    setMatches(rows);
    setStats({
      total: rows.length,
      pending: rows.filter(m => m.bout_status === 'pending').length,
      inProgress: rows.filter(m => m.bout_status === 'in_progress').length,
      completed: rows.filter(m => m.bout_status === 'completed').length,
    });
  }, [supabase, selectedCompId, addToast]);

  // ── Realtime subscription ──
  const setupRealtime = useCallback(() => {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }
    const channel = supabase
      .channel('live-match-recorder')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'referee_bouts',
      }, () => {
        loadMatches();
      })
      .subscribe(status => {
        setIsOnline(status === 'SUBSCRIBED');
      });
    channelRef.current = channel;
  }, [supabase, loadMatches]);

  useEffect(() => {
    loadCompetitions();
  }, [loadCompetitions]);

  useEffect(() => {
    loadMatches();
    setupRealtime();
    return () => {
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, [loadMatches, setupRealtime]);

  // ── Update match ──
  const handleUpdate = useCallback(async (id: string, updates: Partial<LiveMatch>) => {
    const { error } = await supabase
      .from('referee_bouts')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      addToast({ type: 'error', message: error.message });
      return;
    }
    addToast({ type: 'success', message: 'Match mis à jour' });
    await loadMatches();
  }, [supabase, addToast, loadMatches]);

  // ── Delete match ──
  const handleDelete = useCallback(async (id: string) => {
    const { error } = await supabase.from('referee_bouts').delete().eq('id', id);
    if (error) {
      addToast({ type: 'error', message: error.message });
      return;
    }
    addToast({ type: 'success', message: 'Match supprimé' });
    await loadMatches();
  }, [supabase, addToast, loadMatches]);

  // ── Filtered matches ──
  const filteredMatches = matches.filter(m => {
    const statusOk = filterStatus === 'all' || m.bout_status === filterStatus;
    const searchOk = !searchQuery ||
      m.red_athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.blue_athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.red_club || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.blue_club || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.category_name || '').toLowerCase().includes(searchQuery.toLowerCase());
    return statusOk && searchOk;
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {showNewModal && (
        <NewMatchModal
          competitionId={selectedCompId || null}
          onClose={() => setShowNewModal(false)}
          onCreated={loadMatches}
          addToast={addToast}
        />
      )}

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Swords size={22} className="text-primary-600" />
              <h1 className="text-2xl font-black text-slate-900">Saisie Scores Live</h1>
              <span className={`flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                isOnline ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
              }`}>
                {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
                {isOnline ? 'Temps réel' : 'Hors ligne'}
              </span>
            </div>
            <p className="text-sm text-slate-500">Enregistrement des scores, vainqueurs et statuts de matchs en direct</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadMatches}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 transition-colors"
              title="Actualiser"
            >
              <RefreshCw size={16} />
            </button>
            <button
              onClick={() => setShowNewModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-colors shadow-sm"
            >
              <Plus size={16} /> Nouveau match
            </button>
          </div>
        </div>

        {/* Stats cards */}
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Total', value: stats.total, color: 'bg-slate-100 text-slate-700', icon: <Swords size={14} /> },
            { label: 'En attente', value: stats.pending, color: 'bg-slate-100 text-slate-600', icon: <Clock size={14} /> },
            { label: 'En cours', value: stats.inProgress, color: 'bg-amber-100 text-amber-700', icon: <Zap size={14} /> },
            { label: 'Terminés', value: stats.completed, color: 'bg-green-100 text-green-700', icon: <Trophy size={14} /> },
          ].map(s => (
            <div key={s.label} className={`rounded-2xl p-3 ${s.color} flex flex-col items-center gap-1`}>
              {s.icon}
              <p className="text-2xl font-black">{s.value}</p>
              <p className="text-xs font-semibold opacity-80">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Competition selector */}
        {competitions.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Compétition</label>
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
            >
              <option value="">— Tous les matchs —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.city ? ` · ${c.city}` : ''}{c.date_start ? ` (${new Date(c.date_start).toLocaleDateString('fr-FR')})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Filters */}
        <div className="flex gap-2 flex-wrap items-center">
          <div className="relative flex-1 min-w-48">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher un athlète, club…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>
          <div className="flex gap-1.5">
            {(['all', 'pending', 'in_progress', 'completed'] as const).map(s => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  filterStatus === s
                    ? 'bg-primary-600 text-white' :'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {s === 'all' ? 'Tous' : s === 'pending' ? 'En attente' : s === 'in_progress' ? 'En cours' : 'Terminés'}
              </button>
            ))}
          </div>
        </div>

        {/* Match list */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={28} className="animate-spin text-primary-500" />
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
            <Swords size={40} className="text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-semibold">Aucun match trouvé</p>
            <p className="text-sm text-slate-400 mt-1">
              {matches.length === 0
                ? 'Créez votre premier match pour commencer la saisie des scores' :'Aucun match ne correspond aux filtres sélectionnés'}
            </p>
            {matches.length === 0 && (
              <button
                onClick={() => setShowNewModal(true)}
                className="mt-4 flex items-center gap-2 px-4 py-2 bg-primary-600 text-white text-sm font-bold rounded-xl mx-auto hover:bg-primary-700 transition-colors"
              >
                <Plus size={14} /> Créer un match
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredMatches.map(match => (
              <MatchCard
                key={match.id}
                match={match}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}

        {/* Summary footer */}
        {filteredMatches.length > 0 && (
          <div className="text-center text-xs text-slate-400 pb-4">
            {filteredMatches.length} match{filteredMatches.length > 1 ? 's' : ''} affiché{filteredMatches.length > 1 ? 's' : ''}
            {filterStatus !== 'all' || searchQuery ? ` (filtrés sur ${matches.length} total)` : ''}
          </div>
        )}
      </div>
    </div>
  );
}
