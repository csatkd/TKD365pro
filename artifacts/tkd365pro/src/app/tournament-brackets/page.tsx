'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Swords, Star, Zap, Users, Shuffle, Edit3, Save, X, ChevronDown, ArrowUpDown, Filter, RefreshCw, Target, BarChart3, GitBranch, Download } from 'lucide-react';

import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { runGuardedExport } from '@/lib/exportGuard';
import { useMultiRealtimeSync } from '@/hooks/useRealtimeSync';
import { syncKyorugiProgression } from '@/lib/syncKyorugiProgression';
import { createClient } from '@/lib/supabase/client';
import { shuffleForDraw } from '@/lib/randomDraw';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
type BracketTab = 'seeding' | 'bracket' | 'scores' | 'standings';

interface Athlete {
  id: string;
  name: string;
  club: string;
  belt_grade: string;
  gender: 'H' | 'F';
  weight?: number;
  age_category: string;
  category: string;
  seed: number;
  registration_status: 'confirmed' | 'pending' | 'withdrawn';
  wins?: number;
  losses?: number;
}

interface Match {
  id: string;
  round_name: string;
  match_number: number;
  tatami?: number;
  red_athlete: Athlete | null;
  blue_athlete: Athlete | null;
  red_score: number;
  blue_score: number;
  red_penalties: number;
  blue_penalties: number;
  winner_side: 'red' | 'blue' | null;
  win_method: string;
  match_status: MatchStatus;
  category: string;
  discipline: Discipline;
}

interface PoomsaeScore {
  id: string;
  athlete: Athlete;
  scores: number[];
  final_score: number;
  rank: number;
  category: string;
}

interface CasseScore {
  id: string;
  athlete: Athlete;
  technique: string;
  score: number;
  rank: number;
  category: string;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string;
}

interface Category {
  id: string;
  competition_id?: string;
  name: string;
  discipline: Discipline;
  gender: string;
  age_group: string;
  weight_class?: string;
  athletes: Athlete[];
  matches: Match[];
  poomsae_scores?: PoomsaeScore[];
  casse_scores?: CasseScore[];
  bracket_generated: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const disciplineConfig: Record<Discipline, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: <Swords size={14} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={14} /> },
  casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <Zap size={14} /> },
};

const statusConfig: Record<MatchStatus, { label: string; color: string; dot: string }> = {
  scheduled:   { label: 'Planifié',  color: 'bg-blue-100 text-blue-700',    dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',  color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500 animate-pulse' },
  completed:   { label: 'Terminé',   color: 'bg-green-100 text-green-700',  dot: 'bg-green-500' },
  cancelled:   { label: 'Annulé',    color: 'bg-gray-100 text-gray-500',    dot: 'bg-gray-400' },
};

const regStatusConfig = {
  confirmed: { label: 'Confirmé',   color: 'bg-green-100 text-green-700' },
  pending:   { label: 'En attente', color: 'bg-amber-100 text-amber-700' },
  withdrawn: { label: 'Retiré',     color: 'bg-red-100 text-red-700' },
};

// ─── Score Edit Modal ─────────────────────────────────────────────────────────
function ScoreModal({ match, onSave, onClose }: { match: Match; onSave: (u: Partial<Match>) => Promise<boolean>; onClose: () => void }) {
  const [redScore, setRedScore] = useState(match.red_score);
  const [blueScore, setBlueScore] = useState(match.blue_score);
  const [redPen, setRedPen] = useState(match.red_penalties);
  const [bluePen, setBluePen] = useState(match.blue_penalties);
  const [winner, setWinner] = useState<'red' | 'blue' | null>(match.winner_side);
  const [method, setMethod] = useState(match.win_method || '');
  const [status, setStatus] = useState<MatchStatus>(match.match_status);
  const [saving, setSaving] = useState(false);

  const saveResult = async () => {
    setSaving(true);
    try {
      const saved = await onSave({
        red_score: redScore,
        blue_score: blueScore,
        red_penalties: redPen,
        blue_penalties: bluePen,
        winner_side: winner,
        win_method: method,
        match_status: status,
      });
      if (saved) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div>
            <h3 className="text-base font-bold text-navy-900">Saisie Résultat</h3>
            <p className="text-xs text-navy-400 mt-0.5">Match #{match.match_number} · {match.round_name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors"><X size={16} className="text-navy-500" /></button>
        </div>
        <div className="p-6 space-y-5">
          {/* Status */}
          <div>
            <label className="text-xs font-bold text-navy-600 uppercase tracking-wide mb-2 block">Statut</label>
            <div className="flex gap-2 flex-wrap">
              {(['scheduled', 'in_progress', 'completed', 'cancelled'] as MatchStatus[]).map(s => (
                <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${status === s ? statusConfig[s].color + ' border-current' : 'border-navy-200 text-navy-500 hover:border-navy-300'}`}>
                  {statusConfig[s].label}
                </button>
              ))}
            </div>
          </div>
          {/* Scores */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-red-50 rounded-xl p-4 border border-red-100">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-3 h-3 rounded-full bg-red-500" />
                <span className="text-sm font-bold text-red-800 truncate">{match.red_athlete?.name || 'Rouge'}</span>
              </div>
              <label className="text-xs text-red-600 font-semibold block mb-1">Score</label>
              <input type="number" min={0} value={redScore} onChange={e => setRedScore(Number(e.target.value))} className="w-full text-2xl font-bold text-red-700 bg-white border border-red-200 rounded-lg px-3 py-2 text-center focus:outline-none focus:ring-2 focus:ring-red-300" />
              <label className="text-xs text-red-600 font-semibold block mt-2 mb-1">Gamjeom</label>
              <input type="number" min={0} value={redPen} onChange={e => setRedPen(Number(e.target.value))} className="w-full text-sm font-bold text-red-600 bg-white border border-red-200 rounded-lg px-3 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-red-300" />
            </div>
            <div className="bg-blue-50 rounded-xl p-4 border border-blue-100">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-3 h-3 rounded-full bg-blue-500" />
                <span className="text-sm font-bold text-blue-800 truncate">{match.blue_athlete?.name || 'Bleu'}</span>
              </div>
              <label className="text-xs text-blue-600 font-semibold block mb-1">Score</label>
              <input type="number" min={0} value={blueScore} onChange={e => setBlueScore(Number(e.target.value))} className="w-full text-2xl font-bold text-blue-700 bg-white border border-blue-200 rounded-lg px-3 py-2 text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
              <label className="text-xs text-blue-600 font-semibold block mt-2 mb-1">Gamjeom</label>
              <input type="number" min={0} value={bluePen} onChange={e => setBluePen(Number(e.target.value))} className="w-full text-sm font-bold text-blue-600 bg-white border border-blue-200 rounded-lg px-3 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
          </div>
          {/* Winner */}
          <div>
            <label className="text-xs font-bold text-navy-600 uppercase tracking-wide mb-2 block">Vainqueur</label>
            <div className="flex gap-2">
              <button onClick={() => setWinner('red')} className={`flex-1 py-2 rounded-lg text-sm font-bold border transition-all ${winner === 'red' ? 'bg-red-500 text-white border-red-500' : 'border-red-200 text-red-600 hover:bg-red-50'}`}>🔴 {match.red_athlete?.name || 'Rouge'}</button>
              <button onClick={() => setWinner(null)} className={`px-3 py-2 rounded-lg text-sm font-bold border transition-all ${winner === null ? 'bg-navy-500 text-white border-navy-500' : 'border-navy-200 text-navy-500 hover:bg-navy-50'}`}>Nul</button>
              <button onClick={() => setWinner('blue')} className={`flex-1 py-2 rounded-lg text-sm font-bold border transition-all ${winner === 'blue' ? 'bg-blue-500 text-white border-blue-500' : 'border-blue-200 text-blue-600 hover:bg-blue-50'}`}>🔵 {match.blue_athlete?.name || 'Bleu'}</button>
            </div>
          </div>
          {/* Method */}
          <div>
            <label className="text-xs font-bold text-navy-600 uppercase tracking-wide mb-2 block">Méthode de victoire</label>
            <div className="flex gap-2 flex-wrap">
              {['Points', 'RSC', 'KO', 'Disqualification', 'Forfait'].map(m => (
                <button key={m} onClick={() => setMethod(m)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${method === m ? 'bg-navy-700 text-white border-navy-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}>{m}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-bold hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={saveResult} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 disabled:opacity-60 transition-colors flex items-center justify-center gap-2">
            <Save size={14} /> {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Poomsae Score Modal ──────────────────────────────────────────────────────
function PoomsaeScoreModal({ entry, onSave, onClose }: { entry: PoomsaeScore; onSave: (id: string, scores: number[]) => void; onClose: () => void }) {
  const [scores, setScores] = useState<number[]>(entry.scores.length ? [...entry.scores] : [0, 0, 0]);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div>
            <h3 className="text-base font-bold text-navy-900">Scores Poomsae</h3>
            <p className="text-xs text-navy-400 mt-0.5">{entry.athlete.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors"><X size={16} className="text-navy-500" /></button>
        </div>
        <div className="p-6 space-y-4">
          {scores.map((s, i) => (
            <div key={i}>
              <label className="text-xs font-bold text-navy-600 uppercase tracking-wide mb-1 block">Juge {i + 1}</label>
              <input type="number" min={0} max={10} step={0.1} value={s} onChange={e => { const n = [...scores]; n[i] = parseFloat(e.target.value) || 0; setScores(n); }} className="w-full text-xl font-bold text-purple-700 bg-purple-50 border border-purple-200 rounded-lg px-4 py-2 text-center focus:outline-none focus:ring-2 focus:ring-purple-300" />
            </div>
          ))}
          <div className="bg-purple-50 rounded-xl p-4 border border-purple-200 text-center">
            <p className="text-xs text-purple-600 font-semibold mb-1">Score Final (Moyenne)</p>
            <p className="text-3xl font-bold text-purple-700">{avg.toFixed(2)}</p>
          </div>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-bold hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={() => { onSave(entry.id, scores); onClose(); }} className="flex-1 py-2.5 rounded-xl bg-purple-600 text-white text-sm font-bold hover:bg-purple-700 transition-colors flex items-center justify-center gap-2">
            <Save size={14} /> Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Bracket Visual ───────────────────────────────────────────────────────────
function BracketVisual({ matches, onEditMatch, canEdit = false }: { matches: Match[]; onEditMatch: (m: Match) => void; canEdit?: boolean }) {
  const rounds = Array.from(new Set(matches.map(m => m.round_name)));

  if (matches.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-navy-400">
        <GitBranch size={40} className="mb-3 opacity-40" />
        <p className="text-sm font-semibold">Aucun match généré</p>
        <p className="text-xs mt-1">Générez le tableau depuis l'onglet Têtes de série</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto pb-4">
      <div className="flex gap-6 min-w-max">
        {rounds.map((round, ri) => (
          <div key={round} className="flex flex-col gap-4" style={{ minWidth: 220 }}>
            <div className="text-center">
              <span className="text-xs font-bold text-navy-500 uppercase tracking-wider bg-navy-100 px-3 py-1 rounded-full">{round}</span>
            </div>
            <div className="flex flex-col gap-3">
              {matches.filter(m => m.round_name === round).map(match => (
                <div key={match.id} className={`bg-white border-2 rounded-xl overflow-hidden shadow-sm transition-shadow ${canEdit ? 'hover:shadow-md cursor-pointer' : ''} ${match.match_status === 'in_progress' ? 'border-orange-300' : match.match_status === 'completed' ? 'border-green-200' : 'border-navy-200'}`} onClick={() => { if (canEdit) onEditMatch(match); }}>
                  {/* Match header */}
                  <div className="flex items-center justify-between px-3 py-1.5 bg-navy-50 border-b border-navy-100">
                    <span className="text-xs text-navy-500 font-semibold">Match #{match.match_number}</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${statusConfig[match.match_status].dot}`} />
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${statusConfig[match.match_status].color}`}>{statusConfig[match.match_status].label}</span>
                    </div>
                  </div>
                  {/* Red athlete */}
                  <div className={`flex items-center justify-between px-3 py-2 border-b border-navy-100 ${match.winner_side === 'red' ? 'bg-red-50' : ''}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-navy-800 truncate">{match.red_athlete?.name || 'À déterminer'}</p>
                        {match.red_athlete && <p className="text-xs text-navy-400 truncate">{match.red_athlete.club}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                      {match.red_penalties > 0 && <span className="text-xs text-red-500 font-bold">-{match.red_penalties}G</span>}
                      <span className={`text-lg font-bold ${match.winner_side === 'red' ? 'text-red-600' : 'text-navy-700'}`}>{match.red_score}</span>
                      {match.winner_side === 'red' && <Trophy size={12} className="text-amber-500" />}
                    </div>
                  </div>
                  {/* Blue athlete */}
                  <div className={`flex items-center justify-between px-3 py-2 ${match.winner_side === 'blue' ? 'bg-blue-50' : ''}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-navy-800 truncate">{match.blue_athlete?.name || 'À déterminer'}</p>
                        {match.blue_athlete && <p className="text-xs text-navy-400 truncate">{match.blue_athlete.club}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                      {match.blue_penalties > 0 && <span className="text-xs text-blue-500 font-bold">-{match.blue_penalties}G</span>}
                      <span className={`text-lg font-bold ${match.winner_side === 'blue' ? 'text-blue-600' : 'text-navy-700'}`}>{match.blue_score}</span>
                      {match.winner_side === 'blue' && <Trophy size={12} className="text-amber-500" />}
                    </div>
                  </div>
                  {/* Win method */}
                  {match.win_method && (
                    <div className="px-3 py-1 bg-navy-50 border-t border-navy-100">
                      <span className="text-xs text-navy-400 font-semibold">{match.win_method}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function TournamentBracketsPage() {
  useStaffGuard();
  const { user, isSuperAdmin } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const [supabase] = useState(() => createClient());

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<Competition | null>(null);
  const [selectedCategoryValue, setSelectedCategory] = useState<Category | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState(false);
  const emptyCategory: Category = {
    id: '', name: '', discipline: 'kyorugi', gender: '', age_group: '',
    athletes: [], matches: [], poomsae_scores: [], casse_scores: [], bracket_generated: false,
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: compData, error: compError }, { data: categoryData, error: categoryError }, { data: entryData, error: entryError }] = await Promise.all([
        supabase.from('competitions').select('id, name, comp_type, status, date_start').order('date_start', { ascending: false }),
        supabase.from('competition_categories').select('*').order('name'),
        supabase.from('athlete_competition_entries').select('*, athlete:athletes!athlete_competition_entries_athlete_id_fkey(name, belt, gender, club)'),
      ]);
      if (cancelled) return;
      if (compError || categoryError || entryError) {
        setLoadError(true);
        setCompetitions([]);
        setCategories([]);
        setSelectedCompetition(null);
        setSelectedCategory(null);
        return;
      }
      const loadedCompetitions = (compData ?? []) as Competition[];
      const { data: matchData, error: matchError } = loadedCompetitions.length
        ? await supabase
            .from('kyorugi_matches')
            .select('id, competition_id, category_id, round_name, match_number, tatami, red_athlete_id, red_name, red_club, red_score, red_penalties, blue_athlete_id, blue_name, blue_club, blue_score, blue_penalties, winner_side, win_method, match_status')
            .in('competition_id', loadedCompetitions.map(competition => competition.id))
            .order('match_number', { ascending: true })
        : { data: [], error: null };
      if (matchError) {
        setLoadError(true);
        setCompetitions([]);
        setCategories([]);
        setSelectedCompetition(null);
        setSelectedCategory(null);
        return;
      }
      const competitionTypes = new Map(loadedCompetitions.map((competition) => [competition.id, competition.comp_type]));
      const entriesByCategory = new Map<string, Athlete[]>();
      (entryData ?? []).forEach((entry: any) => {
        if (!entry.category_id) return;
        const athleteData = Array.isArray(entry.athlete) ? entry.athlete[0] : entry.athlete;
        const entryStatus: Athlete['registration_status'] = ['confirmed', 'approved'].includes(String(entry.entry_status ?? entry.admin_approval_status).toLowerCase()) ? 'confirmed' : 'pending';
        const current = entriesByCategory.get(String(entry.category_id)) ?? [];
        current.push({
          id: String(entry.athlete_id ?? entry.id),
          name: String(athleteData?.name ?? ''),
          club: String(athleteData?.club ?? ''),
          belt_grade: String(athleteData?.belt ?? ''),
          gender: athleteData?.gender === 'F' ? 'F' : 'H',
          age_category: '',
          category: String(entry.category_name ?? ''),
          seed: current.length + 1,
          registration_status: entryStatus,
        });
        entriesByCategory.set(String(entry.category_id), current);
      });
      const loadedCategories: Category[] = (categoryData ?? []).map((row: any) => {
        const rawDiscipline = String(row.comp_type ?? competitionTypes.get(row.competition_id) ?? '').toLowerCase();
        const discipline: Discipline = rawDiscipline.includes('poomsae') ? 'poomsae' : rawDiscipline.includes('casse') ? 'casse' : 'kyorugi';
        return {
          id: String(row.id),
          competition_id: String(row.competition_id ?? ''),
          name: String(row.name ?? ''),
          discipline,
          gender: String(row.gender ?? ''),
          age_group: String(row.age_group ?? ''),
          weight_class: row.weight_class ?? row.weight_label ?? undefined,
          athletes: entriesByCategory.get(String(row.id)) ?? [],
          matches: ((matchData ?? []) as Array<{
            id: string;
            category_id: string | null;
            round_name: string | null;
            match_number: number | null;
            tatami: number | null;
            red_athlete_id: string | null;
            red_name: string | null;
            red_club: string | null;
            red_score: number | null;
            red_penalties: number | null;
            blue_athlete_id: string | null;
            blue_name: string | null;
            blue_club: string | null;
            blue_score: number | null;
            blue_penalties: number | null;
            winner_side: string | null;
            win_method: string | null;
            match_status: string | null;
          }>)
            .filter(match => match.category_id === String(row.id))
            .map(match => {
              const athleteFromMatch = (id: string | null, name: string | null, club: string | null): Athlete | null => {
                if (!name?.trim()) return null;
                const registered = (entriesByCategory.get(String(row.id)) ?? []).find(athlete => athlete.id === id);
                return registered ?? {
                  id: id ?? `${match.id}:${name}`,
                  name: name.trim(),
                  club: club ?? '',
                  belt_grade: '',
                  gender: 'H',
                  age_category: String(row.age_group ?? ''),
                  category: String(row.name ?? ''),
                  seed: 0,
                  registration_status: 'confirmed',
                };
              };
              const status = ['scheduled', 'in_progress', 'completed', 'cancelled'].includes(String(match.match_status))
                ? match.match_status as MatchStatus
                : 'scheduled';
              return {
                id: match.id,
                round_name: match.round_name ?? '',
                match_number: match.match_number ?? 0,
                tatami: match.tatami ?? undefined,
                red_athlete: athleteFromMatch(match.red_athlete_id, match.red_name, match.red_club),
                blue_athlete: athleteFromMatch(match.blue_athlete_id, match.blue_name, match.blue_club),
                red_score: Number(match.red_score ?? 0),
                blue_score: Number(match.blue_score ?? 0),
                red_penalties: Number(match.red_penalties ?? 0),
                blue_penalties: Number(match.blue_penalties ?? 0),
                winner_side: match.winner_side === 'red' || match.winner_side === 'blue' ? match.winner_side : null,
                win_method: match.win_method ?? '',
                match_status: status,
                category: String(row.name ?? ''),
                discipline,
              } satisfies Match;
            }),
          poomsae_scores: [],
          casse_scores: [],
          bracket_generated: false,
        };
      });
      setLoadError(false);
      setCompetitions(loadedCompetitions);
      setCategories(loadedCategories);
      setSelectedCompetition((current) => current ?? loadedCompetitions[0] ?? null);
      setSelectedCategory((current) => current ?? loadedCategories[0] ?? null);
    })().catch(() => {
      if (cancelled) return;
      setLoadError(true);
      setCompetitions([]);
      setCategories([]);
      setSelectedCompetition(null);
      setSelectedCategory(null);
    });
    return () => { cancelled = true; };
  }, [supabase]);

  const selectedCategory = selectedCategoryValue ?? emptyCategory;
  const activeCategory = selectedCategory;
  const [activeTab, setActiveTab] = useState<BracketTab>('bracket');
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline | 'all'>('all');
  const [editingMatch, setEditingMatch] = useState<Match | null>(null);
  const [editingPoomsae, setEditingPoomsae] = useState<PoomsaeScore | null>(null);
  const [dragSeedId, setDragSeedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [realtimeActive, setRealtimeActive] = useState(false);

  // ─── Real-time subscriptions ───────────────────────────────────────────────
  // Listen for score changes (kyorugi_matches, match_scores) and bracket/athlete updates
  useMultiRealtimeSync(
    ['kyorugi_matches', 'match_scores', 'athletes', 'kyorugi_registrations'],
    (table) => {
      setLastUpdated(new Date());
      setRealtimeActive(true);
      setTimeout(() => setRealtimeActive(false), 2000);
      if (table === 'athletes' || table === 'kyorugi_registrations') {
        addToast({ type: 'info', message: 'Mise à jour athlètes reçue en temps réel' });
      } else {
        addToast({ type: 'info', message: 'Scores mis à jour en temps réel' });
      }
    }
  );

  // Filter categories by discipline
  const filteredCategories = categories.filter(c =>
    (!selectedCompetition || !c.competition_id || c.competition_id === selectedCompetition.id) &&
    (disciplineFilter === 'all' || c.discipline === disciplineFilter)
  );

  // KPI counts
  const totalMatches = activeCategory.matches.length;
  const completedMatches = activeCategory.matches.filter(m => m.match_status === 'completed').length;
  const inProgressMatches = activeCategory.matches.filter(m => m.match_status === 'in_progress').length;
  const confirmedAthletes = activeCategory.athletes.filter(a => a.registration_status === 'confirmed').length;
  const handleExportBracket = () => {
    const matches = selectedCategory.matches;
    runGuardedExport(matches, loadError, (exportMatches) => {
      const headers = ['Match', 'Tour', 'Athlète rouge', 'Score rouge', 'Athlète bleu', 'Score bleu', 'Statut'];
      const rows = exportMatches.map(match => [
        match.match_number, match.round_name, match.red_athlete?.name ?? '', match.red_score,
        match.blue_athlete?.name ?? '', match.blue_score, statusConfig[match.match_status].label,
      ]);
      const csv = [headers, ...rows].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      link.href = url;
      link.download = `tableau-${selectedCategory.name || 'competition'}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    }, {
      onUnavailable: () => addToast({ type: 'error', message: 'Export impossible : les données du tableau n’ont pas pu être chargées.' }),
      onEmpty: () => addToast({ type: 'warning', message: 'Aucun match à exporter. Aucun fichier généré.' }),
      onError: () => addToast({ type: 'error', message: 'Erreur lors de la génération de l’export.' }),
    });
  };

  // Update match score
  const handleSaveMatch = useCallback(async (matchId: string, updates: Partial<Match>): Promise<boolean> => {
    if (!isSuperAdmin || !selectedCategory.competition_id) {
      addToast({ type: 'error', message: 'La saisie des résultats est réservée aux arbitres autorisés et aux super-administrateurs.' });
      return false;
    }
    const payload = {
      discipline: 'kyorugi',
      match_id: matchId,
      red_score: updates.red_score,
      blue_score: updates.blue_score,
      red_penalties: updates.red_penalties,
      blue_penalties: updates.blue_penalties,
      winner_side: updates.winner_side,
      win_method: updates.win_method,
      match_status: updates.match_status,
    };
    try {
      const validationResponse = await fetch('/api/bracket/validate-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const validation = await validationResponse.json().catch(() => null);
      if (!validationResponse.ok || !validation?.valid) {
        const firstError = Object.values(validation?.errors ?? {})[0];
        throw new Error(typeof firstError === 'string' ? firstError : 'Le résultat ne respecte pas les règles de validation.');
      }
      const { data, error } = await supabase
        .from('kyorugi_matches')
        .update({
          red_score: updates.red_score,
          blue_score: updates.blue_score,
          red_penalties: updates.red_penalties,
          blue_penalties: updates.blue_penalties,
          winner_side: updates.winner_side,
          win_method: updates.win_method,
          match_status: updates.match_status,
        })
        .eq('id', matchId)
        .eq('competition_id', selectedCategory.competition_id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Le match a changé ou votre session ne permet pas d’enregistrer ce résultat.');
    } catch (error) {
      addToast({
        type: 'error',
        message: error instanceof Error ? error.message : 'Impossible d’enregistrer ce résultat.',
      });
      return false;
    }

    setCategories(prev => prev.map(cat => {
      if (cat.id !== selectedCategory.id) return cat;
      return {
        ...cat,
        matches: cat.matches.map(m => m.id === matchId ? { ...m, ...updates } : m),
      };
    }));
    setSelectedCategory(prev => prev ? ({
      ...prev,
      matches: prev.matches.map(m => m.id === matchId ? { ...m, ...updates } : m),
    }) : prev);
    setLastUpdated(new Date());
    addToast({ type: 'success', message: 'Résultat enregistré et confirmé par la base de données.' });
    const warning = await syncKyorugiProgression(selectedCategory.competition_id!);
    if (warning) addToast({ type: 'error', message: warning });
    return true;
  }, [selectedCategory.id, selectedCategory.competition_id, isSuperAdmin, supabase, addToast]);

  // Update poomsae score
  const handleSavePoomsae = useCallback((entryId: string, scores: number[]) => {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    setCategories(prev => prev.map(cat => {
      if (cat.id !== selectedCategory.id) return cat;
      const updated = (cat.poomsae_scores || []).map(ps =>
        ps.id === entryId ? { ...ps, scores, final_score: avg } : ps
      ).sort((a, b) => b.final_score - a.final_score).map((ps, i) => ({ ...ps, rank: i + 1 }));
      return { ...cat, poomsae_scores: updated };
    }));
    setSelectedCategory(prev => {
      if (!prev) return prev;
      const updated = (prev.poomsae_scores || []).map(ps =>
        ps.id === entryId ? { ...ps, scores, final_score: avg } : ps
      ).sort((a, b) => b.final_score - a.final_score).map((ps, i) => ({ ...ps, rank: i + 1 }));
      return { ...prev, poomsae_scores: updated };
    });
    setLastUpdated(new Date());
    addToast({ type: 'success', message: 'Score Poomsae mis à jour' });
  }, [selectedCategory.id, addToast]);

  // Reseed athletes (shuffle)
  const handleReseed = useCallback(() => {
    if (!selectedCategory) return;
    const shuffled = shuffleForDraw(selectedCategory.athletes).map((athlete, i) => ({ ...athlete, seed: i + 1 }));
    setCategories(prev => prev.map(cat => {
      if (cat.id !== selectedCategory.id) return cat;
      return { ...cat, athletes: shuffled };
    }));
    setSelectedCategory(prev => {
      if (!prev) return prev;
      return prev.id === selectedCategory.id ? { ...prev, athletes: shuffled } : prev;
    });
    addToast({ type: 'info', message: 'Têtes de série redistribuées aléatoirement' });
  }, [selectedCategory, addToast]);

  // Move seed up/down
  const moveSeed = useCallback((athleteId: string, direction: 'up' | 'down') => {
    setCategories(prev => prev.map(cat => {
      if (cat.id !== selectedCategory.id) return cat;
      const sorted = [...cat.athletes].sort((a, b) => a.seed - b.seed);
      const idx = sorted.findIndex(a => a.id === athleteId);
      if (direction === 'up' && idx > 0) {
        const tmp = sorted[idx].seed;
        sorted[idx] = { ...sorted[idx], seed: sorted[idx - 1].seed };
        sorted[idx - 1] = { ...sorted[idx - 1], seed: tmp };
      } else if (direction === 'down' && idx < sorted.length - 1) {
        const tmp = sorted[idx].seed;
        sorted[idx] = { ...sorted[idx], seed: sorted[idx + 1].seed };
        sorted[idx + 1] = { ...sorted[idx + 1], seed: tmp };
      }
      return { ...cat, athletes: sorted };
    }));
    setSelectedCategory(prev => {
      if (!prev) return prev;
      const sorted = [...prev.athletes].sort((a, b) => a.seed - b.seed);
      const idx = sorted.findIndex(a => a.id === athleteId);
      if (direction === 'up' && idx > 0) {
        const tmp = sorted[idx].seed;
        sorted[idx] = { ...sorted[idx], seed: sorted[idx - 1].seed };
        sorted[idx - 1] = { ...sorted[idx - 1], seed: tmp };
      } else if (direction === 'down' && idx < sorted.length - 1) {
        const tmp = sorted[idx].seed;
        sorted[idx] = { ...sorted[idx], seed: sorted[idx + 1].seed };
        sorted[idx + 1] = { ...sorted[idx + 1], seed: tmp };
      }
      return { ...prev, athletes: sorted };
    });
  }, [selectedCategory.id, addToast]);

  const tabs: { id: BracketTab; label: string; icon: React.ReactNode }[] = [
    { id: 'seeding', label: 'Têtes de série', icon: <ArrowUpDown size={14} /> },
    { id: 'bracket', label: 'Tableau', icon: <GitBranch size={14} /> },
    { id: 'scores', label: 'Scores en direct', icon: <Target size={14} /> },
    { id: 'standings', label: 'Classement', icon: <BarChart3 size={14} /> },
  ];

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                <Trophy size={16} className="text-primary-600" />
              </div>
              <h1 className="text-xl font-bold text-navy-900">Gestion des Tableaux</h1>
            </div>
            <p className="text-sm text-navy-500">Construction, têtes de série, scores en temps réel et progression des matchs</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-navy-400">
            <RefreshCw size={12} className={realtimeActive ? 'text-green-500 animate-spin' : 'text-green-500'} />
            <span>Mis à jour {lastUpdated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium transition-all ${realtimeActive ? 'bg-green-100 text-green-700' : 'bg-navy-100 text-navy-500'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${realtimeActive ? 'bg-green-500 animate-pulse' : 'bg-navy-400'}`} />
              {realtimeActive ? 'Mise à jour…' : 'Temps réel actif'}
            </span>
          </div>
        </div>

        {/* Competition Selector */}
        <div className="bg-white rounded-2xl border border-navy-200 p-4 mb-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="text-xs font-bold text-navy-600 uppercase tracking-wide whitespace-nowrap">Compétition</label>
            <div className="flex flex-wrap gap-2">
              {competitions.map(comp => (
                <button key={comp.id} onClick={() => {
                  setSelectedCompetition(comp);
                  const firstCategory = categories.find(category => category.competition_id === comp.id);
                  setSelectedCategory(firstCategory ?? null);
                }} className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${selectedCompetition?.id === comp.id ? 'bg-primary-600 text-white border-primary-600' : 'border-navy-200 text-navy-600 hover:border-primary-300 hover:text-primary-600'}`}>
                  {comp.name}
                </button>
              ))}
              {competitions.length === 0 && <span className="text-sm text-navy-400">{loadError ? '—' : 'Aucune compétition disponible'}</span>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 sm:gap-5">
          {/* Left: Category List — collapsible on mobile */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-navy-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-navy-800">Catégories</h2>
                <span className="text-xs text-navy-400 bg-navy-100 px-2 py-0.5 rounded-full">{filteredCategories.length}</span>
              </div>
              {/* Discipline filter */}
              <div className="px-3 py-2 border-b border-navy-100 flex gap-1.5 overflow-x-auto scrollbar-hide">
                {(['all', 'kyorugi', 'poomsae', 'casse'] as const).map(d => (
                  <button key={d} onClick={() => setDisciplineFilter(d)} className={`px-2 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex-shrink-0 ${disciplineFilter === d ? 'bg-navy-800 text-white' : 'text-navy-500 hover:bg-navy-100'}`}>
                    {d === 'all' ? 'Toutes' : disciplineConfig[d].label}
                  </button>
                ))}
              </div>
              <div className="divide-y divide-navy-100 max-h-[40vh] lg:max-h-[calc(100vh-320px)] overflow-y-auto">
                {filteredCategories.map(cat => {
                  const disc = disciplineConfig[cat.discipline];
                  const isSelected = selectedCategory.id === cat.id;
                  const catCompleted = cat.matches.filter(m => m.match_status === 'completed').length;
                  const catTotal = cat.matches.length;
                  return (
                    <button key={cat.id} onClick={() => { setSelectedCategory(cat); setActiveTab('bracket'); }} className={`w-full text-left px-4 py-3 transition-colors ${isSelected ? 'bg-primary-50 border-l-2 border-primary-500' : 'hover:bg-navy-50 border-l-2 border-transparent'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className={`text-xs font-bold truncate ${isSelected ? 'text-primary-700' : 'text-navy-800'}`}>{cat.name}</p>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className={`flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded ${disc.bg} ${disc.color}`}>
                              {disc.icon} {disc.label}
                            </span>
                          </div>
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <p className="text-xs font-bold text-navy-600">{cat.athletes.length} <span className="text-navy-400 font-normal">athl.</span></p>
                          {catTotal > 0 && <p className="text-xs text-navy-400">{catCompleted}/{catTotal}</p>}
                        </div>
                      </div>
                      {catTotal > 0 && (
                        <div className="mt-2 h-1 bg-navy-100 rounded-full overflow-hidden">
                          <div className="h-full bg-primary-500 rounded-full transition-all" style={{ width: `${(catCompleted / catTotal) * 100}%` }} />
                        </div>
                      )}
                    </button>
                  );
                })}
                {filteredCategories.length === 0 && (
                  <p className="px-4 py-8 text-center text-sm text-navy-400">
                    {loadError ? 'Impossible de charger les catégories.' : 'Aucune catégorie disponible pour cette compétition.'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right: Main Content */}
          <div className="lg:col-span-3 space-y-4">
            {/* Category Header */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${disciplineConfig[selectedCategory.discipline].bg} ${disciplineConfig[selectedCategory.discipline].border} border flex-shrink-0`}>
                    <span className={disciplineConfig[selectedCategory.discipline].color}>{disciplineConfig[selectedCategory.discipline].icon}</span>
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-navy-900 truncate">{selectedCategory.name || 'Aucune catégorie sélectionnée'}</h2>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${disciplineConfig[selectedCategory.discipline].bg} ${disciplineConfig[selectedCategory.discipline].color}`}>
                        {disciplineConfig[selectedCategory.discipline].label}
                      </span>
                      <span className="text-xs text-navy-400">{selectedCategory.age_group}</span>
                      {selectedCategory.weight_class && <span className="text-xs text-navy-400">{selectedCategory.weight_class}</span>}
                    </div>
                  </div>
                </div>
                {/* KPIs */}
                <div className="grid grid-cols-4 gap-2 sm:flex sm:items-center sm:gap-4">
                  <div className="text-center">
                    <p className="text-base sm:text-lg font-bold text-navy-800">{loadError ? '—' : confirmedAthletes}</p>
                    <p className="text-[10px] sm:text-xs text-navy-400">Athlètes</p>
                  </div>
                  <div className="text-center">
                    <p className="text-base sm:text-lg font-bold text-green-600">{loadError ? '—' : completedMatches}</p>
                    <p className="text-[10px] sm:text-xs text-navy-400">Terminés</p>
                  </div>
                  <div className="text-center">
                    <p className="text-base sm:text-lg font-bold text-orange-500">{loadError ? '—' : inProgressMatches}</p>
                    <p className="text-[10px] sm:text-xs text-navy-400">En cours</p>
                  </div>
                  <div className="text-center">
                    <p className="text-base sm:text-lg font-bold text-navy-600">{loadError ? '—' : totalMatches - completedMatches - inProgressMatches}</p>
                    <p className="text-[10px] sm:text-xs text-navy-400">Planifiés</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
              <div className="flex border-b border-navy-100 overflow-x-auto scrollbar-hide">
                {tabs.map(tab => (
                  <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-3 sm:py-3.5 text-xs sm:text-sm font-bold whitespace-nowrap flex-shrink-0 transition-colors border-b-2 ${activeTab === tab.id ? 'border-primary-500 text-primary-600 bg-primary-50/50' : 'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'}`}>
                    {tab.icon} {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-5">
                {/* ── Seeding Tab ── */}
                {activeTab === 'seeding' && (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="text-sm font-bold text-navy-800">Têtes de série</h3>
                        <p className="text-xs text-navy-400 mt-0.5">Glissez pour réorganiser ou utilisez les flèches</p>
                      </div>
                      <button onClick={handleReseed} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-navy-100 text-navy-700 text-xs font-bold hover:bg-navy-200 transition-colors">
                        <Shuffle size={13} /> Redistribuer
                      </button>
                    </div>
                    <div className="space-y-2">
                      {[...selectedCategory.athletes].sort((a, b) => a.seed - b.seed).map((athlete, idx) => (
                        <div key={athlete.id} className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${athlete.registration_status === 'confirmed' ? 'bg-white border-navy-200 hover:border-primary-300' : 'bg-navy-50 border-navy-200 opacity-70'}`}>
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 ${idx === 0 ? 'bg-amber-100 text-amber-700' : idx === 1 ? 'bg-navy-100 text-navy-600' : idx === 2 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-500'}`}>
                            {athlete.seed}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-navy-800 truncate">{athlete.name}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-xs text-navy-400 truncate">{athlete.club}</span>
                              <span className="text-xs text-navy-300">·</span>
                              <span className="text-xs text-navy-500 font-semibold">{athlete.belt_grade}</span>
                              {athlete.weight && <><span className="text-xs text-navy-300">·</span><span className="text-xs text-navy-500">{athlete.weight}kg</span></>}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${regStatusConfig[athlete.registration_status].color}`}>
                              {regStatusConfig[athlete.registration_status].label}
                            </span>
                            <div className="flex flex-col gap-0.5">
                              <button onClick={() => moveSeed(athlete.id, 'up')} disabled={idx === 0} className="p-0.5 rounded hover:bg-navy-100 disabled:opacity-30 transition-colors">
                                <ChevronDown size={12} className="text-navy-500 rotate-180" />
                              </button>
                              <button onClick={() => moveSeed(athlete.id, 'down')} disabled={idx === selectedCategory.athletes.length - 1} className="p-0.5 rounded hover:bg-navy-100 disabled:opacity-30 transition-colors">
                                <ChevronDown size={12} className="text-navy-500" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {selectedCategory.athletes.length === 0 && (
                      <div className="text-center py-12 text-navy-400">
                        <Users size={36} className="mx-auto mb-3 opacity-40" />
                        <p className="text-sm font-semibold">Aucun athlète inscrit</p>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Bracket Tab ── */}
                {activeTab === 'bracket' && (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="text-sm font-bold text-navy-800">Tableau des matchs</h3>
                        <p className="text-xs text-navy-400 mt-0.5">Cliquez sur un match pour saisir le résultat</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={handleExportBracket} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-navy-600 text-xs font-bold hover:bg-navy-50 transition-colors">
                          <Download size={13} /> Exporter
                        </button>
                      </div>
                    </div>
                    {selectedCategory.discipline === 'kyorugi' ? (
                <BracketVisual matches={selectedCategory.matches} onEditMatch={setEditingMatch} canEdit={isSuperAdmin} />
                    ) : selectedCategory.discipline === 'poomsae' ? (
                      <div className="space-y-2">
                        {(selectedCategory.poomsae_scores || []).sort((a, b) => a.rank - b.rank).map(ps => (
                          <div key={ps.id} className="flex items-center gap-3 p-3 bg-white border border-navy-200 rounded-xl hover:border-purple-300 transition-colors cursor-pointer" onClick={() => setEditingPoomsae(ps)}>
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 ${ps.rank === 1 ? 'bg-amber-100 text-amber-700' : ps.rank === 2 ? 'bg-navy-100 text-navy-600' : ps.rank === 3 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-500'}`}>
                              {ps.rank === 1 ? '🥇' : ps.rank === 2 ? '🥈' : ps.rank === 3 ? '🥉' : ps.rank}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-navy-800">{ps.athlete.name}</p>
                              <p className="text-xs text-navy-400">{ps.athlete.club}</p>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="text-lg font-bold text-purple-700">{ps.final_score.toFixed(2)}</p>
                              <p className="text-xs text-navy-400">{ps.scores.map(s => s.toFixed(1)).join(' / ')}</p>
                            </div>
                            <Edit3 size={14} className="text-navy-400 flex-shrink-0" />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(selectedCategory.casse_scores || []).sort((a, b) => a.rank - b.rank).map(cs => (
                          <div key={cs.id} className="flex items-center gap-3 p-3 bg-white border border-navy-200 rounded-xl">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 ${cs.rank === 1 ? 'bg-amber-100 text-amber-700' : cs.rank === 2 ? 'bg-navy-100 text-navy-600' : cs.rank === 3 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-500'}`}>
                              {cs.rank === 1 ? '🥇' : cs.rank === 2 ? '🥈' : cs.rank === 3 ? '🥉' : cs.rank}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-navy-800">{cs.athlete.name}</p>
                              <p className="text-xs text-navy-400">{cs.athlete.club} · {cs.technique}</p>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="text-lg font-bold text-amber-700">{cs.score.toFixed(1)}</p>
                              <p className="text-xs text-navy-400">Score</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Scores Tab ── */}
                {activeTab === 'scores' && (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="text-sm font-bold text-navy-800">Scores en direct</h3>
                        <p className="text-xs text-navy-400 mt-0.5">Mise à jour en temps réel des résultats</p>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-green-600 font-semibold">
                        <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                        Live
                      </div>
                    </div>
                    {selectedCategory.discipline === 'kyorugi' ? (
                      <div className="space-y-3">
                        {selectedCategory.matches.length === 0 ? (
                          <div className="text-center py-12 text-navy-400">
                            <Target size={36} className="mx-auto mb-3 opacity-40" />
                            <p className="text-sm font-semibold">Aucun match planifié</p>
                          </div>
                        ) : (
                          selectedCategory.matches.map(match => (
                            <div key={match.id} className={`bg-white border-2 rounded-xl overflow-hidden ${match.match_status === 'in_progress' ? 'border-orange-300 shadow-md' : match.match_status === 'completed' ? 'border-green-200' : 'border-navy-200'}`}>
                              <div className="flex items-center justify-between px-4 py-2 bg-navy-50 border-b border-navy-100">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-navy-600">Match #{match.match_number}</span>
                                  <span className="text-xs text-navy-400">·</span>
                                  <span className="text-xs text-navy-500">{match.round_name}</span>
                                  {match.tatami && <><span className="text-xs text-navy-400">·</span><span className="text-xs text-navy-500">Tatami {match.tatami}</span></>}
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="flex items-center gap-1">
                                    <span className={`w-1.5 h-1.5 rounded-full ${statusConfig[match.match_status].dot}`} />
                                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${statusConfig[match.match_status].color}`}>{statusConfig[match.match_status].label}</span>
                                  </div>
                                  <button onClick={() => setEditingMatch(match)} className="p-1.5 rounded-lg bg-primary-100 text-primary-700 hover:bg-primary-200 transition-colors">
                                    <Edit3 size={12} />
                                  </button>
                                </div>
                              </div>
                              <div className="grid grid-cols-3 divide-x divide-navy-100">
                                <div className={`p-4 text-center ${match.winner_side === 'red' ? 'bg-red-50' : ''}`}>
                                  <div className="flex items-center justify-center gap-1.5 mb-2">
                                    <span className="w-3 h-3 rounded-full bg-red-500" />
                                    <span className="text-xs font-bold text-red-700">ROUGE</span>
                                  </div>
                                  <p className="text-sm font-bold text-navy-800 truncate">{match.red_athlete?.name || 'À déterminer'}</p>
                                  <p className="text-xs text-navy-400 truncate">{match.red_athlete?.club || ''}</p>
                                  <p className="text-4xl font-bold text-red-600 mt-2">{match.red_score}</p>
                                  {match.red_penalties > 0 && <p className="text-xs text-red-500 font-semibold mt-1">-{match.red_penalties} Gamjeom</p>}
                                  {match.winner_side === 'red' && <div className="mt-2 flex items-center justify-center gap-1 text-amber-600"><Trophy size={14} /><span className="text-xs font-bold">Vainqueur</span></div>}
                                </div>
                                <div className="p-4 text-center flex flex-col items-center justify-center bg-navy-50">
                                  <span className="text-2xl font-bold text-navy-400">VS</span>
                                  {match.win_method && <span className="text-xs text-navy-500 font-semibold mt-1">{match.win_method}</span>}
                                  <span className="text-xs text-navy-400 mt-1">Cat. {match.category}</span>
                                </div>
                                <div className={`p-4 text-center ${match.winner_side === 'blue' ? 'bg-blue-50' : ''}`}>
                                  <div className="flex items-center justify-center gap-1.5 mb-2">
                                    <span className="w-3 h-3 rounded-full bg-blue-500" />
                                    <span className="text-xs font-bold text-blue-700">BLEU</span>
                                  </div>
                                  <p className="text-sm font-bold text-navy-800 truncate">{match.blue_athlete?.name || 'À déterminer'}</p>
                                  <p className="text-xs text-navy-400 truncate">{match.blue_athlete?.club || ''}</p>
                                  <p className="text-4xl font-bold text-blue-600 mt-2">{match.blue_score}</p>
                                  {match.blue_penalties > 0 && <p className="text-xs text-blue-500 font-semibold mt-1">-{match.blue_penalties} Gamjeom</p>}
                                  {match.winner_side === 'blue' && <div className="mt-2 flex items-center justify-center gap-1 text-amber-600"><Trophy size={14} /><span className="text-xs font-bold">Vainqueur</span></div>}
                                </div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    ) : selectedCategory.discipline === 'poomsae' ? (
                      <div className="space-y-2">
                        {(selectedCategory.poomsae_scores || []).sort((a, b) => a.rank - b.rank).map(ps => (
                          <div key={ps.id} className="flex items-center gap-3 p-3 bg-white border border-purple-200 rounded-xl">
                            <span className="text-lg">{ps.rank === 1 ? '🥇' : ps.rank === 2 ? '🥈' : ps.rank === 3 ? '🥉' : `#${ps.rank}`}</span>
                            <div className="flex-1">
                              <p className="text-sm font-bold text-navy-800">{ps.athlete.name}</p>
                              <p className="text-xs text-navy-400">{ps.athlete.club}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xl font-bold text-purple-700">{ps.final_score.toFixed(2)}</p>
                              <p className="text-xs text-navy-400">{ps.scores.map(s => s.toFixed(1)).join(' · ')}</p>
                            </div>
                            <button onClick={() => setEditingPoomsae(ps)} className="p-1.5 rounded-lg bg-purple-100 text-purple-700 hover:bg-purple-200 transition-colors">
                              <Edit3 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(selectedCategory.casse_scores || []).sort((a, b) => a.rank - b.rank).map(cs => (
                          <div key={cs.id} className="flex items-center gap-3 p-3 bg-white border border-amber-200 rounded-xl">
                            <span className="text-lg">{cs.rank === 1 ? '🥇' : cs.rank === 2 ? '🥈' : cs.rank === 3 ? '🥉' : `#${cs.rank}`}</span>
                            <div className="flex-1">
                              <p className="text-sm font-bold text-navy-800">{cs.athlete.name}</p>
                              <p className="text-xs text-navy-400">{cs.athlete.club} · {cs.technique}</p>
                            </div>
                            <p className="text-xl font-bold text-amber-700">{cs.score.toFixed(1)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Standings Tab ── */}
                {activeTab === 'standings' && (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="text-sm font-bold text-navy-800">Classement général</h3>
                        <p className="text-xs text-navy-400 mt-0.5">Progression des athlètes dans la compétition</p>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-navy-200">
                            <th className="text-left py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">#</th>
                            <th className="text-left py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Athlète</th>
                            <th className="text-left py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Club</th>
                            <th className="text-left py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Ceinture</th>
                            {selectedCategory.discipline === 'kyorugi' && <>
                              <th className="text-center py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">V</th>
                              <th className="text-center py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">D</th>
                            </>}
                            {selectedCategory.discipline === 'poomsae' && <th className="text-center py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Score</th>}
                            {selectedCategory.discipline === 'casse' && <th className="text-center py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Score</th>}
                            <th className="text-center py-2 px-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Statut</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-100">
                          {selectedCategory.discipline === 'kyorugi' && [...selectedCategory.athletes].sort((a, b) => (b.wins || 0) - (a.wins || 0)).map((athlete, idx) => (
                            <tr key={athlete.id} className="hover:bg-navy-50 transition-colors">
                              <td className="py-2.5 px-3">
                                <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold ${idx === 0 ? 'bg-amber-100 text-amber-700' : idx === 1 ? 'bg-navy-100 text-navy-600' : idx === 2 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-500'}`}>{idx + 1}</span>
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-navy-800">{athlete.name}</td>
                              <td className="py-2.5 px-3 text-navy-500 text-xs">{athlete.club}</td>
                              <td className="py-2.5 px-3 text-navy-500 text-xs">{athlete.belt_grade}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-green-600">{athlete.wins ?? 0}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-red-500">{athlete.losses ?? 0}</td>
                              <td className="py-2.5 px-3 text-center">
                                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${regStatusConfig[athlete.registration_status].color}`}>{regStatusConfig[athlete.registration_status].label}</span>
                              </td>
                            </tr>
                          ))}
                          {selectedCategory.discipline === 'poomsae' && (selectedCategory.poomsae_scores || []).sort((a, b) => a.rank - b.rank).map((ps, idx) => (
                            <tr key={ps.id} className="hover:bg-navy-50 transition-colors">
                              <td className="py-2.5 px-3">
                                <span className="text-base">{idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}</span>
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-navy-800">{ps.athlete.name}</td>
                              <td className="py-2.5 px-3 text-navy-500 text-xs">{ps.athlete.club}</td>
                              <td className="py-2.5 px-3 text-navy-500 text-xs">{ps.athlete.belt_grade}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-purple-700">{ps.final_score.toFixed(2)}</td>
                              <td className="py-2.5 px-3 text-center">
                                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${regStatusConfig[ps.athlete.registration_status].color}`}>{regStatusConfig[ps.athlete.registration_status].label}</span>
                              </td>
                            </tr>
                          ))}
                          {selectedCategory.discipline === 'casse' && (selectedCategory.casse_scores || []).sort((a, b) => a.rank - b.rank).map((cs, idx) => (
                            <tr key={cs.id} className="hover:bg-navy-50 transition-colors">
                              <td className="py-2.5 px-3">
                                <span className="text-base">{idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}</span>
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-navy-800">{cs.athlete.name}</td>
                              <td className="py-2.5 px-3 text-navy-500 text-xs">{cs.athlete.club}</td>
                              <td className="py-2.5 px-3 text-navy-500 text-xs">{cs.athlete.belt_grade}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-amber-700">{cs.score.toFixed(1)}</td>
                              <td className="py-2.5 px-3 text-center">
                                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${regStatusConfig[cs.athlete.registration_status].color}`}>{regStatusConfig[cs.athlete.registration_status].label}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Score Edit Modal */}
      {editingMatch && (
        <ScoreModal
          match={editingMatch}
          onSave={(updates) => handleSaveMatch(editingMatch.id, updates)}
          onClose={() => setEditingMatch(null)}
        />
      )}

      {/* Poomsae Score Modal */}
      {editingPoomsae && (
        <PoomsaeScoreModal
          entry={editingPoomsae}
          onSave={handleSavePoomsae}
          onClose={() => setEditingPoomsae(null)}
        />
      )}
    </div>
  );
}
