'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  RefreshCw, Trash2, CheckCircle2, Clock, ChevronDown, Play,
  Trophy, Users, Loader2, X, Edit2, Save, GitBranch, RotateCcw,
  Zap, Star, Medal, Flame,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { shuffleForDraw } from '@/lib/randomDraw';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type CasseFormat = 'round_robin' | 'knockout' | 'double_elimination';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type Gender = 'H' | 'F' | 'Mixte';
type BracketSide = 'winners' | 'losers' | 'grand_final';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface CasseAthlete {
  id: string;
  athlete_name: string;
  athlete_license: string;
  belt_grade: string;
  weight_category: string;
  board_difficulty: string;
  age_category: string;
  gender: Gender;
  club?: string;
}

interface CassePairing {
  id: string;
  competition_id: string;
  belt_grade: string;
  weight_category: string;
  board_difficulty: string;
  age_category: string;
  gender: Gender;
  format: CasseFormat;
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
  duration_minutes: number;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  notes: string;
  bracket_side?: BracketSide;
}

interface CategoryGroup {
  key: string;
  belt_grade: string;
  weight_category: string;
  board_difficulty: string;
  age_category: string;
  gender: Gender;
  athletes: CasseAthlete[];
  matches: CassePairing[];
  expanded: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TATAMIS = ['Tatami 1', 'Tatami 2', 'Tatami 3', 'Tatami 4', 'Tatami 5', 'Tatami 6'];

const FORMAT_CONFIG: Record<CasseFormat, { label: string; icon: React.ReactNode; color: string; bg: string; desc: string }> = {
  knockout: {
    label: 'Élimination Directe',
    icon: <Zap size={15} />,
    color: 'text-orange-700',
    bg: 'bg-orange-50 border-orange-200',
    desc: 'Un seul passage insuffisant = éliminé',
  },
  round_robin: {
    label: 'Round-Robin',
    icon: <RotateCcw size={15} />,
    color: 'text-blue-700',
    bg: 'bg-blue-50 border-blue-200',
    desc: 'Chaque athlète affronte tous les autres',
  },
  double_elimination: {
    label: 'Double Élimination',
    icon: <GitBranch size={15} />,
    color: 'text-purple-700',
    bg: 'bg-purple-50 border-purple-200',
    desc: 'Deux défaites pour être éliminé',
  },
};

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:     { label: 'En attente',  color: 'bg-gray-100 text-gray-600',   icon: <Clock size={12} /> },
  in_progress: { label: 'En cours',    color: 'bg-amber-100 text-amber-700', icon: <Play size={12} /> },
  completed:   { label: 'Terminé',     color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={12} /> },
  cancelled:   { label: 'Annulé',      color: 'bg-red-100 text-red-600',     icon: <X size={12} /> },
};

const BRACKET_SIDE_CONFIG: Record<BracketSide, { label: string; color: string }> = {
  winners:     { label: 'Tableau Gagnants', color: 'bg-emerald-100 text-emerald-700' },
  losers:      { label: 'Tableau Perdants', color: 'bg-rose-100 text-rose-700' },
  grand_final: { label: 'Grande Finale',    color: 'bg-yellow-100 text-yellow-700' },
};

const DIFFICULTY_LABELS: Record<string, string> = {
  niveau_1: 'Niveau 1',
  niveau_2: 'Niveau 2',
  niveau_3: 'Niveau 3',
  niveau_4: 'Niveau 4',
  niveau_5: 'Niveau 5',
};

// ─── Pairing Algorithms ───────────────────────────────────────────────────────

function makeBye(): CasseAthlete {
  return { id: 'bye', athlete_name: 'BYE', athlete_license: '', belt_grade: '', weight_category: '', board_difficulty: 'niveau_1', age_category: '', gender: 'H' };
}

function generateRoundRobin(
  athletes: CasseAthlete[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
): Omit<CassePairing, 'id'>[] {
  const matches: Omit<CassePairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  const list = [...athletes];
  if (n % 2 !== 0) list.push(makeBye());
  const total = list.length;
  const rounds = total - 1;
  let matchNum = 1;
  let slotTime = new Date(baseTime);

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < total / 2; i++) {
      const a1 = list[i];
      const a2 = list[total - 1 - i];
      const isBye = a1.id === 'bye' || a2.id === 'bye';
      const real1 = a1.id === 'bye' ? a2 : a1;
      const real2 = a2.id === 'bye' ? a1 : a2;
      matches.push({
        competition_id: competitionId,
        belt_grade: athletes[0].belt_grade,
        weight_category: athletes[0].weight_category,
        board_difficulty: athletes[0].board_difficulty,
        age_category: athletes[0].age_category,
        gender: athletes[0].gender,
        format: 'round_robin',
        round_number: r + 1,
        match_number: matchNum++,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club || '',
        athlete2_name: isBye ? 'BYE' : real2.athlete_name,
        athlete2_license: isBye ? '' : real2.athlete_license,
        athlete2_club: isBye ? '' : (real2.club || ''),
        is_bye: isBye,
        tatami,
        time_slot: slotTime.toISOString(),
        duration_minutes: durationMin,
        status: 'pending',
        winner_name: '',
        score_athlete1: '',
        score_athlete2: '',
        notes: '',
        bracket_side: undefined,
      });
      slotTime = new Date(slotTime.getTime() + (durationMin + 2) * 60000);
    }
    const last = list.pop()!;
    list.splice(1, 0, last);
  }
  return matches;
}

function generateKnockout(
  athletes: CasseAthlete[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
): Omit<CassePairing, 'id'>[] {
  const matches: Omit<CassePairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  const seeded = shuffleForDraw(athletes);
  const size = Math.pow(2, Math.ceil(Math.log2(n)));
  while (seeded.length < size) seeded.push(makeBye());

  let matchNum = 1;
  let slotTime = new Date(baseTime);
  let round = 1;
  let current = seeded;

  while (current.length > 1) {
    const next: CasseAthlete[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a1 = current[i];
      const a2 = current[i + 1] ?? makeBye();
      const isBye = a1.id === 'bye' || a2.id === 'bye';
      const real1 = a1.id === 'bye' ? a2 : a1;
      const real2 = a2.id === 'bye' ? a1 : a2;
      matches.push({
        competition_id: competitionId,
        belt_grade: athletes[0].belt_grade,
        weight_category: athletes[0].weight_category,
        board_difficulty: athletes[0].board_difficulty,
        age_category: athletes[0].age_category,
        gender: athletes[0].gender,
        format: 'knockout',
        round_number: round,
        match_number: matchNum++,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club || '',
        athlete2_name: isBye ? 'BYE' : real2.athlete_name,
        athlete2_license: isBye ? '' : real2.athlete_license,
        athlete2_club: isBye ? '' : (real2.club || ''),
        is_bye: isBye,
        tatami,
        time_slot: slotTime.toISOString(),
        duration_minutes: durationMin,
        status: isBye ? 'completed' : 'pending',
        winner_name: isBye ? real1.athlete_name : '',
        score_athlete1: '',
        score_athlete2: '',
        notes: isBye ? 'Exemption (BYE)' : '',
        bracket_side: 'winners',
      });
      slotTime = new Date(slotTime.getTime() + (durationMin + 2) * 60000);
      next.push(isBye ? real1 : { ...real1, id: `winner_${matchNum}` });
    }
    current = next;
    round++;
  }
  return matches;
}

function generateDoubleElimination(
  athletes: CasseAthlete[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
): Omit<CassePairing, 'id'>[] {
  const matches: Omit<CassePairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  const seeded = shuffleForDraw(athletes);
  const size = Math.pow(2, Math.ceil(Math.log2(n)));
  while (seeded.length < size) seeded.push(makeBye());

  let matchNum = 1;
  let slotTime = new Date(baseTime);
  const catInfo = {
    belt_grade: athletes[0].belt_grade,
    weight_category: athletes[0].weight_category,
    board_difficulty: athletes[0].board_difficulty,
    age_category: athletes[0].age_category,
    gender: athletes[0].gender,
  };

  const makeMatch = (a1: CasseAthlete, a2: CasseAthlete, round: number, side: BracketSide): Omit<CassePairing, 'id'> => {
    const isBye = a1.id === 'bye' || a2.id === 'bye';
    const real1 = a1.id === 'bye' ? a2 : a1;
    const real2 = a2.id === 'bye' ? a1 : a2;
    const m: Omit<CassePairing, 'id'> = {
      competition_id: competitionId,
      ...catInfo,
      format: 'double_elimination',
      round_number: round,
      match_number: matchNum++,
      athlete1_name: real1.athlete_name,
      athlete1_license: real1.athlete_license,
      athlete1_club: real1.club || '',
      athlete2_name: isBye ? 'BYE' : real2.athlete_name,
      athlete2_license: isBye ? '' : real2.athlete_license,
      athlete2_club: isBye ? '' : (real2.club || ''),
      is_bye: isBye,
      tatami,
      time_slot: slotTime.toISOString(),
      duration_minutes: durationMin,
      status: isBye ? 'completed' : 'pending',
      winner_name: isBye ? real1.athlete_name : '',
      score_athlete1: '',
      score_athlete2: '',
      notes: isBye ? 'Exemption (BYE)' : `${side === 'winners' ? 'Tableau Gagnants' : side === 'losers' ? 'Tableau Perdants' : 'Grande Finale'}`,
      bracket_side: side,
    };
    slotTime = new Date(slotTime.getTime() + (durationMin + 2) * 60000);
    return m;
  };

  let winnersRound1: CasseAthlete[] = [];
  let losersRound1: CasseAthlete[] = [];

  for (let i = 0; i < seeded.length; i += 2) {
    const a1 = seeded[i];
    const a2 = seeded[i + 1] ?? makeBye();
    const m = makeMatch(a1, a2, 1, 'winners');
    matches.push(m);
    const winner = m.is_bye ? (a1.id === 'bye' ? a2 : a1) : { id: `w_r1_${i}`, athlete_name: `Vainqueur M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, weight_category: catInfo.weight_category, board_difficulty: catInfo.board_difficulty, age_category: catInfo.age_category, gender: catInfo.gender };
    const loser = m.is_bye ? makeBye() : { id: `l_r1_${i}`, athlete_name: `Perdant M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, weight_category: catInfo.weight_category, board_difficulty: catInfo.board_difficulty, age_category: catInfo.age_category, gender: catInfo.gender };
    winnersRound1.push(winner);
    losersRound1.push(loser);
  }

  let winnersPool = winnersRound1;
  let wRound = 2;
  while (winnersPool.length > 1) {
    const nextWinners: CasseAthlete[] = [];
    for (let i = 0; i < winnersPool.length; i += 2) {
      const a1 = winnersPool[i];
      const a2 = winnersPool[i + 1] ?? makeBye();
      const m = makeMatch(a1, a2, wRound, 'winners');
      matches.push(m);
      nextWinners.push({ id: `w_r${wRound}_${i}`, athlete_name: `Vainqueur M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, weight_category: catInfo.weight_category, board_difficulty: catInfo.board_difficulty, age_category: catInfo.age_category, gender: catInfo.gender });
    }
    winnersPool = nextWinners;
    wRound++;
  }
  const winnersBracketWinner = winnersPool[0] ?? { id: 'tbd_w', athlete_name: 'Vainqueur Tableau W', athlete_license: '', belt_grade: catInfo.belt_grade, weight_category: catInfo.weight_category, board_difficulty: catInfo.board_difficulty, age_category: catInfo.age_category, gender: catInfo.gender };

  let losersPool = losersRound1.filter(a => a.id !== 'bye');
  let lRound = 1;
  while (losersPool.length > 1) {
    const nextLosers: CasseAthlete[] = [];
    for (let i = 0; i < losersPool.length; i += 2) {
      const a1 = losersPool[i];
      const a2 = losersPool[i + 1] ?? makeBye();
      const m = makeMatch(a1, a2, lRound, 'losers');
      matches.push(m);
      nextLosers.push({ id: `l_r${lRound}_${i}`, athlete_name: `Vainqueur M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, weight_category: catInfo.weight_category, board_difficulty: catInfo.board_difficulty, age_category: catInfo.age_category, gender: catInfo.gender });
    }
    losersPool = nextLosers;
    lRound++;
  }
  const losersBracketWinner = losersPool[0] ?? { id: 'tbd_l', athlete_name: 'Vainqueur Tableau L', athlete_license: '', belt_grade: catInfo.belt_grade, weight_category: catInfo.weight_category, board_difficulty: catInfo.board_difficulty, age_category: catInfo.age_category, gender: catInfo.gender };

  matches.push(makeMatch(winnersBracketWinner, losersBracketWinner, wRound + lRound, 'grand_final'));

  return matches;
}

// ─── Round label helper ───────────────────────────────────────────────────────

function getRoundLabel(format: CasseFormat, roundNum: number, totalRounds: number, side?: BracketSide): string {
  if (format === 'round_robin') return `Tour ${roundNum}`;
  if (format === 'double_elimination') {
    if (side === 'grand_final') return 'Grande Finale';
    if (side === 'losers') return `Tableau Perdants — Tour ${roundNum}`;
    const remaining = totalRounds - roundNum;
    if (remaining === 0) return 'Finale Tableau W';
    if (remaining === 1) return 'Demi-finale W';
    if (remaining === 2) return 'Quart de finale W';
    return `Tableau Gagnants — Tour ${roundNum}`;
  }
  const remaining = totalRounds - roundNum;
  if (remaining === 0) return 'Finale';
  if (remaining === 1) return 'Demi-finale';
  if (remaining === 2) return 'Quart de finale';
  return `Tour ${roundNum}`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CassePairingsPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'staff', 'admin']);
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [format, setFormat] = useState<CasseFormat>('knockout');
  const [filterGender, setFilterGender] = useState<string>('all');
  const [filterBelt, setFilterBelt] = useState<string>('all');
  const [filterDifficulty, setFilterDifficulty] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterSide, setFilterSide] = useState<string>('all');
  const [defaultTatami, setDefaultTatami] = useState<string>('Tatami 1');
  const [baseTimeStr, setBaseTimeStr] = useState<string>('');
  const [durationMin, setDurationMin] = useState<number>(5);
  const [categories, setCategories] = useState<CategoryGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingMatch, setEditingMatch] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<CassePairing>>({});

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

  // ── Load existing pairings ─────────────────────────────────────────────────
  const loadPairings = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    try {
      const { data: regs, error: registrationsError } = await supabase
        .from('casse_registrations')
        .select('id, athlete_name, athlete_license, belt_grade, weight_category, board_difficulty, age_category, athlete_gender, club_name')
        .eq('competition_id', selectedComp)
        .eq('registration_status', 'approved');

      const { data: pairings, error: pairingsError } = await supabase
        .from('casse_match_pairings')
        .select('*')
        .eq('competition_id', selectedComp)
        .order('belt_grade')
        .order('round_number')
        .order('match_number');
      if (registrationsError || pairingsError) {
        showToast(
          `Impossible de charger les appariements Casse : ${(registrationsError ?? pairingsError)?.message}`,
          'error',
        );
        setCategories([]);
        return;
      }

      const athletes: CasseAthlete[] = (regs || []).map((r: any) => ({
        id: r.id,
        athlete_name: r.athlete_name,
        athlete_license: r.athlete_license || '',
        belt_grade: r.belt_grade || '',
        weight_category: r.weight_category || '',
        board_difficulty: r.board_difficulty || 'niveau_1',
        age_category: r.age_category || '',
        gender: r.athlete_gender || 'H',
        club: r.club_name || '',
      }));

      const catMap = new Map<string, CategoryGroup>();
      athletes.forEach(a => {
        const key = `${a.belt_grade}|${a.weight_category}|${a.board_difficulty}|${a.age_category}|${a.gender}`;
        if (!catMap.has(key)) {
          catMap.set(key, { key, belt_grade: a.belt_grade, weight_category: a.weight_category, board_difficulty: a.board_difficulty, age_category: a.age_category, gender: a.gender, athletes: [], matches: [], expanded: true });
        }
        catMap.get(key)!.athletes.push(a);
      });

      (pairings || []).forEach((p: any) => {
        const key = `${p.belt_grade}|${p.weight_category}|${p.board_difficulty}|${p.age_category}|${p.gender}`;
        if (!catMap.has(key)) {
          catMap.set(key, { key, belt_grade: p.belt_grade, weight_category: p.weight_category, board_difficulty: p.board_difficulty || 'niveau_1', age_category: p.age_category, gender: p.gender, athletes: [], matches: [], expanded: true });
        }
        catMap.get(key)!.matches.push(p as CassePairing);
      });

      setCategories(Array.from(catMap.values()));
    } finally {
      setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => { loadPairings(); }, [loadPairings]);

  // ── Generate pairings ──────────────────────────────────────────────────────
  const handleGenerate = async () => {
    if (format === 'double_elimination') {
      showToast('La double élimination automatique n’est pas activée pour la notation Cassé.', 'error');
      return;
    }
    if (!selectedComp) { showToast('Sélectionnez une compétition', 'error'); return; }
    setGenerating(true);
    try {
      const base = baseTimeStr ? new Date(baseTimeStr) : new Date();
      const allNew: Omit<CassePairing, 'id'>[] = [];

      categories.forEach(cat => {
        if (cat.athletes.length < 2) return;
        let generated: Omit<CassePairing, 'id'>[] = [];
        if (format === 'round_robin') generated = generateRoundRobin(cat.athletes, selectedComp, defaultTatami, base, durationMin);
        else if (format === 'knockout') generated = generateKnockout(cat.athletes, selectedComp, defaultTatami, base, durationMin);
        else generated = generateDoubleElimination(cat.athletes, selectedComp, defaultTatami, base, durationMin);
        allNew.push(...generated);
      });

      if (allNew.length === 0) {
        showToast('Aucun athlète approuvé trouvé pour générer des appariements', 'error');
        return;
      }

      const insertData = allNew.map(({ bracket_side, ...rest }) => ({ ...rest, bracket_side: bracket_side ?? null }));
      const { error } = await supabase.rpc('replace_casse_match_pairings', {
        p_competition_id: selectedComp,
        p_pairings: insertData,
      });
      if (error) throw error;

      showToast(`${allNew.length} appariements Casse générés avec succès`, 'success');
      await loadPairings();
    } catch (e: any) {
      showToast(e.message || 'Erreur lors de la génération', 'error');
    } finally {
      setGenerating(false);
    }
  };

  // ── Update match status ────────────────────────────────────────────────────
  const updateStatus = async (matchId: string, status: MatchStatus) => {
    const { error } = await supabase.from('casse_match_pairings').update({ status }).eq('id', matchId);
    if (error) { showToast('Erreur mise à jour statut', 'error'); return; }
    setCategories(prev => prev.map(cat => ({ ...cat, matches: cat.matches.map(m => m.id === matchId ? { ...m, status } : m) })));
  };

  // ── Save edit ──────────────────────────────────────────────────────────────
  const saveEdit = async (matchId: string) => {
    setSaving(true);
    try {
      const { error } = await supabase.from('casse_match_pairings').update(editValues).eq('id', matchId);
      if (error) throw error;
      setCategories(prev => prev.map(cat => ({ ...cat, matches: cat.matches.map(m => m.id === matchId ? { ...m, ...editValues } : m) })));
      setEditingMatch(null);
      setEditValues({});
      showToast('Appariement mis à jour', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Delete all ─────────────────────────────────────────────────────────────
  const deleteAll = async () => {
    if (!selectedComp) return;
    if (!confirm('Supprimer tous les appariements Casse de cette compétition ?')) return;
    await supabase.from('casse_match_pairings').delete().eq('competition_id', selectedComp);
    showToast('Appariements supprimés', 'success');
    await loadPairings();
  };

  const toggleCat = (key: string) => {
    setCategories(prev => prev.map(c => c.key === key ? { ...c, expanded: !c.expanded } : c));
  };

  // ── Derived data ───────────────────────────────────────────────────────────
  const allMatches = categories.flatMap(c => c.matches);
  const kpis = {
    total: allMatches.length,
    pending: allMatches.filter(m => m.status === 'pending').length,
    inProgress: allMatches.filter(m => m.status === 'in_progress').length,
    completed: allMatches.filter(m => m.status === 'completed').length,
  };
  const totalAthletes = categories.reduce((s, c) => s + c.athletes.length, 0);

  const filteredCats = categories.filter(cat => {
    if (filterGender !== 'all' && cat.gender !== filterGender) return false;
    if (filterBelt !== 'all' && cat.belt_grade !== filterBelt) return false;
    if (filterDifficulty !== 'all' && cat.board_difficulty !== filterDifficulty) return false;
    return true;
  });

  const uniqueBelts = Array.from(new Set(categories.map(c => c.belt_grade))).filter(Boolean);
  const uniqueDifficulties = Array.from(new Set(categories.map(c => c.board_difficulty))).filter(Boolean);
  const currentFormat = FORMAT_CONFIG[format];

  if (guardLoading || !isAuthorized) {
    return <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-navy-500">Vérification des accès…</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="bg-gradient-to-r from-[#1a0a2e] to-[#3d1a6e] text-white px-4 py-6 md:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2 bg-white/10 rounded-xl">
              <Flame size={22} className="text-orange-300" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold leading-tight">
                Appariements Casse
              </h1>
              <p className="text-white/60 text-sm mt-0.5">
                Round-Robin · Élimination Directe · Double Élimination — Classements par ceinture, poids & difficulté
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 space-y-6">

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Passages', value: kpis.total, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'En attente', value: kpis.pending, color: 'text-gray-600', bg: 'bg-gray-50' },
            { label: 'En cours', value: kpis.inProgress, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Terminés', value: kpis.completed, color: 'text-green-600', bg: 'bg-green-50' },
          ].map(k => (
            <div key={k.label} className={`${k.bg} rounded-2xl p-4 border border-white shadow-sm`}>
              <p className="text-xs text-gray-500 font-medium">{k.label}</p>
              <p className={`text-2xl font-bold mt-1 ${k.color}`}>{k.value}</p>
            </div>
          ))}
        </div>

        {/* ── Config Panel ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-5">
          <h2 className="font-semibold text-gray-800 text-sm">Configuration des Appariements</h2>

          {/* Competition selector */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Compétition</label>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Tatami par défaut</label>
              <select
                value={defaultTatami}
                onChange={e => setDefaultTatami(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              >
                {TATAMIS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Heure de début</label>
              <input
                type="datetime-local"
                value={baseTimeStr}
                onChange={e => setBaseTimeStr(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Durée par passage (min)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={durationMin}
                onChange={e => setDurationMin(Number(e.target.value))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              />
            </div>
          </div>

          {/* Format selector */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-2">Format de compétition</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(Object.entries(FORMAT_CONFIG) as [CasseFormat, typeof FORMAT_CONFIG[CasseFormat]][])
                .filter(([key]) => key !== 'double_elimination')
                .map(([key, cfg]) => (
                <button
                  key={key}
                  onClick={() => setFormat(key)}
                  className={`flex items-start gap-3 p-3 rounded-xl border-2 text-left transition-all ${
                    format === key ? `${cfg.bg} border-current ${cfg.color}` : 'border-gray-200 hover:border-gray-300 text-gray-600'
                  }`}
                >
                  <span className={`mt-0.5 ${format === key ? cfg.color : 'text-gray-400'}`}>{cfg.icon}</span>
                  <div>
                    <p className="text-xs font-semibold leading-tight">{cfg.label}</p>
                    <p className="text-xs text-gray-500 mt-0.5 leading-tight">{cfg.desc}</p>
                  </div>
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-amber-700">
              La progression automatique par double élimination n’est pas disponible pour les passages individuels Cassé.
            </p>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              onClick={handleGenerate}
              disabled={generating || !selectedComp}
              className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors"
            >
              {generating ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Générer les appariements
            </button>
            <button
              onClick={loadPairings}
              disabled={loading || !selectedComp}
              className="flex items-center gap-2 border border-gray-200 hover:bg-gray-50 disabled:opacity-50 text-gray-700 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Actualiser
            </button>
            <button
              onClick={deleteAll}
              disabled={!selectedComp || allMatches.length === 0}
              className="flex items-center gap-2 border border-red-200 hover:bg-red-50 disabled:opacity-50 text-red-600 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
            >
              <Trash2 size={15} />
              Tout supprimer
            </button>
          </div>
        </div>

        {/* ── Filters ── */}
        {categories.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
            <div className="flex flex-wrap gap-3 items-center">
              <span className="text-xs font-medium text-gray-500">Filtres :</span>
              <select
                value={filterGender}
                onChange={e => setFilterGender(e.target.value)}
                className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400"
              >
                <option value="all">Tous genres</option>
                <option value="H">Hommes</option>
                <option value="F">Femmes</option>
                <option value="Mixte">Mixte</option>
              </select>
              {uniqueBelts.length > 0 && (
                <select
                  value={filterBelt}
                  onChange={e => setFilterBelt(e.target.value)}
                  className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400"
                >
                  <option value="all">Toutes ceintures</option>
                  {uniqueBelts.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              )}
              {uniqueDifficulties.length > 0 && (
                <select
                  value={filterDifficulty}
                  onChange={e => setFilterDifficulty(e.target.value)}
                  className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400"
                >
                  <option value="all">Toutes difficultés</option>
                  {uniqueDifficulties.map(d => <option key={d} value={d}>{DIFFICULTY_LABELS[d] || d}</option>)}
                </select>
              )}
              {format === 'double_elimination' && (
                <select
                  value={filterSide}
                  onChange={e => setFilterSide(e.target.value)}
                  className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400"
                >
                  <option value="all">Tous tableaux</option>
                  <option value="winners">Tableau Gagnants</option>
                  <option value="losers">Tableau Perdants</option>
                  <option value="grand_final">Grande Finale</option>
                </select>
              )}
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400"
              >
                <option value="all">Tous statuts</option>
                <option value="pending">En attente</option>
                <option value="in_progress">En cours</option>
                <option value="completed">Terminés</option>
              </select>
              <span className="ml-auto text-xs text-gray-400">
                {totalAthletes} athlètes · {filteredCats.length} catégorie{filteredCats.length !== 1 ? 's' : ''}
              </span>
            </div>
          </div>
        )}

        {/* ── Empty state ── */}
        {!selectedComp && (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center">
            <Flame size={36} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">Sélectionnez une compétition pour commencer</p>
            <p className="text-gray-400 text-sm mt-1">Les appariements Casse seront générés par catégorie</p>
          </div>
        )}

        {selectedComp && loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={28} className="animate-spin text-purple-500" />
          </div>
        )}

        {/* ── Category Groups ── */}
        {!loading && filteredCats.map(cat => {
          const catMatches = cat.matches.filter(m => {
            if (filterStatus !== 'all' && m.status !== filterStatus) return false;
            if (filterSide !== 'all' && m.bracket_side !== filterSide) return false;
            return true;
          });

          const rounds = Array.from(new Set(catMatches.map(m => m.round_number))).sort((a, b) => a - b);
          const maxRound = Math.max(...catMatches.map(m => m.round_number), 0);

          return (
            <div key={cat.key} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
              {/* Category header */}
              <button
                onClick={() => toggleCat(cat.key)}
                className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Star size={14} className="text-purple-500" />
                    <span className="font-semibold text-gray-800 text-sm">{cat.belt_grade || '—'}</span>
                  </div>
                  {cat.weight_category && (
                    <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-medium">{cat.weight_category}</span>
                  )}
                  {cat.board_difficulty && (
                    <span className="text-xs bg-orange-50 text-orange-700 px-2 py-0.5 rounded-full font-medium">
                      {DIFFICULTY_LABELS[cat.board_difficulty] || cat.board_difficulty}
                    </span>
                  )}
                  {cat.age_category && (
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{cat.age_category}</span>
                  )}
                  <span className="text-xs bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full font-medium">{cat.gender}</span>
                  <span className="text-xs text-gray-400 flex items-center gap-1">
                    <Users size={11} /> {cat.athletes.length} athlètes
                  </span>
                  <span className="text-xs text-gray-400 flex items-center gap-1">
                    <Trophy size={11} /> {catMatches.length} passages
                  </span>
                </div>
                <ChevronDown size={16} className={`text-gray-400 transition-transform ${cat.expanded ? 'rotate-180' : ''}`} />
              </button>

              {cat.expanded && (
                <div className="border-t border-gray-100 px-5 py-4 space-y-5">
                  {catMatches.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-4">
                      {cat.athletes.length < 2
                        ? `Minimum 2 athlètes requis (${cat.athletes.length} inscrit${cat.athletes.length !== 1 ? 's' : ''})`
                        : 'Aucun appariement généré — cliquez sur "Générer"'}
                    </p>
                  ) : (
                    rounds.map(roundNum => {
                      const roundMatches = catMatches.filter(m => m.round_number === roundNum);
                      const firstMatch = roundMatches[0];
                      const side = firstMatch?.bracket_side;
                      const roundLabel = getRoundLabel(firstMatch?.format || format, roundNum, maxRound, side);

                      return (
                        <div key={roundNum}>
                          <div className="flex items-center gap-2 mb-3">
                            <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">{roundLabel}</span>
                            {side && BRACKET_SIDE_CONFIG[side] && (
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${BRACKET_SIDE_CONFIG[side].color}`}>
                                {BRACKET_SIDE_CONFIG[side].label}
                              </span>
                            )}
                            <div className="flex-1 h-px bg-gray-100" />
                          </div>

                          <div className="space-y-2">
                            {roundMatches.map(match => (
                              <div
                                key={match.id}
                                className={`rounded-xl border p-3 transition-colors ${
                                  match.status === 'completed' ? 'bg-green-50/50 border-green-100' :
                                  match.status === 'in_progress'? 'bg-amber-50/50 border-amber-100' : match.is_bye ?'bg-gray-50 border-gray-100': 'bg-white border-gray-200'
                                }`}
                              >
                                {editingMatch === match.id ? (
                                  /* ── Edit mode ── */
                                  <div className="space-y-3">
                                    <div className="grid grid-cols-2 gap-3">
                                      <div>
                                        <label className="text-xs text-gray-500 mb-1 block">Score Athlète 1</label>
                                        <input
                                          value={editValues.score_athlete1 ?? match.score_athlete1}
                                          onChange={e => setEditValues(v => ({ ...v, score_athlete1: e.target.value }))}
                                          className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
                                          placeholder="ex: 8.5"
                                        />
                                      </div>
                                      <div>
                                        <label className="text-xs text-gray-500 mb-1 block">Score Athlète 2</label>
                                        <input
                                          value={editValues.score_athlete2 ?? match.score_athlete2}
                                          onChange={e => setEditValues(v => ({ ...v, score_athlete2: e.target.value }))}
                                          className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
                                          placeholder="ex: 7.8"
                                        />
                                      </div>
                                    </div>
                                    <div>
                                      <label className="text-xs text-gray-500 mb-1 block">Vainqueur</label>
                                      <select
                                        value={editValues.winner_name ?? match.winner_name}
                                        onChange={e => setEditValues(v => ({ ...v, winner_name: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
                                      >
                                        <option value="">— Sélectionner —</option>
                                        <option value={match.athlete1_name}>{match.athlete1_name}</option>
                                        {!match.is_bye && <option value={match.athlete2_name}>{match.athlete2_name}</option>}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="text-xs text-gray-500 mb-1 block">Tatami</label>
                                      <select
                                        value={editValues.tatami ?? match.tatami}
                                        onChange={e => setEditValues(v => ({ ...v, tatami: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
                                      >
                                        {TATAMIS.map(t => <option key={t} value={t}>{t}</option>)}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="text-xs text-gray-500 mb-1 block">Notes</label>
                                      <input
                                        value={editValues.notes ?? match.notes}
                                        onChange={e => setEditValues(v => ({ ...v, notes: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
                                        placeholder="Notes optionnelles"
                                      />
                                    </div>
                                    <div className="flex gap-2">
                                      <button
                                        onClick={() => saveEdit(match.id)}
                                        disabled={saving}
                                        className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-medium"
                                      >
                                        {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                                        Enregistrer
                                      </button>
                                      <button
                                        onClick={() => { setEditingMatch(null); setEditValues({}); }}
                                        className="flex items-center gap-1.5 border border-gray-200 text-gray-600 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-gray-50"
                                      >
                                        <X size={12} /> Annuler
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  /* ── View mode ── */
                                  <div className="flex items-center gap-3">
                                    <span className="text-xs font-mono text-gray-400 w-6 shrink-0">#{match.match_number}</span>

                                    {/* Athletes */}
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`text-sm font-medium truncate ${match.winner_name === match.athlete1_name ? 'text-green-700' : 'text-gray-800'}`}>
                                          {match.athlete1_name}
                                          {match.athlete1_club && <span className="text-xs text-gray-400 ml-1">({match.athlete1_club})</span>}
                                        </span>
                                        <span className="text-xs text-gray-400 font-medium">vs</span>
                                        <span className={`text-sm font-medium truncate ${match.is_bye ? 'text-gray-400 italic' : match.winner_name === match.athlete2_name ? 'text-green-700' : 'text-gray-800'}`}>
                                          {match.athlete2_name}
                                          {!match.is_bye && match.athlete2_club && <span className="text-xs text-gray-400 ml-1">({match.athlete2_club})</span>}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                                        {match.score_athlete1 && (
                                          <span className="text-xs text-gray-500">{match.score_athlete1} — {match.score_athlete2}</span>
                                        )}
                                        {match.winner_name && (
                                          <span className="text-xs text-green-700 font-medium flex items-center gap-1">
                                            <Medal size={10} /> {match.winner_name}
                                          </span>
                                        )}
                                        <span className="text-xs text-gray-400">{match.tatami}</span>
                                        {match.notes && <span className="text-xs text-gray-400 italic truncate max-w-[120px]">{match.notes}</span>}
                                      </div>
                                    </div>

                                    {/* Status & actions */}
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_CONFIG[match.status].color}`}>
                                        {STATUS_CONFIG[match.status].icon}
                                        {STATUS_CONFIG[match.status].label}
                                      </span>
                                      {!match.is_bye && (
                                        <select
                                          value={match.status}
                                          onChange={e => updateStatus(match.id, e.target.value as MatchStatus)}
                                          className="text-xs border border-gray-200 rounded-lg px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-purple-400 bg-white"
                                        >
                                          <option value="pending">En attente</option>
                                          <option value="in_progress">En cours</option>
                                          <option value="completed">Terminé</option>
                                          <option value="cancelled">Annulé</option>
                                        </select>
                                      )}
                                      {!match.is_bye && (
                                        <button
                                          onClick={() => { setEditingMatch(match.id); setEditValues({}); }}
                                          className="p-1.5 text-gray-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
                                        >
                                          <Edit2 size={13} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}

        {!loading && selectedComp && categories.length === 0 && (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center">
            <Users size={36} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">Aucun athlète approuvé trouvé</p>
            <p className="text-gray-400 text-sm mt-1">Approuvez des inscriptions Casse pour cette compétition</p>
          </div>
        )}
      </div>
    </div>
  );
}
