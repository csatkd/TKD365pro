'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Trophy, Users, Shuffle, GripVertical, CheckCircle2, Play, Printer, Edit3, Save, X, Star, Filter, LayoutGrid, ArrowUpDown, Zap, BellRing, Sparkles, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { getChatCompletion } from '@/lib/ai/chatCompletion';
import { useDebouncedRealtimeSync, getCachedTable, setCachedTable } from '@/hooks/useRealtimeSync';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
type ActiveTab = 'entries' | 'seeding' | 'bracket' | 'results';

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
  comp_type?: string;
}

interface EntryAthlete {
  id: string;
  name: string;
  club: string;
  belt_grade: string;
  gender: string;
  weight?: number;
  age_category: string;
  category?: string;
  seed: number;
  registration_status: 'confirmed' | 'pending' | 'withdrawn';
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
  discipline: Discipline;
  category?: string;
}

interface PoomsaeEntry {
  id: string;
  name: string;
  club: string;
  belt_grade: string;
  gender: string;
  age_category: string;
  category: string;
  score_1?: number;
  score_2?: number;
  score_3?: number;
  final_score?: number;
  rank?: number;
  registration_status: 'confirmed' | 'pending' | 'withdrawn';
}

interface CasseEntry {
  id: string;
  name: string;
  club: string;
  belt_grade: string;
  gender: string;
  age_category: string;
  category: string;
  technique?: string;
  score?: number;
  rank?: number;
  registration_status: 'confirmed' | 'pending' | 'withdrawn';
}

// ─── Status configs ───────────────────────────────────────────────────────────
const statusConfig: Record<MatchStatus, { label: string; color: string; dot: string }> = {
  scheduled:   { label: 'Planifié',  color: 'bg-blue-100 text-blue-700',    dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',  color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500 animate-pulse' },
  completed:   { label: 'Terminé',   color: 'bg-green-100 text-green-700',  dot: 'bg-green-500' },
  cancelled:   { label: 'Annulé',    color: 'bg-gray-100 text-gray-500',    dot: 'bg-gray-400' },
};

const regStatusConfig = {
  confirmed: { label: 'Confirmé', color: 'bg-green-100 text-green-700' },
  pending:   { label: 'En attente', color: 'bg-amber-100 text-amber-700' },
  withdrawn: { label: 'Retiré', color: 'bg-red-100 text-red-700' },
};

const disciplineConfig: Record<Discipline, { label: string; icon: React.ReactNode; color: string; bg: string; border: string }> = {
  kyorugi: { label: 'Kyorugi', icon: <Swords size={16} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  poomsae: { label: 'Poomsae', icon: <Star size={16} />, color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  casse:   { label: 'Cassé', icon: <Zap size={16} />, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
};

const ROUND_ORDER = ['Poules', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale'];

// ─── Result Input Modal ───────────────────────────────────────────────────────
function ResultInputModal({
  match,
  onSave,
  onClose,
}: {
  match: BracketMatch;
  onSave: (updated: Partial<BracketMatch>) => void;
  onClose: () => void;
}) {
  const [redScore, setRedScore] = useState(match.red_score);
  const [blueScore, setBlueScore] = useState(match.blue_score);
  const [redPenalties, setRedPenalties] = useState(match.red_penalties);
  const [bluePenalties, setBluePenalties] = useState(match.blue_penalties);
  const [winnerSide, setWinnerSide] = useState<'red' | 'blue' | null>(match.winner_side);
  const [winMethod, setWinMethod] = useState(match.win_method || '');
  const [status, setStatus] = useState<MatchStatus>(match.match_status);
  const [validating, setValidating] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const handleSave = async () => {
    setValidating(true);
    setValidationErrors({});
    try {
      const res = await fetch('/api/bracket/validate-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discipline: 'kyorugi',
          match_id: match.id,
          red_score: redScore,
          blue_score: blueScore,
          red_penalties: redPenalties,
          blue_penalties: bluePenalties,
          winner_side: winnerSide,
          win_method: winMethod,
          match_status: status,
        }),
      });
      const result = await res.json();
      if (!result.valid) {
        setValidationErrors(result.errors ?? {});
        return;
      }
    } catch {
      setValidationErrors({ _root: 'Erreur de validation serveur. Veuillez réessayer.' });
      return;
    } finally {
      setValidating(false);
    }
    onSave({ red_score: redScore, blue_score: blueScore, red_penalties: redPenalties, blue_penalties: bluePenalties, winner_side: winnerSide, win_method: winMethod, match_status: status });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div>
            <h3 className="text-base font-800 text-navy-900">Saisie Résultat</h3>
            <p className="text-xs text-navy-400 mt-0.5">Match #{match.match_number} · {match.round_name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors"><X size={16} className="text-navy-500" /></button>
        </div>

        <div className="p-6 space-y-5">
          {/* Root validation error */}
          {validationErrors._root && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-sm text-red-700 font-600">
              {validationErrors._root}
            </div>
          )}

          {/* Status */}
          <div>
            <label className="text-xs font-700 text-navy-600 uppercase tracking-wide mb-2 block">Statut du match</label>
            <div className="flex gap-2 flex-wrap">
              {(['scheduled', 'in_progress', 'completed', 'cancelled'] as MatchStatus[]).map(s => (
                <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1.5 rounded-lg text-xs font-700 border transition-all ${status === s ? statusConfig[s].color + ' border-current' : 'border-navy-200 text-navy-500 hover:border-navy-300'}`}>
                  {statusConfig[s].label}
                </button>
              ))}
            </div>
            {validationErrors.match_status && <p className="text-xs text-red-600 mt-1">{validationErrors.match_status}</p>}
          </div>

          {/* Scores */}
          <div className="grid grid-cols-2 gap-4">
            {/* Red */}
            <div className={`bg-red-50 rounded-xl p-4 border ${validationErrors.red_score || validationErrors.red_penalties ? 'border-red-400' : 'border-red-100'}`}>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-3 h-3 rounded-full bg-red-500" />
                <span className="text-sm font-700 text-red-800 truncate">{match.red_name || 'Rouge'}</span>
              </div>
              <label className="text-xs text-red-600 font-600 block mb-1">Score</label>
              <input type="number" min={0} value={redScore} onChange={e => setRedScore(Number(e.target.value))} className="w-full text-2xl font-800 text-red-700 bg-white border border-red-200 rounded-lg px-3 py-2 text-center focus:outline-none focus:ring-2 focus:ring-red-300" />
              {validationErrors.red_score && <p className="text-xs text-red-600 mt-1">{validationErrors.red_score}</p>}
              <label className="text-xs text-red-600 font-600 block mt-2 mb-1">Gamjeom</label>
              <input type="number" min={0} value={redPenalties} onChange={e => setRedPenalties(Number(e.target.value))} className="w-full text-sm font-700 text-red-600 bg-white border border-red-200 rounded-lg px-3 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-red-300" />
              {validationErrors.red_penalties && <p className="text-xs text-red-600 mt-1">{validationErrors.red_penalties}</p>}
            </div>
            {/* Blue */}
            <div className={`bg-blue-50 rounded-xl p-4 border ${validationErrors.blue_score || validationErrors.blue_penalties ? 'border-blue-400' : 'border-blue-100'}`}>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-3 h-3 rounded-full bg-blue-500" />
                <span className="text-sm font-700 text-blue-800 truncate">{match.blue_name || 'Bleu'}</span>
              </div>
              <label className="text-xs text-blue-600 font-600 block mb-1">Score</label>
              <input type="number" min={0} value={blueScore} onChange={e => setBlueScore(Number(e.target.value))} className="w-full text-2xl font-800 text-blue-700 bg-white border border-blue-200 rounded-lg px-3 py-2 text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
              {validationErrors.blue_score && <p className="text-xs text-blue-600 mt-1">{validationErrors.blue_score}</p>}
              <label className="text-xs text-blue-600 font-600 block mt-2 mb-1">Gamjeom</label>
              <input type="number" min={0} value={bluePenalties} onChange={e => setBluePenalties(Number(e.target.value))} className="w-full text-sm font-700 text-blue-600 bg-white border border-blue-200 rounded-lg px-3 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
              {validationErrors.blue_penalties && <p className="text-xs text-blue-600 mt-1">{validationErrors.blue_penalties}</p>}
            </div>
          </div>

          {/* Winner */}
          <div>
            <label className="text-xs font-700 text-navy-600 uppercase tracking-wide mb-2 block">Vainqueur</label>
            <div className="flex gap-2">
              <button onClick={() => setWinnerSide('red')} className={`flex-1 py-2 rounded-lg text-sm font-700 border transition-all ${winnerSide === 'red' ? 'bg-red-500 text-white border-red-500' : 'border-red-200 text-red-600 hover:bg-red-50'}`}>
                🔴 {match.red_name || 'Rouge'}
              </button>
              <button onClick={() => setWinnerSide(null)} className={`px-3 py-2 rounded-lg text-sm font-700 border transition-all ${winnerSide === null ? 'bg-navy-500 text-white border-navy-500' : 'border-navy-200 text-navy-500 hover:bg-navy-50'}`}>
                Nul
              </button>
              <button onClick={() => setWinnerSide('blue')} className={`flex-1 py-2 rounded-lg text-sm font-700 border transition-all ${winnerSide === 'blue' ? 'bg-blue-500 text-white border-blue-500' : 'border-blue-200 text-blue-600 hover:bg-blue-50'}`}>
                🔵 {match.blue_name || 'Bleu'}
              </button>
            </div>
            {validationErrors.winner_side && <p className="text-xs text-red-600 mt-1">{validationErrors.winner_side}</p>}
          </div>

          {/* Win method */}
          <div>
            <label className="text-xs font-700 text-navy-600 uppercase tracking-wide mb-2 block">Méthode de victoire</label>
            <div className="flex gap-2 flex-wrap">
              {['Points', 'RSC', 'KO', 'Disqualification', 'Forfait'].map(m => (
                <button key={m} onClick={() => setWinMethod(m)} className={`px-3 py-1.5 rounded-lg text-xs font-700 border transition-all ${winMethod === m ? 'bg-navy-700 text-white border-navy-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}>{m}</button>
              ))}
            </div>
            {validationErrors.win_method && <p className="text-xs text-red-600 mt-1">{validationErrors.win_method}</p>}
          </div>
        </div>

        <div className="flex gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-700 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={validating} className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed">
            {validating ? (
              <span className="flex items-center gap-2"><svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Validation…</span>
            ) : (
              <><Save size={14} /> Enregistrer</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Bracket Match Card ───────────────────────────────────────────────────────
function BracketMatchCard({ match, onEdit }: { match: BracketMatch; onEdit: (m: BracketMatch) => void }) {
  const sc = statusConfig[match.match_status];
  const redWon = match.winner_side === 'red';
  const blueWon = match.winner_side === 'blue';

  return (
    <div className={`bg-white rounded-xl border overflow-hidden transition-all duration-150 print:shadow-none ${
      match.match_status === 'in_progress' ? 'border-orange-300 shadow-md shadow-orange-100' :
      match.match_status === 'completed' ? 'border-green-200' : 'border-navy-200'
    }`}>
      <div className="flex items-center justify-between px-3 py-1.5 bg-navy-50 border-b border-navy-100">
        <span className="text-xs font-700 text-navy-500">#{match.match_number} · {match.round_name}{match.tatami ? ` · Tatami ${match.tatami}` : ''}</span>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
            <span className={`text-xs font-600 ${sc.color.split(' ')[1]}`}>{sc.label}</span>
          </div>
          <button onClick={() => onEdit(match)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary-50 text-primary-700 border border-primary-200 text-xs font-700 hover:bg-primary-100 transition-colors print:hidden">
            <Edit3 size={11} /> Éditer
          </button>
        </div>
      </div>
      <div className={`flex items-center justify-between px-3 py-2 border-b border-navy-50 ${redWon ? 'bg-red-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
          <div className="min-w-0">
            <p className={`text-sm font-700 truncate ${redWon ? 'text-red-700' : 'text-navy-700'}`}>{match.red_name || <span className="text-navy-300 italic text-xs">À déterminer</span>}</p>
            {match.red_club && <p className="text-xs text-navy-400 truncate">{match.red_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.red_penalties > 0 && <span className="text-xs text-red-400 font-600">-{match.red_penalties}G</span>}
          <span className={`text-lg font-800 ${redWon ? 'text-red-600' : 'text-navy-600'}`}>{match.red_score}</span>
          {redWon && <Trophy size={12} className="text-yellow-500" />}
        </div>
      </div>
      <div className={`flex items-center justify-between px-3 py-2 ${blueWon ? 'bg-blue-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0" />
          <div className="min-w-0">
            <p className={`text-sm font-700 truncate ${blueWon ? 'text-blue-700' : 'text-navy-700'}`}>{match.blue_name || <span className="text-navy-300 italic text-xs">À déterminer</span>}</p>
            {match.blue_club && <p className="text-xs text-navy-400 truncate">{match.blue_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.blue_penalties > 0 && <span className="text-xs text-blue-400 font-600">-{match.blue_penalties}G</span>}
          <span className={`text-lg font-800 ${blueWon ? 'text-blue-600' : 'text-navy-600'}`}>{match.blue_score}</span>
          {blueWon && <Trophy size={12} className="text-yellow-500" />}
        </div>
      </div>
      {match.win_method && match.match_status === 'completed' && (
        <div className="px-3 py-1 bg-green-50 border-t border-green-100">
          <span className="text-xs text-green-600 font-600">{match.win_method}</span>
        </div>
      )}
    </div>
  );
}

// ─── Printable Bracket Card ───────────────────────────────────────────────────
function PrintableBracketCard({ match }: { match: BracketMatch }) {
  return (
    <div className="hidden print:block border-2 border-navy-300 rounded-lg p-3 mb-3 break-inside-avoid">
      <div className="flex justify-between items-center mb-2 pb-1 border-b border-navy-200">
        <span className="text-xs font-bold text-navy-700">Match #{match.match_number} — {match.round_name}</span>
        {match.tatami && <span className="text-xs text-navy-500">Tatami {match.tatami}</span>}
      </div>
      <div className="flex justify-between items-center py-1">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-red-500" />
          <span className="text-sm font-bold">{match.red_name}</span>
          <span className="text-xs text-navy-500">({match.red_club})</span>
        </div>
        <span className="text-lg font-black text-red-700">{match.red_score}</span>
      </div>
      <div className="flex justify-between items-center py-1 border-t border-navy-100">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-blue-500" />
          <span className="text-sm font-bold">{match.blue_name}</span>
          <span className="text-xs text-navy-500">({match.blue_club})</span>
        </div>
        <span className="text-lg font-black text-blue-700">{match.blue_score}</span>
      </div>
      {match.winner_side && (
        <div className="mt-1 pt-1 border-t border-navy-100 text-xs text-green-700 font-bold">
          ✓ Vainqueur: {match.winner_side === 'red' ? match.red_name : match.blue_name} ({match.win_method})
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function LiveBracketManagementPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const [discipline, setDiscipline] = useState<Discipline>('kyorugi');
  const [activeTab, setActiveTab] = useState<ActiveTab>('entries');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [loading, setLoading] = useState(false);

  // Kyorugi state
  const [kyorugiAthletes, setKyorugiAthletes] = useState<EntryAthlete[]>([]);
  const [matches, setMatches] = useState<BracketMatch[]>(() => getCachedTable<BracketMatch>('live_bracket_matches') ?? []);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [editingMatch, setEditingMatch] = useState<BracketMatch | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Poomsae state
  const [poomsaeEntries, setPoomsaeEntries] = useState<PoomsaeEntry[]>([]);
  const [editingPoomsae, setEditingPoomsae] = useState<string | null>(null);
  const [poomsaeScores, setPoomsaeScores] = useState<Record<string, { s1: number; s2: number; s3: number }>>({});
  // Validation error state for inline score editors
  const [poomsaeValidationErrors, setPoomsaeValidationErrors] = useState<Record<string, Record<string, string>>>({});

  // Casse state
  const [casseEntries, setCasseEntries] = useState<CasseEntry[]>([]);
  const [editingCasse, setEditingCasse] = useState<string | null>(null);
  const [casseScores, setCasseScores] = useState<Record<string, { score: number; technique: string }>>({});
  // Validation error state for inline score editors
  const [casseValidationErrors, setCasseValidationErrors] = useState<Record<string, Record<string, string>>>({});

  // Notification toast state
  const [notifToast, setNotifToast] = useState<string | null>(null);
  const notifToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotifToast = (msg: string) => {
    setNotifToast(msg);
    if (notifToastTimer.current) clearTimeout(notifToastTimer.current);
    notifToastTimer.current = setTimeout(() => setNotifToast(null), 3500);
  };

  // Push a match_result notification to the notification hub
  const pushMatchNotification = useCallback(async (
    title: string,
    message: string,
    meta?: string,
  ) => {
    if (!user) return;
    try {
      await supabase.from('notifications').insert({
        user_id: user.id,
        type: 'match_result',
        priority: 'high',
        title,
        message,
        meta: meta ?? null,
        action_url: '/live-bracket-management',
        action_label: 'Voir le tableau',
        is_read: false,
        is_dismissed: false,
        role_target: 'athlete,coach',
        source_type: 'bracket_management',
      });
      showNotifToast(title);
    } catch {
      // Silently fail — notification push is non-blocking
    }
  }, [user, supabase]);

  // Load competitions
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { data } = await supabase.from('competitions').select('id, name, status, date_start, comp_type').order('date_start', { ascending: false }).limit(20);
        if (data && data.length > 0) {
          setCompetitions(data);
          setSelectedComp(data[0]);
        }
      } catch (err) {
        console.error('Failed to load competitions:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Load athletes and matches when competition changes
  useEffect(() => {
    if (!selectedComp) return;
    const loadCompData = async () => {
      setLoading(true);
      try {
        // Load kyorugi registrations as athletes
        const { data: regs } = await supabase
          .from('kyorugi_registrations')
          .select('id, athlete_name, club_name, belt_grade, athlete_gender, weight_category, age_category, registration_status')
          .eq('competition_id', selectedComp.id);

        if (regs && regs.length > 0) {
          const athletes: EntryAthlete[] = regs.map((r, idx) => ({
            id: r.id,
            name: r.athlete_name || 'Inconnu',
            club: r.club_name || '',
            belt_grade: r.belt_grade || '',
            gender: r.athlete_gender || 'H',
            age_category: r.age_category || '',
            category: r.weight_category || '',
            seed: idx + 1,
            registration_status: (r.registration_status === 'withdrawn' ? 'withdrawn' : r.registration_status === 'confirmed' ? 'confirmed' : 'pending') as 'confirmed' | 'pending' | 'withdrawn',
          }));
          setKyorugiAthletes(athletes);
        } else {
          setKyorugiAthletes([]);
        }

        // Load kyorugi matches
        const { data: matchData } = await supabase
          .from('kyorugi_matches')
          .select('id, round_name, match_number, tatami, red_name, red_club, red_score, red_penalties, blue_name, blue_club, blue_score, blue_penalties, winner_side, win_method, match_status')
          .eq('competition_id', selectedComp.id)
          .order('match_number', { ascending: true });

        if (matchData && matchData.length > 0) {
          const mapped: BracketMatch[] = matchData.map(m => ({
            id: m.id,
            round_name: m.round_name || '',
            match_number: m.match_number || 0,
            tatami: m.tatami,
            red_name: m.red_name || '',
            red_club: m.red_club || '',
            red_score: m.red_score ?? 0,
            red_penalties: m.red_penalties ?? 0,
            blue_name: m.blue_name || '',
            blue_club: m.blue_club || '',
            blue_score: m.blue_score ?? 0,
            blue_penalties: m.blue_penalties ?? 0,
            winner_side: m.winner_side as 'red' | 'blue' | null,
            win_method: m.win_method || '',
            match_status: (m.match_status || 'scheduled') as MatchStatus,
            discipline: 'kyorugi' as Discipline,
          }));
          setMatches(mapped);
          setCachedTable<BracketMatch>('live_bracket_matches', mapped);
        } else {
          setMatches([]);
        }
      } catch (err) {
        console.error('Failed to load competition data:', err);
      } finally {
        setLoading(false);
      }
    };
    loadCompData();
  }, [selectedComp]);

  // Replace the raw useEffect subscription with debounced hook.
  // 200 ms debounce batches rapid score updates (e.g. simultaneous tatami updates)
  // and applies them in a single state mutation, avoiding cascading re-renders.
  useDebouncedRealtimeSync('kyorugi_matches', (payloads) => {
    setMatches(prev => {
      let next = [...prev];
      payloads.forEach((p: unknown) => {
        const payload = p as { eventType: string; new: BracketMatch; old: { id: string } };
        if (payload.eventType === 'UPDATE') {
          next = next.map(m => m.id === payload.new.id ? { ...m, ...payload.new } : m);
        } else if (payload.eventType === 'INSERT') {
          if (!next.find(m => m.id === payload.new.id)) next = [...next, payload.new];
        } else if (payload.eventType === 'DELETE') {
          next = next.filter(m => m.id !== payload.old?.id);
        }
      });
      setCachedTable<BracketMatch>('live_bracket_matches', next);
      return next;
    });
  }, 200);

  // Derived
  const kyorugiCategories = Array.from(new Set(kyorugiAthletes.map(a => a.category || ''))).filter(Boolean);
  const filteredAthletes = categoryFilter === 'all' ? kyorugiAthletes : kyorugiAthletes.filter(a => a.category === categoryFilter);
  const filteredMatches = categoryFilter === 'all' ? matches : matches.filter(m => m.category === categoryFilter);
  const rounds = ROUND_ORDER.filter(r => filteredMatches.some(m => m.round_name === r));

  // Seeding drag handlers
  const handleDragStart = (i: number) => setDragIdx(i);
  const handleDrop = (targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx) return;
    const arr = [...filteredAthletes];
    const [moved] = arr.splice(dragIdx, 1);
    arr.splice(targetIdx, 0, moved);
    const reseeded = arr.map((a, idx) => ({ ...a, seed: idx + 1 }));
    setKyorugiAthletes(prev => {
      const others = prev.filter(a => a.category !== (categoryFilter === 'all' ? a.category : categoryFilter));
      return [...others, ...reseeded];
    });
    setDragIdx(null);
  };

  const handleShuffle = () => {
    const arr = [...filteredAthletes].sort(() => Math.random() - 0.5).map((a, i) => ({ ...a, seed: i + 1 }));
    setKyorugiAthletes(prev => {
      const others = prev.filter(a => categoryFilter !== 'all' && a.category !== categoryFilter);
      return [...others, ...arr];
    });
  };

  const handleMatchSave = (updated: Partial<BracketMatch>) => {
    if (!editingMatch) return;
    setMatches(prev => prev.map(m => m.id === editingMatch.id ? { ...m, ...updated } : m));

    // Push live score notification
    const match = { ...editingMatch, ...updated };
    if (match.match_status === 'completed' && match.winner_side) {
      const winner = match.winner_side === 'red' ? match.red_name : match.blue_name;
      const loser  = match.winner_side === 'red' ? match.blue_name : match.red_name;
      const score  = `${match.red_score} – ${match.blue_score}`;
      pushMatchNotification(
        `Résultat : ${match.round_name}`,
        `🏆 ${winner} bat ${loser} (${score})${match.win_method ? ` par ${match.win_method}` : ''}`,
        JSON.stringify({ match_id: match.id, round: match.round_name, category: match.category, discipline: 'kyorugi' }),
      );
    } else if (match.match_status === 'in_progress') {
      pushMatchNotification(
        `Match en cours — ${match.round_name}`,
        `⚔️ ${match.red_name} vs ${match.blue_name} · Score : ${match.red_score} – ${match.blue_score}`,
        JSON.stringify({ match_id: match.id, round: match.round_name, category: match.category, discipline: 'kyorugi' }),
      );
    }
  };

  const handlePoomsaeScoreSave = async (id: string) => {
    const s = poomsaeScores[id];
    if (!s) return;

    // Server-side validation
    try {
      const res = await fetch('/api/bracket/validate-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ discipline: 'poomsae', entry_id: id, score_1: s.s1, score_2: s.s2, score_3: s.s3 }),
      });
      const result = await res.json();
      if (!result.valid) {
        setPoomsaeValidationErrors(prev => ({ ...prev, [id]: result.errors ?? {} }));
        return;
      }
    } catch {
      setPoomsaeValidationErrors(prev => ({ ...prev, [id]: { _root: 'Erreur de validation serveur' } }));
      return;
    }
    setPoomsaeValidationErrors(prev => { const n = { ...prev }; delete n[id]; return n; });

    const avg = ((s.s1 + s.s2 + s.s3) / 3);
    let savedEntry: PoomsaeEntry | undefined;
    setPoomsaeEntries(prev => {
      const updated = prev.map(e => e.id === id ? { ...e, score_1: s.s1, score_2: s.s2, score_3: s.s3, final_score: Math.round(avg * 100) / 100 } : e);
      const ranked = updated.sort((a, b) => (b.final_score || 0) - (a.final_score || 0)).map((e, i) => ({ ...e, rank: i + 1 }));
      savedEntry = ranked.find(e => e.id === id);
      return ranked;
    });
    setEditingPoomsae(null);

    // Push Poomsae score notification
    setTimeout(() => {
      if (savedEntry) {
        pushMatchNotification(
          `Score Poomsae — ${savedEntry.name}`,
          `⭐ ${savedEntry.name} (${savedEntry.club}) · Moyenne : ${avg.toFixed(2)} · Rang #${savedEntry.rank ?? '?'}`,
          JSON.stringify({ entry_id: id, category: savedEntry.category, discipline: 'poomsae', final_score: avg.toFixed(2) }),
        );
      }
    }, 0);
  };

  const handleCasseScoreSave = async (id: string) => {
    const s = casseScores[id];
    if (!s) return;

    // Server-side validation
    try {
      const res = await fetch('/api/bracket/validate-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ discipline: 'casse', entry_id: id, score: s.score, technique: s.technique }),
      });
      const result = await res.json();
      if (!result.valid) {
        setCasseValidationErrors(prev => ({ ...prev, [id]: result.errors ?? {} }));
        return;
      }
    } catch {
      setCasseValidationErrors(prev => ({ ...prev, [id]: { _root: 'Erreur de validation serveur' } }));
      return;
    }
    setCasseValidationErrors(prev => { const n = { ...prev }; delete n[id]; return n; });

    let savedEntry: CasseEntry | undefined;
    setCasseEntries(prev => {
      const updated = prev.map(e => e.id === id ? { ...e, score: s.score, technique: s.technique } : e);
      const ranked = updated.sort((a, b) => (b.score || 0) - (a.score || 0)).map((e, i) => ({ ...e, rank: i + 1 }));
      savedEntry = ranked.find(e => e.id === id);
      return ranked;
    });
    setEditingCasse(null);

    // Push Cassé score notification
    setTimeout(() => {
      if (savedEntry) {
        pushMatchNotification(
          `Score Cassé — ${savedEntry.name}`,
          `⚡ ${savedEntry.name} (${savedEntry.club}) · Score : ${s.score.toFixed(1)}${s.technique ? ` · ${s.technique}` : ''} · Rang #${savedEntry.rank ?? '?'}`,
          JSON.stringify({ entry_id: id, category: savedEntry.category, discipline: 'casse', score: s.score }),
        );
      }
    }, 0);
  };

  const handlePrint = () => window.print();

  const disc = disciplineConfig[discipline];

  // KPI counts
  const confirmedCount = discipline === 'kyorugi' ? kyorugiAthletes.filter(a => a.registration_status === 'confirmed').length
    : discipline === 'poomsae' ? poomsaeEntries.filter(e => e.registration_status === 'confirmed').length
    : casseEntries.filter(e => e.registration_status === 'confirmed').length;
  const totalCount = discipline === 'kyorugi' ? kyorugiAthletes.length : discipline === 'poomsae' ? poomsaeEntries.length : casseEntries.length;
  const completedMatches = matches.filter(m => m.match_status === 'completed').length;
  const liveMatches = matches.filter(m => m.match_status === 'in_progress').length;

  // AI Seeding state
  const [aiSeedingLoading, setAiSeedingLoading] = useState(false);
  const [aiSeedingResult, setAiSeedingResult] = useState<{ reasoning: string; pairings: Array<{ seed: number; name: string; rationale: string }> } | null>(null);
  const [aiSeedingError, setAiSeedingError] = useState<string | null>(null);
  const [aiSeedingExpanded, setAiSeedingExpanded] = useState(true);
  const [aiSeedingApplied, setAiSeedingApplied] = useState(false);

  // AI Seeding suggestion handler
  const handleAiSeedingSuggest = async () => {
    setAiSeedingLoading(true);
    setAiSeedingError(null);
    setAiSeedingResult(null);
    setAiSeedingApplied(false);

    const athleteData = filteredAthletes.map(a => ({
      id: a.id,
      name: a.name,
      club: a.club,
      belt_grade: a.belt_grade,
      gender: a.gender,
      weight: a.weight,
      age_category: a.age_category,
      category: a.category,
      current_seed: a.seed,
      registration_status: a.registration_status,
    }));

    const pastMatchups = matches
      .filter(m => m.match_status === 'completed')
      .map(m => `${m.red_name} vs ${m.blue_name} → Vainqueur: ${m.winner_side === 'red' ? m.red_name : m.blue_name} (${m.win_method}, ${m.red_score}-${m.blue_score})`);

    const systemPrompt = `Tu es un expert en organisation de compétitions de Taekwondo. Tu dois suggérer un seeding optimal pour un tableau de compétition Kyorugi.

Critères d'optimisation:
1. Équilibre des catégories (poids, genre, âge)
2. Séparation des athlètes du même club dans les premières rondes
3. Classement par grade de ceinture (Dan supérieur = meilleur seed)
4. Historique des confrontations (éviter les rematches précoces)
5. Statut d'inscription (confirmer en priorité les athlètes confirmés)

Réponds UNIQUEMENT avec un JSON valide dans ce format exact:
{
  "reasoning": "Explication globale de la stratégie de seeding en 2-3 phrases",
  "pairings": [
    { "seed": 1, "name": "Nom Athlète", "rationale": "Raison courte (max 15 mots)" },
    ...
  ]
}`;

    const userMessage = `Voici les athlètes inscrits pour la catégorie "${categoryFilter === 'all' ? 'toutes catégories' : categoryFilter}":

${JSON.stringify(athleteData, null, 2)}

${pastMatchups.length > 0 ? `Historique des confrontations passées:\n${pastMatchups.join('\n')}` : 'Aucun historique de confrontation disponible.'}

Génère le seeding optimal pour ces ${athleteData.length} athlètes.`;

    try {
      const response = await getChatCompletion(
        'ANTHROPIC',
        'claude-sonnet-4-5-20250929',
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        { temperature: 0.3, max_tokens: 1500 }
      );

      const content = (response as any)?.choices?.[0]?.message?.content ?? '';
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Format de réponse invalide');

      const parsed = JSON.parse(jsonMatch[0]);
      if (!parsed.reasoning || !Array.isArray(parsed.pairings)) throw new Error('Structure JSON invalide');

      setAiSeedingResult(parsed);
      setAiSeedingExpanded(true);
    } catch (err) {
      setAiSeedingError(err instanceof Error ? err.message : 'Erreur lors de la génération des suggestions IA');
    } finally {
      setAiSeedingLoading(false);
    }
  };

  const handleApplyAiSeeding = () => {
    if (!aiSeedingResult) return;
    const suggestedOrder = aiSeedingResult.pairings;
    const reseeded = filteredAthletes.map(athlete => {
      const suggestion = suggestedOrder.find(s => s.name === athlete.name);
      return suggestion ? { ...athlete, seed: suggestion.seed } : athlete;
    }).sort((a, b) => a.seed - b.seed);

    setKyorugiAthletes(prev => {
      const others = prev.filter(a => categoryFilter !== 'all' && a.category !== categoryFilter);
      return [...others, ...reseeded];
    });
    setAiSeedingApplied(true);
  };

  return (
    <>
      <TopBar />
      <div className="min-h-screen bg-navy-50 print:bg-white">
        {/* Notification toast */}
        {notifToast && (
          <div className="fixed top-4 right-4 z-50 flex items-center gap-3 bg-navy-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-navy-700 animate-fade-in max-w-sm">
            <div className="w-8 h-8 rounded-xl bg-primary-500/20 flex items-center justify-center shrink-0">
              <BellRing size={16} className="text-primary-400 animate-pulse" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-700 text-primary-300 uppercase tracking-wide mb-0.5">Notification envoyée</p>
              <p className="text-sm font-600 text-white truncate">{notifToast}</p>
            </div>
            <button onClick={() => setNotifToast(null)} className="p-1 rounded-lg hover:bg-white/10 transition-colors shrink-0">
              <X size={13} className="text-white/60" />
            </button>
          </div>
        )}

        {/* Print header */}
        <div className="hidden print:block text-center py-4 border-b-2 border-navy-800 mb-4">
          <h1 className="text-xl font-black text-navy-900">Tableau de Gestion — {disc.label}</h1>
          {selectedComp && <p className="text-sm text-navy-600">{selectedComp.name}</p>}
        </div>

        <div className="max-w-screen-xl mx-auto px-4 py-6 print:px-0 print:py-0">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 print:hidden">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className={`p-2 rounded-xl ${disc.bg} ${disc.border} border`}>
                  <span className={disc.color}>{disc.icon}</span>
                </div>
                <div>
                  <h1 className="text-xl font-800 text-navy-900">Gestion Tableaux en Direct</h1>
                  <p className="text-xs text-navy-400">Listes d'entrée · Seeding · Résultats temps réel · Impression</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={handlePrint} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 bg-white text-navy-600 text-sm font-700 hover:bg-navy-50 transition-colors">
                <Printer size={14} /> Imprimer
              </button>
              <select
                value={selectedComp?.id || ''}
                onChange={e => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)}
                className="px-3 py-2 rounded-xl border border-navy-200 bg-white text-navy-700 text-sm font-600 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {/* Discipline tabs */}
          <div className="flex gap-1 mb-5 print:hidden">
            {([
              { key: 'entries', label: "Liste d'entrée", icon: <Users size={14} /> },
              { key: 'seeding', label: 'Seeding', icon: <ArrowUpDown size={14} /> },
              { key: 'bracket', label: 'Tableau', icon: <LayoutGrid size={14} /> },
              { key: 'results', label: 'Résultats', icon: <Trophy size={14} /> },
            ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-700 transition-all ${
                  activeTab === tab.key ? 'bg-primary-600 text-white shadow-sm' : 'text-navy-500 hover:bg-navy-50'
                }`}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>

          {/* KPI row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5 print:hidden">
            {[
              { label: 'Inscrits confirmés', value: confirmedCount, icon: <CheckCircle2 size={16} />, color: 'text-green-600', bg: 'bg-green-50' },
              { label: 'Total inscrits', value: totalCount, icon: <Users size={16} />, color: 'text-blue-600', bg: 'bg-blue-50' },
              { label: 'Matchs terminés', value: completedMatches, icon: <Trophy size={16} />, color: 'text-purple-600', bg: 'bg-purple-50' },
              { label: 'En cours', value: liveMatches, icon: <Play size={16} />, color: 'text-orange-600', bg: 'bg-orange-50' },
            ].map(kpi => (
              <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 p-4 flex items-center gap-3">
                <div className={`p-2 rounded-lg ${kpi.bg}`}>
                  <span className={kpi.color}>{kpi.icon}</span>
                </div>
                <div>
                  <p className="text-xl font-800 text-navy-900">{kpi.value}</p>
                  <p className="text-xs text-navy-400">{kpi.label}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Sub-tabs */}
          <div className="flex gap-1 mb-5 bg-white rounded-xl border border-navy-100 p-1 w-fit print:hidden">
            {([
              { key: 'entries', label: "Liste d'entrée", icon: <Users size={14} /> },
              { key: 'seeding', label: 'Seeding', icon: <ArrowUpDown size={14} /> },
              { key: 'bracket', label: 'Tableau', icon: <LayoutGrid size={14} /> },
              { key: 'results', label: 'Résultats', icon: <Trophy size={14} /> },
            ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-700 transition-all ${
                  activeTab === tab.key ? 'bg-primary-600 text-white shadow-sm' : 'text-navy-500 hover:bg-navy-50'
                }`}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>

          {/* ── KYORUGI CONTENT ── */}
          {discipline === 'kyorugi' && (
            <>
              {/* Category filter */}
              {(activeTab === 'entries' || activeTab === 'seeding' || activeTab === 'bracket' || activeTab === 'results') && (
                <div className="flex items-center gap-2 mb-4 print:hidden">
                  <Filter size={14} className="text-navy-400" />
                  <div className="flex gap-1.5 flex-wrap">
                    <button onClick={() => setCategoryFilter('all')} className={`px-3 py-1.5 rounded-lg text-xs font-700 border transition-all ${categoryFilter === 'all' ? 'bg-navy-700 text-white border-navy-700' : 'border-navy-200 text-navy-500 hover:bg-navy-50'}`}>Toutes</button>
                    {kyorugiCategories.map(cat => (
                      <button key={cat} onClick={() => setCategoryFilter(cat)} className={`px-3 py-1.5 rounded-lg text-xs font-700 border transition-all ${categoryFilter === cat ? 'bg-navy-700 text-white border-navy-700' : 'border-navy-200 text-navy-500 hover:bg-navy-50'}`}>{cat}</button>
                    ))}
                  </div>
                </div>
              )}

              {/* Entries tab */}
              {activeTab === 'entries' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100 flex items-center justify-between">
                    <h2 className="text-sm font-800 text-navy-800">Liste d'entrée Kyorugi</h2>
                    <span className="text-xs text-navy-400">{filteredAthletes.length} athlètes</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 border-b border-navy-100">
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Seed</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Athlète</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Club</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Catégorie</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Poids</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Grade</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {filteredAthletes.map(a => (
                          <tr key={a.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3">
                              <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 ${a.seed === 1 ? 'bg-yellow-100 text-yellow-700' : a.seed === 2 ? 'bg-gray-100 text-gray-600' : a.seed === 3 ? 'bg-orange-100 text-orange-600' : 'bg-navy-100 text-navy-600'}`}>{a.seed}</div>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-700 text-navy-800">{a.name}</p>
                              <p className="text-xs text-navy-400">{a.gender === 'H' ? 'Homme' : 'Femme'} · {a.age_category}</p>
                            </td>
                            <td className="px-4 py-3 text-navy-600">{a.club}</td>
                            <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-600">{a.category}</span></td>
                            <td className="px-4 py-3 text-navy-600">{a.weight}kg</td>
                            <td className="px-4 py-3 text-navy-600">{a.belt_grade}</td>
                            <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-600 ${regStatusConfig[a.registration_status].color}`}>{regStatusConfig[a.registration_status].label}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Seeding tab */}
              {activeTab === 'seeding' && (
                <div className="space-y-4">
                  {/* AI Suggestion Panel */}
                  <div className="bg-gradient-to-br from-violet-50 to-indigo-50 rounded-2xl border border-violet-200 overflow-hidden">
                    <div className="px-5 py-3 flex items-center justify-between border-b border-violet-200/60">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-violet-100">
                          <Sparkles size={14} className="text-violet-600" />
                        </div>
                        <div>
                          <h3 className="text-sm font-800 text-violet-900">Suggestion IA — Seeding Optimal</h3>
                          <p className="text-xs text-violet-500 mt-0.5">Basé sur les notes, confrontations passées et équilibre des catégories</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {aiSeedingResult && (
                          <button
                            onClick={() => setAiSeedingExpanded(v => !v)}
                            className="p-1.5 rounded-lg hover:bg-violet-100 transition-colors text-violet-500"
                          >
                            {aiSeedingExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        )}
                        <button
                          onClick={handleAiSeedingSuggest}
                          disabled={aiSeedingLoading}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600 text-white text-xs font-700 hover:bg-violet-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {aiSeedingLoading ? (
                            <>
                              <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                              </svg>
                              Analyse en cours…
                            </>
                          ) : (
                            <>
                              <Sparkles size={13} />
                              {aiSeedingResult ? 'Régénérer' : 'Suggérer le seeding'}
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Error state */}
                    {aiSeedingError && (
                      <div className="px-5 py-3 flex items-center gap-2 bg-red-50 border-b border-red-100">
                        <AlertCircle size={14} className="text-red-500 shrink-0" />
                        <p className="text-xs text-red-600 font-600">{aiSeedingError}</p>
                      </div>
                    )}

                    {/* AI Result */}
                    {aiSeedingResult && aiSeedingExpanded && (
                      <div className="p-5 space-y-4">
                        {/* Reasoning */}
                        <div className="bg-white/70 rounded-xl border border-violet-100 px-4 py-3">
                          <p className="text-xs font-700 text-violet-700 uppercase tracking-wide mb-1.5">Analyse IA</p>
                          <p className="text-sm text-navy-700 leading-relaxed">{aiSeedingResult.reasoning}</p>
                        </div>

                        {/* Suggested pairings */}
                        <div>
                          <p className="text-xs font-700 text-violet-700 uppercase tracking-wide mb-2">Seeding suggéré</p>
                          <div className="space-y-1.5">
                            {aiSeedingResult.pairings.map((p, i) => (
                              <div key={i} className="flex items-center gap-3 bg-white/70 rounded-xl border border-violet-100 px-3 py-2.5">
                                <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 shrink-0 ${i === 0 ? 'bg-yellow-100 text-yellow-700' : i === 1 ? 'bg-gray-100 text-gray-600' : i === 2 ? 'bg-orange-100 text-orange-600' : 'bg-violet-100 text-violet-600'}`}>
                                  {p.seed}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-700 text-navy-800 truncate">{p.name}</p>
                                  <p className="text-xs text-navy-400 truncate">{p.rationale}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Apply button */}
                        <div className="flex items-center gap-3 pt-1">
                          <button
                            onClick={handleApplyAiSeeding}
                            disabled={aiSeedingApplied}
                            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-700 transition-colors ${aiSeedingApplied ? 'bg-green-100 text-green-700 border border-green-200 cursor-default' : 'bg-violet-600 text-white hover:bg-violet-700'}`}
                          >
                            {aiSeedingApplied ? (
                              <><CheckCircle2 size={14} /> Seeding appliqué</>
                            ) : (
                              <><ArrowUpDown size={14} /> Appliquer ce seeding</>
                            )}
                          </button>
                          {aiSeedingApplied && (
                            <p className="text-xs text-green-600 font-600">✓ L'ordre de seeding a été mis à jour ci-dessous</p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Empty state */}
                    {!aiSeedingResult && !aiSeedingLoading && !aiSeedingError && (
                      <div className="px-5 py-4 text-center">
                        <p className="text-xs text-violet-500">Cliquez sur <strong>Suggérer le seeding</strong> pour obtenir une recommandation IA basée sur les données des athlètes</p>
                      </div>
                    )}
                  </div>

                  {/* Manual seeding card */}
                  <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                    <div className="px-5 py-3 border-b border-navy-100 flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-800 text-navy-800">Seeding — Glisser-Déposer</h2>
                        <p className="text-xs text-navy-400 mt-0.5">Réorganisez les têtes de série par glisser-déposer</p>
                      </div>
                      <button onClick={handleShuffle} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary-50 text-primary-700 border border-primary-200 text-xs font-700 hover:bg-primary-100 transition-colors">
                        <Shuffle size={13} /> Mélanger
                      </button>
                    </div>
                    <div className="p-4 space-y-2">
                      {filteredAthletes.map((a, idx) => (
                        <div
                          key={a.id}
                          draggable
                          onDragStart={() => handleDragStart(idx)}
                          onDragOver={e => e.preventDefault()}
                          onDrop={() => handleDrop(idx)}
                          className={`flex items-center gap-3 p-3 rounded-xl border transition-all duration-150 cursor-grab active:cursor-grabbing ${dragIdx === idx ? 'opacity-40 border-primary-300 bg-primary-50' : 'border-navy-200 bg-white hover:border-primary-200 hover:bg-primary-50/30'}`}
                        >
                          <GripVertical size={16} className="text-navy-300 shrink-0" />
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 shrink-0 ${idx === 0 ? 'bg-yellow-100 text-yellow-700' : idx === 1 ? 'bg-gray-100 text-gray-600' : idx === 2 ? 'bg-orange-100 text-orange-600' : 'bg-navy-100 text-navy-600'}`}>{idx + 1}</div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-700 text-navy-800 truncate">{a.name}</p>
                            <p className="text-xs text-navy-400 truncate">{a.club}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-600">{a.weight}kg</span>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${a.gender === 'H' ? 'bg-blue-100 text-blue-700' : 'bg-pink-100 text-pink-700'}`}>{a.gender}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Bracket tab */}
              {activeTab === 'bracket' && (
                <div>
                  {rounds.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                      <LayoutGrid size={40} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-navy-500 font-600">Aucun match généré pour cette catégorie</p>
                    </div>
                  ) : (
                    <div className="flex gap-4 overflow-x-auto pb-4">
                      {rounds.map(round => (
                        <div key={round} className="min-w-[260px] flex-shrink-0">
                          <div className="bg-navy-700 text-white text-xs font-800 px-3 py-2 rounded-t-xl text-center">{round}</div>
                          <div className="space-y-3 bg-navy-50 p-3 rounded-b-xl border border-navy-200 border-t-0">
                            {filteredMatches.filter(m => m.round_name === round).map(m => (
                              <BracketMatchCard key={m.id} match={m} onEdit={setEditingMatch} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {/* Printable bracket cards */}
                  {filteredMatches.map(m => <PrintableBracketCard key={m.id} match={m} />)}
                </div>
              )}

              {/* Results tab */}
              {activeTab === 'results' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100 flex items-center justify-between">
                    <h2 className="text-sm font-800 text-navy-800">Résultats en temps réel</h2>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      <span className="text-xs text-green-600 font-600">Live</span>
                    </div>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {filteredMatches.map(m => (
                      <div key={m.id} className="flex items-center gap-4 px-5 py-3 hover:bg-navy-50/50 transition-colors">
                        <div className="w-8 h-8 rounded-lg bg-navy-100 flex items-center justify-center text-xs font-800 text-navy-600 shrink-0">#{m.match_number}</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-700 text-navy-500 mb-0.5">{m.round_name}{m.category ? ` · ${m.category}` : ''}</p>
                          <div className="flex items-center gap-2">
                            <span className={`text-sm font-700 ${m.winner_side === 'red' ? 'text-red-600' : 'text-navy-700'}`}>{m.red_name}</span>
                            <span className="text-xs text-navy-400">vs</span>
                            <span className={`text-sm font-700 ${m.winner_side === 'blue' ? 'text-blue-600' : 'text-navy-700'}`}>{m.blue_name}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-center">
                            <span className={`text-xl font-800 ${m.winner_side === 'red' ? 'text-red-600' : 'text-navy-700'}`}>{m.red_score}</span>
                            <span className="text-navy-300 mx-1.5">—</span>
                            <span className={`text-xl font-800 ${m.winner_side === 'blue' ? 'text-blue-600' : 'text-navy-700'}`}>{m.blue_score}</span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${statusConfig[m.match_status].color}`}>{statusConfig[m.match_status].label}</span>
                          <button onClick={() => setEditingMatch(m)} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors">
                            <Edit3 size={13} className="text-navy-400" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ── POOMSAE CONTENT ── */}
          {discipline === 'poomsae' && (
            <>
              {activeTab === 'entries' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100 flex items-center justify-between">
                    <h2 className="text-sm font-800 text-navy-800">Liste d'entrée Poomsae</h2>
                    <span className="text-xs text-navy-400">{poomsaeEntries.length} participants</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 border-b border-navy-100">
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Athlète</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Club</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Catégorie</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Grade</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {poomsaeEntries.map(e => (
                          <tr key={e.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3">
                              <p className="font-700 text-navy-800">{e.name}</p>
                              <p className="text-xs text-navy-400">{e.gender === 'H' ? 'Homme' : 'Femme'} · {e.age_category}</p>
                            </td>
                            <td className="px-4 py-3 text-navy-600">{e.club}</td>
                            <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full text-xs font-600 bg-purple-100 text-purple-700">{e.category}</span></td>
                            <td className="px-4 py-3 text-navy-600">{e.belt_grade}</td>
                            <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-600 ${regStatusConfig[e.registration_status].color}`}>{regStatusConfig[e.registration_status].label}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'seeding' && (
                <div className="bg-white rounded-2xl border border-navy-100 p-6 text-center">
                  <Star size={36} className="text-purple-300 mx-auto mb-3" />
                  <p className="text-navy-600 font-600">Le seeding Poomsae est basé sur les scores finaux</p>
                  <p className="text-navy-400 text-sm mt-1">Saisissez les scores dans l'onglet Résultats pour générer le classement automatiquement</p>
                </div>
              )}

              {activeTab === 'bracket' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100">
                    <h2 className="text-sm font-800 text-navy-800">Tableau Poomsae — Classement</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 border-b border-navy-100">
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Rang</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Athlète</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Catégorie</th>
                          <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500">Note 1</th>
                          <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500">Note 2</th>
                          <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500">Note 3</th>
                          <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500">Moyenne</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {poomsaeEntries.sort((a, b) => (a.rank || 99) - (b.rank || 99)).map(e => (
                          <tr key={e.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3">
                              <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 ${e.rank === 1 ? 'bg-yellow-100 text-yellow-700' : e.rank === 2 ? 'bg-gray-100 text-gray-600' : e.rank === 3 ? 'bg-orange-100 text-orange-600' : 'bg-navy-100 text-navy-600'}`}>{e.rank}</div>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-700 text-navy-800">{e.name}</p>
                              <p className="text-xs text-navy-400">{e.club}</p>
                            </td>
                            <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full text-xs font-600 bg-purple-100 text-purple-700">{e.category}</span></td>
                            <td className="px-4 py-3 text-center text-navy-600">{e.score_1?.toFixed(1) ?? '—'}</td>
                            <td className="px-4 py-3 text-center text-navy-600">{e.score_2?.toFixed(1) ?? '—'}</td>
                            <td className="px-4 py-3 text-center text-navy-600">{e.score_3?.toFixed(1) ?? '—'}</td>
                            <td className="px-4 py-3 text-center"><span className="text-base font-800 text-purple-700">{e.final_score?.toFixed(2) ?? '—'}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'results' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100 flex items-center justify-between">
                    <h2 className="text-sm font-800 text-navy-800">Saisie des scores Poomsae</h2>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      <span className="text-xs text-green-600 font-600">Live</span>
                    </div>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {poomsaeEntries.map(e => (
                      <div key={e.id} className="px-5 py-3">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 shrink-0 ${e.rank === 1 ? 'bg-yellow-100 text-yellow-700' : e.rank === 2 ? 'bg-gray-100 text-gray-600' : e.rank === 3 ? 'bg-orange-100 text-orange-600' : 'bg-navy-100 text-navy-600'}`}>{e.rank}</div>
                            <div className="min-w-0">
                              <p className="text-sm font-700 text-navy-800 truncate">{e.name}</p>
                              <p className="text-xs text-navy-400 truncate">{e.club} · {e.category}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            {editingPoomsae === e.id ? (
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center gap-2">
                                  {['s1', 's2', 's3'].map((k, i) => (
                                    <div key={k} className="flex flex-col items-center gap-0.5">
                                      <span className="text-xs text-navy-400">J{i + 1}</span>
                                      <input
                                        type="number" step="0.1" min={0} max={10}
                                        defaultValue={e[`score_${i + 1}` as 'score_1' | 'score_2' | 'score_3'] || 0}
                                        onChange={ev => setPoomsaeScores(prev => ({ ...prev, [e.id]: { ...prev[e.id], [k]: Number(ev.target.value) } }))}
                                        className={`w-16 text-center text-sm font-700 border rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-purple-300 ${poomsaeValidationErrors[e.id]?.[`score_${i + 1}`] ? 'border-red-400' : 'border-purple-200'}`}
                                      />
                                    </div>
                                  ))}
                                  <button onClick={() => handlePoomsaeScoreSave(e.id)} className="p-1.5 rounded-lg bg-green-500 text-white hover:bg-green-600 transition-colors"><Save size={13} /></button>
                                  <button onClick={() => { setEditingPoomsae(null); setPoomsaeValidationErrors(prev => { const n = { ...prev }; delete n[e.id]; return n; }); }} className="p-1.5 rounded-lg bg-navy-100 text-navy-500 hover:bg-navy-200 transition-colors"><X size={13} /></button>
                                </div>
                                {poomsaeValidationErrors[e.id] && Object.values(poomsaeValidationErrors[e.id]).length > 0 && (
                                  <div className="text-xs text-red-600 text-right max-w-xs">
                                    {Object.values(poomsaeValidationErrors[e.id]).map((msg, idx) => (
                                      <p key={idx}>{msg}</p>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                <span className="text-lg font-800 text-purple-700">{e.final_score?.toFixed(2) ?? '—'}</span>
                                <button onClick={() => { setEditingPoomsae(e.id); setPoomsaeScores(prev => ({ ...prev, [e.id]: { s1: e.score_1 || 0, s2: e.score_2 || 0, s3: e.score_3 || 0 } })); }} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors">
                                  <Edit3 size={13} className="text-navy-400" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ── CASSE CONTENT ── */}
          {discipline === 'casse' && (
            <>
              {activeTab === 'entries' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100 flex items-center justify-between">
                    <h2 className="text-sm font-800 text-navy-800">Liste d'entrée Cassé</h2>
                    <span className="text-xs text-navy-400">{casseEntries.length} participants</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 border-b border-navy-100">
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Athlète</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Club</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Catégorie</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Technique</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Grade</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {casseEntries.map(e => (
                          <tr key={e.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3">
                              <p className="font-700 text-navy-800">{e.name}</p>
                              <p className="text-xs text-navy-400">{e.gender === 'H' ? 'Homme' : 'Femme'} · {e.age_category}</p>
                            </td>
                            <td className="px-4 py-3 text-navy-600">{e.club}</td>
                            <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full text-xs font-600 bg-amber-100 text-amber-700">{e.category}</span></td>
                            <td className="px-4 py-3 text-navy-600 text-xs">{e.technique || '—'}</td>
                            <td className="px-4 py-3 text-navy-600">{e.belt_grade}</td>
                            <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-600 ${regStatusConfig[e.registration_status].color}`}>{regStatusConfig[e.registration_status].label}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'seeding' && (
                <div className="bg-white rounded-2xl border border-navy-100 p-6 text-center">
                  <Zap size={36} className="text-amber-300 mx-auto mb-3" />
                  <p className="text-navy-600 font-600">Le seeding Cassé est basé sur les scores de performance</p>
                  <p className="text-navy-400 text-sm mt-1">Saisissez les scores dans l'onglet Résultats pour générer le classement automatiquement</p>
                </div>
              )}

              {activeTab === 'bracket' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100">
                    <h2 className="text-sm font-800 text-navy-800">Tableau Cassé — Classement</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 border-b border-navy-100">
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Rang</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Athlète</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Catégorie</th>
                          <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500">Technique</th>
                          <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500">Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {casseEntries.sort((a, b) => (a.rank || 99) - (b.rank || 99)).map(e => (
                          <tr key={e.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3">
                              <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 ${e.rank === 1 ? 'bg-yellow-100 text-yellow-700' : e.rank === 2 ? 'bg-gray-100 text-gray-600' : e.rank === 3 ? 'bg-orange-100 text-orange-600' : 'bg-navy-100 text-navy-600'}`}>{e.rank}</div>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-700 text-navy-800">{e.name}</p>
                              <p className="text-xs text-navy-400">{e.club}</p>
                            </td>
                            <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full text-xs font-600 bg-amber-100 text-amber-700">{e.category}</span></td>
                            <td className="px-4 py-3 text-navy-600 text-xs">{e.technique || '—'}</td>
                            <td className="px-4 py-3 text-center"><span className="text-base font-800 text-amber-700">{e.score?.toFixed(1) ?? '—'}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'results' && (
                <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3 border-b border-navy-100 flex items-center justify-between">
                    <h2 className="text-sm font-800 text-navy-800">Saisie des scores Cassé</h2>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      <span className="text-xs text-green-600 font-600">Live</span>
                    </div>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {casseEntries.map(e => (
                      <div key={e.id} className="px-5 py-3">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 shrink-0 ${e.rank === 1 ? 'bg-yellow-100 text-yellow-700' : e.rank === 2 ? 'bg-gray-100 text-gray-600' : e.rank === 3 ? 'bg-orange-100 text-orange-600' : 'bg-navy-100 text-navy-600'}`}>{e.rank}</div>
                            <div className="min-w-0">
                              <p className="text-sm font-700 text-navy-800 truncate">{e.name}</p>
                              <p className="text-xs text-navy-400 truncate">{e.club} · {e.category}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            {editingCasse === e.id ? (
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="Technique"
                                    defaultValue={e.technique || ''}
                                    onChange={ev => setCasseScores(prev => ({ ...prev, [e.id]: { ...prev[e.id], technique: ev.target.value } }))}
                                    className="w-36 text-sm border border-amber-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-300"
                                  />
                                  <input
                                    type="number" step="0.1" min={0} max={10}
                                    defaultValue={e.score || 0}
                                    onChange={ev => setCasseScores(prev => ({ ...prev, [e.id]: { ...prev[e.id], score: Number(ev.target.value) } }))}
                                    className={`w-20 text-center text-sm font-700 border rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-300 ${casseValidationErrors[e.id]?.score ? 'border-red-400' : 'border-amber-200'}`}
                                  />
                                  <button onClick={() => handleCasseScoreSave(e.id)} className="p-1.5 rounded-lg bg-green-500 text-white hover:bg-green-600 transition-colors"><Save size={13} /></button>
                                  <button onClick={() => { setEditingCasse(null); setCasseValidationErrors(prev => { const n = { ...prev }; delete n[e.id]; return n; }); }} className="p-1.5 rounded-lg bg-navy-100 text-navy-500 hover:bg-navy-200 transition-colors"><X size={13} /></button>
                                </div>
                                {casseValidationErrors[e.id] && Object.values(casseValidationErrors[e.id]).length > 0 && (
                                  <div className="text-xs text-red-600 text-right max-w-xs">
                                    {Object.values(casseValidationErrors[e.id]).map((msg, idx) => (
                                      <p key={idx}>{msg}</p>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                <div className="text-right">
                                  <span className="text-lg font-800 text-amber-700">{e.score?.toFixed(1) ?? '—'}</span>
                                  {e.technique && <p className="text-xs text-navy-400">{e.technique}</p>}
                                </div>
                                <button onClick={() => { setEditingCasse(e.id); setCasseScores(prev => ({ ...prev, [e.id]: { score: e.score || 0, technique: e.technique || '' } })); }} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors">
                                  <Edit3 size={13} className="text-navy-400" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Result input modal */}
      {editingMatch && (
        <ResultInputModal
          match={editingMatch}
          onSave={handleMatchSave}
          onClose={() => setEditingMatch(null)}
        />
      )}

      {/* Print styles */}
      <style jsx global>{`
        @media print {
          .print\\:hidden { display: none !important; }
          .print\\:block { display: block !important; }
          body { background: white; }
        }
      `}</style>
    </>
  );
}
