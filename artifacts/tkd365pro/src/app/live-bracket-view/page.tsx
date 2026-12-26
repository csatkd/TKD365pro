'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Swords, Crown, Medal, RefreshCw, CheckCircle2, Filter, Users, ArrowRight, Edit3, Save, X, AlertCircle, Play } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { syncKyorugiProgression } from '@/lib/syncKyorugiProgression';

// ─── Types ────────────────────────────────────────────────────────────────────
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
}

interface BracketMatch {
  id: string;
  round_name: string;
  match_number: number;
  tatami?: number;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: 'red' | 'blue' | null;
  win_method: string;
  match_status: MatchStatus;
  category?: string;
  weight_category?: string;
}

interface WeightClassBracket {
  category: string;
  matches: BracketMatch[];
  rounds: string[];
  champion: string | null;
  championClub: string | null;
  rankings: RankEntry[];
}

interface RankEntry {
  rank: number;
  name: string;
  club: string;
  medal: 'gold' | 'silver' | 'bronze' | null;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const ROUND_ORDER = ['Poules', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale'];

const statusConfig: Record<MatchStatus, { label: string; dotClass: string; badgeClass: string }> = {
  scheduled:   { label: 'Planifié',  dotClass: 'bg-slate-400',                    badgeClass: 'bg-slate-100 text-slate-600' },
  in_progress: { label: 'En cours',  dotClass: 'bg-orange-500 animate-pulse',     badgeClass: 'bg-orange-100 text-orange-700' },
  completed:   { label: 'Terminé',   dotClass: 'bg-emerald-500',                  badgeClass: 'bg-emerald-100 text-emerald-700' },
  cancelled:   { label: 'Annulé',    dotClass: 'bg-red-400',                      badgeClass: 'bg-red-100 text-red-500' },
};

// ─── Score Input Modal ────────────────────────────────────────────────────────
function ScoreInputModal({
  match,
  onSave,
  onClose,
}: {
  match: BracketMatch;
  onSave: (updated: Partial<BracketMatch>) => Promise<void>;
  onClose: () => void;
}) {
  const [redScore, setRedScore] = useState(match.red_score);
  const [blueScore, setBlueScore] = useState(match.blue_score);
  const [redPen, setRedPen] = useState(match.red_penalties);
  const [bluePen, setBluePen] = useState(match.blue_penalties);
  const [winner, setWinner] = useState<'red' | 'blue' | null>(match.winner_side);
  const [method, setMethod] = useState(match.win_method || '');
  const [status, setStatus] = useState<MatchStatus>(match.match_status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (status === 'completed' && !winner) {
      setError('Sélectionnez un vainqueur pour terminer le match.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({ red_score: redScore, blue_score: blueScore, red_penalties: redPen, blue_penalties: bluePen, winner_side: winner, win_method: method, match_status: status });
      onClose();
    } catch {
      setError('Erreur lors de la sauvegarde. Réessayez.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <p className="text-xs font-600 text-slate-400 uppercase tracking-wide">Saisie Score</p>
            <h3 className="text-sm font-800 text-slate-900 mt-0.5">
              Match #{match.match_number} · {match.round_name}
              {match.category && <span className="ml-2 text-xs font-600 text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full">{match.category}</span>}
            </h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors">
            <X size={15} className="text-slate-500" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">
              <AlertCircle size={14} /> {error}
            </div>
          )}

          {/* Status */}
          <div>
            <p className="text-xs font-700 text-slate-500 uppercase tracking-wide mb-2">Statut</p>
            <div className="flex gap-2 flex-wrap">
              {(['scheduled', 'in_progress', 'completed'] as MatchStatus[]).map(s => (
                <button key={s} onClick={() => setStatus(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-700 border transition-all ${status === s ? statusConfig[s].badgeClass + ' border-current' : 'border-slate-200 text-slate-500 hover:border-slate-300'}`}>
                  {statusConfig[s].label}
                </button>
              ))}
            </div>
          </div>

          {/* Scores */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-red-50 rounded-xl p-3.5 border border-red-100">
              <div className="flex items-center gap-1.5 mb-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                <span className="text-xs font-700 text-red-800 truncate">{match.red_name || 'Rouge'}</span>
              </div>
              <p className="text-xs text-red-500 font-600 mb-1">Score</p>
              <input type="number" min={0} value={redScore} onChange={e => setRedScore(Number(e.target.value))}
                className="w-full text-2xl font-800 text-red-700 bg-white border border-red-200 rounded-lg px-2 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-red-300" />
              <p className="text-xs text-red-400 font-600 mt-2 mb-1">Gamjeom</p>
              <input type="number" min={0} value={redPen} onChange={e => setRedPen(Number(e.target.value))}
                className="w-full text-sm font-700 text-red-600 bg-white border border-red-200 rounded-lg px-2 py-1 text-center focus:outline-none focus:ring-2 focus:ring-red-300" />
            </div>
            <div className="bg-blue-50 rounded-xl p-3.5 border border-blue-100">
              <div className="flex items-center gap-1.5 mb-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span className="text-xs font-700 text-blue-800 truncate">{match.blue_name || 'Bleu'}</span>
              </div>
              <p className="text-xs text-blue-500 font-600 mb-1">Score</p>
              <input type="number" min={0} value={blueScore} onChange={e => setBlueScore(Number(e.target.value))}
                className="w-full text-2xl font-800 text-blue-700 bg-white border border-blue-200 rounded-lg px-2 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
              <p className="text-xs text-blue-400 font-600 mt-2 mb-1">Gamjeom</p>
              <input type="number" min={0} value={bluePen} onChange={e => setBluePen(Number(e.target.value))}
                className="w-full text-sm font-700 text-blue-600 bg-white border border-blue-200 rounded-lg px-2 py-1 text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
          </div>

          {/* Winner */}
          <div>
            <p className="text-xs font-700 text-slate-500 uppercase tracking-wide mb-2">Vainqueur</p>
            <div className="flex gap-2">
              <button onClick={() => setWinner('red')}
                className={`flex-1 py-2 rounded-xl text-xs font-700 border transition-all ${winner === 'red' ? 'bg-red-500 text-white border-red-500' : 'border-red-200 text-red-600 hover:bg-red-50'}`}>
                🔴 {match.red_name || 'Rouge'}
              </button>
              <button onClick={() => setWinner('blue')}
                className={`flex-1 py-2 rounded-xl text-xs font-700 border transition-all ${winner === 'blue' ? 'bg-blue-500 text-white border-blue-500' : 'border-blue-200 text-blue-600 hover:bg-blue-50'}`}>
                🔵 {match.blue_name || 'Bleu'}
              </button>
            </div>
          </div>

          {/* Method */}
          <div>
            <p className="text-xs font-700 text-slate-500 uppercase tracking-wide mb-2">Méthode</p>
            <div className="flex gap-2 flex-wrap">
              {['Points', 'RSC', 'KO', 'Disqualification', 'Forfait'].map(m => (
                <button key={m} onClick={() => setMethod(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-700 border transition-all ${method === m ? 'bg-slate-800 text-white border-slate-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex gap-3 px-5 py-4 border-t border-slate-100">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-700 hover:bg-slate-50 transition-colors">
            Annuler
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60">
            {saving ? <><RefreshCw size={13} className="animate-spin" /> Sauvegarde…</> : <><Save size={13} /> Enregistrer</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Match Card ───────────────────────────────────────────────────────────────
function MatchCard({ match, canEdit, onEdit }: { match: BracketMatch; canEdit: boolean; onEdit: (m: BracketMatch) => void }) {
  const sc = statusConfig[match.match_status];
  const redWon = match.winner_side === 'red';
  const blueWon = match.winner_side === 'blue';
  const isLive = match.match_status === 'in_progress';
  const isDone = match.match_status === 'completed';
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [targeted, setTargeted] = useState(false);

  useEffect(() => {
    const target = new URLSearchParams(window.location.search).get('matchId');
    if (target && target === match.id) {
      setTargeted(true);
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [match.id]);

  return (
    <div ref={cardRef} id={`match-${match.id}`} className={`bg-white rounded-xl border overflow-hidden transition-all duration-200 ${
      targeted ? 'border-primary-500 ring-2 ring-primary-400 shadow-lg' :
      isLive ? 'border-orange-300 shadow-lg shadow-orange-100 ring-1 ring-orange-200': isDone ?'border-emerald-200' : 'border-slate-200'
    }`}>
      {/* Match header */}
      <div className={`flex items-center justify-between px-3 py-1.5 border-b ${isLive ? 'bg-orange-50 border-orange-100' : isDone ? 'bg-emerald-50 border-emerald-100' : 'bg-slate-50 border-slate-100'}`}>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${sc.dotClass}`} />
          <span className={`text-xs font-700 ${isLive ? 'text-orange-700' : isDone ? 'text-emerald-700' : 'text-slate-500'}`}>{sc.label}</span>
          {match.tatami && <span className="text-xs text-slate-400 font-500">· T{match.tatami}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-400 font-500">#{match.match_number}</span>
          {canEdit && (
            <button onClick={() => onEdit(match)}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-primary-50 text-primary-700 border border-primary-200 text-xs font-700 hover:bg-primary-100 transition-colors">
              <Edit3 size={10} /> Éditer
            </button>
          )}
        </div>
      </div>

      {/* Red athlete */}
      <div className={`flex items-center justify-between px-3 py-2 border-b border-slate-50 ${redWon ? 'bg-red-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
          <div className="min-w-0">
            <p className={`text-sm font-700 truncate ${redWon ? 'text-red-700' : 'text-slate-800'}`}>
              {match.red_name || <span className="text-slate-300 italic text-xs font-500">À déterminer</span>}
            </p>
            {match.red_club && <p className="text-xs text-slate-400 truncate">{match.red_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.red_penalties > 0 && <span className="text-xs text-red-400 font-600">-{match.red_penalties}G</span>}
          <span className={`text-xl font-900 tabular-nums ${redWon ? 'text-red-600' : 'text-slate-700'}`}>{match.red_score}</span>
          {redWon && <Trophy size={12} className="text-amber-500" />}
        </div>
      </div>

      {/* Blue athlete */}
      <div className={`flex items-center justify-between px-3 py-2 ${blueWon ? 'bg-blue-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
          <div className="min-w-0">
            <p className={`text-sm font-700 truncate ${blueWon ? 'text-blue-700' : 'text-slate-800'}`}>
              {match.blue_name || <span className="text-slate-300 italic text-xs font-500">À déterminer</span>}
            </p>
            {match.blue_club && <p className="text-xs text-slate-400 truncate">{match.blue_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.blue_penalties > 0 && <span className="text-xs text-blue-400 font-600">-{match.blue_penalties}G</span>}
          <span className={`text-xl font-900 tabular-nums ${blueWon ? 'text-blue-600' : 'text-slate-700'}`}>{match.blue_score}</span>
          {blueWon && <Trophy size={12} className="text-amber-500" />}
        </div>
      </div>

      {/* Win method */}
      {match.win_method && isDone && (
        <div className="px-3 py-1 bg-emerald-50 border-t border-emerald-100">
          <span className="text-xs text-emerald-600 font-600">{match.win_method}</span>
        </div>
      )}
    </div>
  );
}

// ─── Bracket Round Column ─────────────────────────────────────────────────────
function BracketRound({ round, matches, canEdit, onEdit }: {
  round: string;
  matches: BracketMatch[];
  canEdit: boolean;
  onEdit: (m: BracketMatch) => void;
}) {
  const isFinal = round === 'Finale';
  const isSmallFinal = round === 'Petite finale';
  const liveCount = matches.filter(m => m.match_status === 'in_progress').length;

  return (
    <div className="flex flex-col min-w-[220px] max-w-[240px]">
      <div className={`flex items-center gap-2 mb-3 px-1 ${isFinal ? 'justify-center' : ''}`}>
        <span className={`text-xs font-800 uppercase tracking-wide ${isFinal ? 'text-amber-600' : isSmallFinal ? 'text-slate-500' : 'text-slate-600'}`}>
          {isFinal ? '🏆 ' : ''}{round}
        </span>
        {liveCount > 0 && (
          <span className="flex items-center gap-1 bg-orange-100 text-orange-700 text-xs font-700 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
            {liveCount} live
          </span>
        )}
      </div>
      <div className="flex flex-col gap-3">
        {matches.map(m => (
          <MatchCard key={m.id} match={m} canEdit={canEdit} onEdit={onEdit} />
        ))}
        {matches.length === 0 && (
          <div className="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4 text-center">
            <p className="text-xs text-slate-400 font-500">En attente</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Rankings Panel ───────────────────────────────────────────────────────────
function RankingsPanel({ bracket }: { bracket: WeightClassBracket }) {
  const medalIcons: Record<string, React.ReactNode> = {
    gold:   <Crown size={14} className="text-amber-500" />,
    silver: <Medal size={14} className="text-slate-400" />,
    bronze: <Medal size={14} className="text-amber-700" />,
  };

  if (bracket.rankings.length === 0) {
    return (
      <div className="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-6 text-center">
        <Trophy size={20} className="text-slate-300 mx-auto mb-2" />
        <p className="text-xs text-slate-400 font-500">Classement disponible en fin de compétition</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 bg-gradient-to-r from-amber-50 to-yellow-50 border-b border-amber-100 flex items-center gap-2">
        <Trophy size={14} className="text-amber-600" />
        <span className="text-xs font-800 text-amber-800 uppercase tracking-wide">Classement Final</span>
      </div>
      <div className="divide-y divide-slate-50">
        {bracket.rankings.map(r => (
          <div key={r.rank} className={`flex items-center gap-3 px-4 py-2.5 ${r.rank === 1 ? 'bg-amber-50' : ''}`}>
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-800 shrink-0 ${
              r.rank === 1 ? 'bg-amber-400 text-white' :
              r.rank === 2 ? 'bg-slate-300 text-slate-700' :
              r.rank <= 4 ? 'bg-amber-700/20 text-amber-800': 'bg-slate-100 text-slate-500'
            }`}>{r.rank}</div>
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-700 truncate ${r.rank === 1 ? 'text-amber-900' : 'text-slate-800'}`}>{r.name}</p>
              <p className="text-xs text-slate-400 truncate">{r.club}</p>
            </div>
            {r.medal && <div className="shrink-0">{medalIcons[r.medal]}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Advancing Athletes Panel ─────────────────────────────────────────────────
function AdvancingPanel({ bracket }: { bracket: WeightClassBracket }) {
  const completedMatches = bracket.matches.filter(m => m.match_status === 'completed' && m.winner_side);
  const advancingByRound: Record<string, string[]> = {};

  completedMatches.forEach(m => {
    const winner = m.winner_side === 'red' ? m.red_name : m.blue_name;
    if (!winner) return;
    if (!advancingByRound[m.round_name]) advancingByRound[m.round_name] = [];
    if (!advancingByRound[m.round_name].includes(winner)) {
      advancingByRound[m.round_name].push(winner);
    }
  });

  const rounds = Object.keys(advancingByRound);
  if (rounds.length === 0) {
    return (
      <div className="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-5 text-center">
        <Users size={18} className="text-slate-300 mx-auto mb-2" />
        <p className="text-xs text-slate-400 font-500">Aucun athlète qualifié pour l&apos;instant</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {rounds.map(round => (
        <div key={round} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-100">
            <CheckCircle2 size={12} className="text-emerald-500" />
            <span className="text-xs font-700 text-slate-600">{round}</span>
            <span className="ml-auto text-xs text-slate-400 font-500">{advancingByRound[round].length} qualifié(s)</span>
          </div>
          <div className="divide-y divide-slate-50">
            {advancingByRound[round].map((name, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2">
                <ArrowRight size={12} className="text-emerald-500 shrink-0" />
                <span className="text-sm font-600 text-slate-700 truncate">{name}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Weight Class Bracket View ────────────────────────────────────────────────
function WeightClassView({ bracket, canEdit, onEdit }: {
  bracket: WeightClassBracket;
  canEdit: boolean;
  onEdit: (m: BracketMatch) => void;
}) {
  const [view, setView] = useState<'bracket' | 'advancing' | 'rankings'>('bracket');
  const liveCount = bracket.matches.filter(m => m.match_status === 'in_progress').length;
  const doneCount = bracket.matches.filter(m => m.match_status === 'completed').length;
  const totalCount = bracket.matches.length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      {/* Category header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-primary-100 flex items-center justify-center">
            <Swords size={15} className="text-primary-700" />
          </div>
          <div>
            <h3 className="text-sm font-800 text-slate-900">{bracket.category}</h3>
            <p className="text-xs text-slate-400 font-500">{totalCount} matchs · {doneCount} terminés</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {liveCount > 0 && (
            <span className="flex items-center gap-1.5 bg-orange-100 text-orange-700 text-xs font-700 px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
              {liveCount} en cours
            </span>
          )}
          {bracket.champion && (
            <span className="flex items-center gap-1.5 bg-amber-100 text-amber-800 text-xs font-700 px-2.5 py-1 rounded-full">
              <Crown size={11} className="text-amber-600" />
              {bracket.champion}
            </span>
          )}
        </div>
      </div>

      {/* View tabs */}
      <div className="flex border-b border-slate-100 bg-slate-50/50">
        {[
          { key: 'bracket', label: 'Tableau', icon: <Swords size={12} /> },
          { key: 'advancing', label: 'Qualifiés', icon: <ArrowRight size={12} /> },
          { key: 'rankings', label: 'Classement', icon: <Trophy size={12} /> },
        ].map(tab => (
          <button key={tab.key} onClick={() => setView(tab.key as typeof view)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-700 border-b-2 transition-colors ${
              view === tab.key ? 'border-primary-500 text-primary-700 bg-white' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="p-4">
        {view === 'bracket' && (
          <div className="overflow-x-auto">
            <div className="flex gap-6 pb-2" style={{ minWidth: `${bracket.rounds.length * 260}px` }}>
              {bracket.rounds.map(round => (
                <BracketRound
                  key={round}
                  round={round}
                  matches={bracket.matches.filter(m => m.round_name === round)}
                  canEdit={canEdit}
                  onEdit={onEdit}
                />
              ))}
            </div>
          </div>
        )}
        {view === 'advancing' && <AdvancingPanel bracket={bracket} />}
        {view === 'rankings' && <RankingsPanel bracket={bracket} />}
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function buildRankings(matches: BracketMatch[]): RankEntry[] {
  const finaleMatch = matches.find(m => m.round_name === 'Finale' && m.match_status === 'completed');
  const smallFinaleMatch = matches.find(m => m.round_name === 'Petite finale' && m.match_status === 'completed');
  const rankings: RankEntry[] = [];

  if (finaleMatch?.winner_side) {
    const gold = finaleMatch.winner_side === 'red' ? { name: finaleMatch.red_name, club: finaleMatch.red_club } : { name: finaleMatch.blue_name, club: finaleMatch.blue_club };
    const silver = finaleMatch.winner_side === 'red' ? { name: finaleMatch.blue_name, club: finaleMatch.blue_club } : { name: finaleMatch.red_name, club: finaleMatch.red_club };
    rankings.push({ rank: 1, ...gold, medal: 'gold' });
    rankings.push({ rank: 2, ...silver, medal: 'silver' });
  }
  if (smallFinaleMatch?.winner_side) {
    const bronze = smallFinaleMatch.winner_side === 'red' ? { name: smallFinaleMatch.red_name, club: smallFinaleMatch.red_club } : { name: smallFinaleMatch.blue_name, club: smallFinaleMatch.blue_club };
    const fourth = smallFinaleMatch.winner_side === 'red' ? { name: smallFinaleMatch.blue_name, club: smallFinaleMatch.blue_club } : { name: smallFinaleMatch.red_name, club: smallFinaleMatch.red_club };
    rankings.push({ rank: 3, ...bronze, medal: 'bronze' });
    rankings.push({ rank: 4, ...fourth, medal: null });
  }
  return rankings;
}

function groupByWeightClass(matches: BracketMatch[]): WeightClassBracket[] {
  const categories = Array.from(new Set(matches.map(m => m.category || m.weight_category || 'Général'))).sort();
  return categories.map(cat => {
    const catMatches = matches.filter(m => (m.category || m.weight_category || 'Général') === cat);
    const rounds = ROUND_ORDER.filter(r => catMatches.some(m => m.round_name === r));
    if (rounds.length === 0) {
      const uniqueRounds = Array.from(new Set(catMatches.map(m => m.round_name)));
      rounds.push(...uniqueRounds);
    }
    const finaleMatch = catMatches.find(m => m.round_name === 'Finale' && m.match_status === 'completed' && m.winner_side);
    const champion = finaleMatch ? (finaleMatch.winner_side === 'red' ? finaleMatch.red_name : finaleMatch.blue_name) : null;
    const championClub = finaleMatch ? (finaleMatch.winner_side === 'red' ? finaleMatch.red_club : finaleMatch.blue_club) : null;
    return { category: cat, matches: catMatches, rounds, champion, championClub, rankings: buildRankings(catMatches) };
  });
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function LiveBracketViewPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [matches, setMatches] = useState<BracketMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [editingMatch, setEditingMatch] = useState<BracketMatch | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [progressionWarning, setProgressionWarning] = useState('');
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const role = profile?.role || '';
  const canEdit = ['federation', 'ligue', 'super_admin', 'staff'].includes(role);

  // Load competitions
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start')
        .order('date_start', { ascending: false })
        .limit(20);
      if (data && data.length > 0) {
        setCompetitions(data);
        const requestedId = new URLSearchParams(window.location.search).get('competitionId');
        setSelectedComp(data.find((c: Competition) => c.id === requestedId) ?? data[0]);
      }
    };
    load();
  }, []);

  // Load matches
  const loadMatches = useCallback(async (compId: string) => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from('kyorugi_matches')
        .select('id, round_name, match_number, tatami, red_name, red_club, red_score, red_penalties, blue_name, blue_club, blue_score, blue_penalties, winner_side, win_method, match_status, category:category_id')
        .eq('competition_id', compId)
        .order('match_number', { ascending: true });
      if (data) {
        setMatches(data as BracketMatch[]);
        setLastSync(new Date());
      }
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (!selectedComp) return;
    loadMatches(selectedComp.id);

    // Real-time subscription
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }
    const channel = supabase
      .channel(`live-bracket-${selectedComp.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'kyorugi_matches',
        filter: `competition_id=eq.${selectedComp.id}`,
      }, (payload) => {
        if (payload.eventType === 'UPDATE') {
          setMatches(prev => prev.map(m => m.id === (payload.new as BracketMatch).id ? { ...m, ...(payload.new as BracketMatch) } : m));
          setLastSync(new Date());
        } else if (payload.eventType === 'INSERT') {
          setMatches(prev => [...prev, payload.new as BracketMatch]);
          setLastSync(new Date());
        }
      })
      .subscribe();
    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedComp, loadMatches]);

  // Save match result
  const handleSaveMatch = useCallback(async (updated: Partial<BracketMatch>) => {
    if (!editingMatch) return;
    const { error } = await supabase
      .from('kyorugi_matches')
      .update({
        red_score: updated.red_score,
        blue_score: updated.blue_score,
        red_penalties: updated.red_penalties,
        blue_penalties: updated.blue_penalties,
        winner_side: updated.winner_side,
        win_method: updated.win_method,
        match_status: updated.match_status,
      })
      .eq('id', editingMatch.id);
    if (error) throw error;
    setMatches(prev => prev.map(m => m.id === editingMatch.id ? { ...m, ...updated } : m));
    setLastSync(new Date());
    const warning = selectedComp
      ? await syncKyorugiProgression(selectedComp.id)
      : null;
    setProgressionWarning(warning ?? '');
  }, [editingMatch, selectedComp, supabase]);

  // Derived data
  const allBrackets = groupByWeightClass(matches);
  const categories = ['all', ...Array.from(new Set(matches.map(m => m.category || m.weight_category || 'Général'))).sort()];
  const filteredBrackets = categoryFilter === 'all' ? allBrackets : allBrackets.filter(b => b.category === categoryFilter);

  const liveMatchCount = matches.filter(m => m.match_status === 'in_progress').length;
  const completedCount = matches.filter(m => m.match_status === 'completed').length;
  const champions = allBrackets.filter(b => b.champion).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      {progressionWarning && (
        <div role="alert" className="mx-auto mt-4 max-w-screen-2xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {progressionWarning}
        </div>
      )}
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6">

        {/* Page header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-xl bg-primary-600 flex items-center justify-center">
                <Swords size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-900 text-slate-900">Tableau Live — Kyorugi</h1>
              {liveMatchCount > 0 && (
                <span className="flex items-center gap-1.5 bg-orange-100 text-orange-700 text-xs font-700 px-2.5 py-1 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                  {liveMatchCount} en cours
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 font-500">Scores en temps réel · Progression · Classements par catégorie de poids</p>
          </div>
          <div className="flex items-center gap-2">
            {lastSync && (
              <span className="text-xs text-slate-400 font-500">
                Sync {lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
            <button onClick={() => selectedComp && loadMatches(selectedComp.id)} disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-700 hover:bg-slate-50 transition-colors disabled:opacity-50">
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
          </div>
        </div>

        {/* Competition selector */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="text-xs font-700 text-slate-500 uppercase tracking-wide shrink-0">Compétition</label>
            <select
              value={selectedComp?.id || ''}
              onChange={e => {
                const comp = competitions.find(c => c.id === e.target.value);
                if (comp) setSelectedComp(comp);
              }}
              className="flex-1 text-sm font-600 text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300"
            >
              {competitions.length === 0 && <option value="">Aucune compétition disponible</option>}
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name} — {new Date(c.date_start).toLocaleDateString('fr-FR')}</option>
              ))}
            </select>
          </div>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          {[
            { label: 'Matchs total', value: matches.length, icon: <Swords size={14} />, color: 'text-primary-700 bg-primary-50' },
            { label: 'En cours', value: liveMatchCount, icon: <Play size={14} />, color: 'text-orange-700 bg-orange-50' },
            { label: 'Terminés', value: completedCount, icon: <CheckCircle2 size={14} />, color: 'text-emerald-700 bg-emerald-50' },
            { label: 'Champions', value: champions, icon: <Crown size={14} />, color: 'text-amber-700 bg-amber-50' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${kpi.color}`}>{kpi.icon}</div>
              <div>
                <p className="text-xl font-900 text-slate-900 leading-none">{kpi.value}</p>
                <p className="text-xs text-slate-400 font-500 mt-0.5">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Category filter */}
        {categories.length > 2 && (
          <div className="flex items-center gap-2 mb-5 overflow-x-auto pb-1">
            <Filter size={13} className="text-slate-400 shrink-0" />
            {categories.map(cat => (
              <button key={cat} onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-700 border whitespace-nowrap transition-all ${
                  categoryFilter === cat ? 'bg-primary-600 text-white border-primary-600' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                }`}>
                {cat === 'all' ? 'Toutes catégories' : cat}
              </button>
            ))}
          </div>
        )}

        {/* Loading state */}
        {loading && matches.length === 0 && (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <RefreshCw size={24} className="text-primary-400 animate-spin" />
              <p className="text-sm text-slate-400 font-500">Chargement des tableaux…</p>
            </div>
          </div>
        )}

        {/* Empty state */}
        {!loading && matches.length === 0 && selectedComp && (
          <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-dashed border-slate-200">
            <Swords size={32} className="text-slate-200 mb-3" />
            <p className="text-sm font-700 text-slate-500">Aucun match trouvé</p>
            <p className="text-xs text-slate-400 mt-1">Les matchs apparaîtront ici une fois générés dans la gestion des tableaux.</p>
          </div>
        )}

        {/* Bracket views per weight class */}
        <div className="space-y-5">
          {filteredBrackets.map(bracket => (
            <WeightClassView
              key={bracket.category}
              bracket={bracket}
              canEdit={canEdit}
              onEdit={setEditingMatch}
            />
          ))}
        </div>
      </div>

      {/* Score input modal */}
      {editingMatch && (
        <ScoreInputModal
          match={editingMatch}
          onSave={handleSaveMatch}
          onClose={() => setEditingMatch(null)}
        />
      )}
    </div>
  );
}
