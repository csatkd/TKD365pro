'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  RefreshCw, Trash2, CheckCircle2, Clock, ChevronDown, Play,
  Trophy, Users, Loader2, X, Edit2, Save, GitBranch, RotateCcw,
  Zap, Star, Medal, Wind,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { shuffleForDraw } from '@/lib/randomDraw';

// ─── Types ────────────────────────────────────────────────────────────────────

type PoomsaeFormat = 'round_robin' | 'knockout' | 'double_elimination';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type Gender = 'H' | 'F' | 'Mixte';
type BracketSide = 'winners' | 'losers' | 'grand_final';
type PerformanceType = 'solo' | 'paire' | 'equipe';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface PoomsaeAthlete {
  id: string;
  athlete_name: string;
  athlete_license: string;
  belt_grade: string;
  age_category: string;
  gender: Gender;
  performance_type: PerformanceType;
  club?: string;
}

interface PoomsaePairing {
  id: string;
  competition_id: string;
  belt_grade: string;
  age_category: string;
  gender: Gender;
  performance_type: PerformanceType;
  format: PoomsaeFormat;
  round_number: number;
  match_number: number;
  athlete1_registration_id: string | null;
  athlete1_name: string;
  athlete1_license: string;
  athlete1_club: string;
  athlete2_registration_id: string | null;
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
  age_category: string;
  gender: Gender;
  performance_type: PerformanceType;
  athletes: PoomsaeAthlete[];
  matches: PoomsaePairing[];
  expanded: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TATAMIS = ['Tatami 1', 'Tatami 2', 'Tatami 3', 'Tatami 4', 'Tatami 5', 'Tatami 6'];

const FORMAT_CONFIG: Record<PoomsaeFormat, { label: string; icon: React.ReactNode; color: string; bg: string; desc: string }> = {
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

const PERF_TYPE_CONFIG: Record<PerformanceType, { label: string; color: string }> = {
  solo:   { label: 'Solo',   color: 'bg-sky-100 text-sky-700' },
  paire:  { label: 'Paire',  color: 'bg-violet-100 text-violet-700' },
  equipe: { label: 'Équipe', color: 'bg-teal-100 text-teal-700' },
};

// ─── Pairing Algorithms ───────────────────────────────────────────────────────

function makeBye(): PoomsaeAthlete {
  return { id: 'bye', athlete_name: 'BYE', athlete_license: '', belt_grade: '', age_category: '', gender: 'H', performance_type: 'solo' };
}

function generateRoundRobin(
  athletes: PoomsaeAthlete[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
): Omit<PoomsaePairing, 'id'>[] {
  const matches: Omit<PoomsaePairing, 'id'>[] = [];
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
        age_category: athletes[0].age_category,
        gender: athletes[0].gender,
        performance_type: athletes[0].performance_type,
        format: 'round_robin',
        round_number: r + 1,
        match_number: matchNum++,
        athlete1_registration_id: real1.id === 'bye' ? null : real1.id,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club || '',
        athlete2_registration_id: isBye ? null : real2.id,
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
  athletes: PoomsaeAthlete[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
): Omit<PoomsaePairing, 'id'>[] {
  const matches: Omit<PoomsaePairing, 'id'>[] = [];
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
    const next: PoomsaeAthlete[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a1 = current[i];
      const a2 = current[i + 1] ?? makeBye();
      const isBye = a1.id === 'bye' || a2.id === 'bye';
      const real1 = a1.id === 'bye' ? a2 : a1;
      const real2 = a2.id === 'bye' ? a1 : a2;
      matches.push({
        competition_id: competitionId,
        belt_grade: athletes[0].belt_grade,
        age_category: athletes[0].age_category,
        gender: athletes[0].gender,
        performance_type: athletes[0].performance_type,
        format: 'knockout',
        round_number: round,
        match_number: matchNum++,
        athlete1_registration_id: athletes.some(athlete => athlete.id === real1.id) ? real1.id : null,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club || '',
        athlete2_registration_id: isBye || !athletes.some(athlete => athlete.id === real2.id) ? null : real2.id,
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
  athletes: PoomsaeAthlete[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
): Omit<PoomsaePairing, 'id'>[] {
  const matches: Omit<PoomsaePairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  const seeded = shuffleForDraw(athletes);
  const size = Math.pow(2, Math.ceil(Math.log2(n)));
  while (seeded.length < size) seeded.push(makeBye());

  let matchNum = 1;
  let slotTime = new Date(baseTime);
  const catInfo = {
    belt_grade: athletes[0].belt_grade,
    age_category: athletes[0].age_category,
    gender: athletes[0].gender,
    performance_type: athletes[0].performance_type,
  };

  const makeMatch = (a1: PoomsaeAthlete, a2: PoomsaeAthlete, round: number, side: BracketSide): Omit<PoomsaePairing, 'id'> => {
    const isBye = a1.id === 'bye' || a2.id === 'bye';
    const real1 = a1.id === 'bye' ? a2 : a1;
    const real2 = a2.id === 'bye' ? a1 : a2;
    const m: Omit<PoomsaePairing, 'id'> = {
      competition_id: competitionId,
      ...catInfo,
      format: 'double_elimination',
      round_number: round,
      match_number: matchNum++,
      athlete1_registration_id: athletes.some(athlete => athlete.id === real1.id) ? real1.id : null,
      athlete1_name: real1.athlete_name,
      athlete1_license: real1.athlete_license,
      athlete1_club: real1.club || '',
      athlete2_registration_id: isBye || !athletes.some(athlete => athlete.id === real2.id) ? null : real2.id,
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

  let winnersRound1: PoomsaeAthlete[] = [];
  let losersRound1: PoomsaeAthlete[] = [];

  for (let i = 0; i < seeded.length; i += 2) {
    const a1 = seeded[i];
    const a2 = seeded[i + 1] ?? makeBye();
    const m = makeMatch(a1, a2, 1, 'winners');
    matches.push(m);
    const winner = m.is_bye ? (a1.id === 'bye' ? a2 : a1) : { id: `w_r1_${i}`, athlete_name: `Vainqueur M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, age_category: catInfo.age_category, gender: catInfo.gender, performance_type: catInfo.performance_type };
    const loser = m.is_bye ? makeBye() : { id: `l_r1_${i}`, athlete_name: `Perdant M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, age_category: catInfo.age_category, gender: catInfo.gender, performance_type: catInfo.performance_type };
    winnersRound1.push(winner);
    losersRound1.push(loser);
  }

  let winnersPool = winnersRound1;
  let wRound = 2;
  while (winnersPool.length > 1) {
    const nextWinners: PoomsaeAthlete[] = [];
    for (let i = 0; i < winnersPool.length; i += 2) {
      const a1 = winnersPool[i];
      const a2 = winnersPool[i + 1] ?? makeBye();
      const m = makeMatch(a1, a2, wRound, 'winners');
      matches.push(m);
      nextWinners.push({ id: `w_r${wRound}_${i}`, athlete_name: `Vainqueur M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, age_category: catInfo.age_category, gender: catInfo.gender, performance_type: catInfo.performance_type });
    }
    winnersPool = nextWinners;
    wRound++;
  }
  const winnersBracketWinner = winnersPool[0] ?? { id: 'tbd_w', athlete_name: 'Vainqueur Tableau W', athlete_license: '', belt_grade: catInfo.belt_grade, age_category: catInfo.age_category, gender: catInfo.gender, performance_type: catInfo.performance_type };

  let losersPool = losersRound1.filter(a => a.id !== 'bye');
  let lRound = 1;
  while (losersPool.length > 1) {
    const nextLosers: PoomsaeAthlete[] = [];
    for (let i = 0; i < losersPool.length; i += 2) {
      const a1 = losersPool[i];
      const a2 = losersPool[i + 1] ?? makeBye();
      const m = makeMatch(a1, a2, lRound, 'losers');
      matches.push(m);
      nextLosers.push({ id: `l_r${lRound}_${i}`, athlete_name: `Vainqueur M${m.match_number}`, athlete_license: '', belt_grade: catInfo.belt_grade, age_category: catInfo.age_category, gender: catInfo.gender, performance_type: catInfo.performance_type });
    }
    losersPool = nextLosers;
    lRound++;
  }
  const losersBracketWinner = losersPool[0] ?? { id: 'tbd_l', athlete_name: 'Vainqueur Tableau L', athlete_license: '', belt_grade: catInfo.belt_grade, age_category: catInfo.age_category, gender: catInfo.gender, performance_type: catInfo.performance_type };

  matches.push(makeMatch(winnersBracketWinner, losersBracketWinner, wRound + lRound, 'grand_final'));

  return matches;
}

// ─── Round label helper ───────────────────────────────────────────────────────

function getRoundLabel(format: PoomsaeFormat, roundNum: number, totalRounds: number, side?: BracketSide): string {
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

export default function PoomsaePairingsPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [format, setFormat] = useState<PoomsaeFormat>('knockout');
  const [filterGender, setFilterGender] = useState<string>('all');
  const [filterBelt, setFilterBelt] = useState<string>('all');
  const [filterPerfType, setFilterPerfType] = useState<string>('all');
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
  const [editValues, setEditValues] = useState<Partial<PoomsaePairing>>({});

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
      const { data: regs } = await supabase
        .from('poomsae_registrations')
        .select('id, registrant_type, athlete_name, athlete_license, pair_partner_name, pair_partner_license, team_name, belt_grade, age_category, athlete_gender, club_name')
        .eq('competition_id', selectedComp)
        .eq('registration_status', 'approved');

      const { data: pairings } = await supabase
        .from('poomsae_match_pairings')
        .select('*')
        .eq('competition_id', selectedComp)
        .order('belt_grade')
        .order('round_number')
        .order('match_number');

      const athletes: PoomsaeAthlete[] = (regs || []).map((r: any) => ({
        id: r.id,
        athlete_name: r.registrant_type === 'team'
          ? r.team_name || r.athlete_name
          : r.registrant_type === 'pair'
            ? [r.athlete_name, r.pair_partner_name].filter(Boolean).join(' / ')
            : r.athlete_name,
        athlete_license: r.registrant_type === 'pair'
          ? [r.athlete_license, r.pair_partner_license].filter(Boolean).join(' / ')
          : r.athlete_license || '',
        belt_grade: r.belt_grade || '',
        age_category: r.age_category || '',
        gender: r.athlete_gender || 'H',
        performance_type: r.registrant_type === 'pair' ? 'paire' : r.registrant_type === 'team' ? 'equipe' : 'solo',
        club: r.club_name || '',
      }));

      const catMap = new Map<string, CategoryGroup>();
      athletes.forEach(a => {
        const key = `${a.belt_grade}|${a.age_category}|${a.gender}|${a.performance_type}`;
        if (!catMap.has(key)) {
          catMap.set(key, { key, belt_grade: a.belt_grade, age_category: a.age_category, gender: a.gender, performance_type: a.performance_type, athletes: [], matches: [], expanded: true });
        }
        catMap.get(key)!.athletes.push(a);
      });

      (pairings || []).forEach((p: any) => {
        const key = `${p.belt_grade}|${p.age_category}|${p.gender}|${p.performance_type}`;
        if (!catMap.has(key)) {
          catMap.set(key, { key, belt_grade: p.belt_grade, age_category: p.age_category, gender: p.gender, performance_type: p.performance_type || 'solo', athletes: [], matches: [], expanded: true });
        }
        catMap.get(key)!.matches.push(p as PoomsaePairing);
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
      showToast('La double élimination automatique n’est pas activée pour la notation Poomsae.', 'error');
      return;
    }
    if (!selectedComp) { showToast('Sélectionnez une compétition', 'error'); return; }
    setGenerating(true);
    try {
      const base = baseTimeStr ? new Date(baseTimeStr) : new Date();
      const allNew: Omit<PoomsaePairing, 'id'>[] = [];

      categories.forEach(cat => {
        if (cat.athletes.length === 0) return;
        if (cat.athletes.length === 1) {
          const athlete = cat.athletes[0];
          const soloTime = new Date(base.getTime() + allNew.length * (durationMin + 2) * 60000);
          allNew.push({
            competition_id: selectedComp,
            belt_grade: cat.belt_grade,
            age_category: cat.age_category,
            gender: cat.gender,
            performance_type: cat.performance_type,
            format: 'round_robin',
            round_number: 1,
            match_number: allNew.length + 1,
            athlete1_registration_id: athlete.id,
            athlete1_name: athlete.athlete_name,
            athlete1_license: athlete.athlete_license,
            athlete1_club: athlete.club || '',
            athlete2_registration_id: null,
            athlete2_name: 'Passage individuel',
            athlete2_license: '',
            athlete2_club: '',
            is_bye: true,
            tatami: defaultTatami,
            time_slot: soloTime.toISOString(),
            duration_minutes: durationMin,
            status: 'pending',
            winner_name: '',
            score_athlete1: '',
            score_athlete2: '',
            notes: 'Passage individuel sans adversaire',
          });
          return;
        }
        let generated: Omit<PoomsaePairing, 'id'>[] = [];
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
      const { error } = await supabase.rpc('replace_poomsae_match_pairings', {
        p_competition_id: selectedComp,
        p_pairings: insertData,
      });
      if (error) throw error;

      showToast(`${allNew.length} appariements Poomsae générés avec succès`, 'success');
      await loadPairings();
    } catch (e: any) {
      showToast(e.message || 'Erreur lors de la génération', 'error');
    } finally {
      setGenerating(false);
    }
  };

  // ── Update match status ────────────────────────────────────────────────────
  const updateStatus = async (matchId: string, status: MatchStatus) => {
    const { error } = await supabase.from('poomsae_match_pairings').update({ status }).eq('id', matchId);
    if (error) { showToast('Erreur mise à jour statut', 'error'); return; }
    setCategories(prev => prev.map(cat => ({ ...cat, matches: cat.matches.map(m => m.id === matchId ? { ...m, status } : m) })));
  };

  // ── Save edit ──────────────────────────────────────────────────────────────
  const saveEdit = async (matchId: string) => {
    setSaving(true);
    try {
      const { error } = await supabase.from('poomsae_match_pairings').update(editValues).eq('id', matchId);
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
    if (!confirm('Supprimer tous les appariements Poomsae de cette compétition ?')) return;
    const { error } = await supabase.rpc('replace_poomsae_match_pairings', {
      p_competition_id: selectedComp,
      p_pairings: [],
    });
    if (error) {
      showToast(error.message || 'Impossible de supprimer les appariements', 'error');
      return;
    }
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
    if (filterPerfType !== 'all' && cat.performance_type !== filterPerfType) return false;
    return true;
  });

  const uniqueBelts = Array.from(new Set(categories.map(c => c.belt_grade))).filter(Boolean);
  const currentFormat = FORMAT_CONFIG[format];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="bg-gradient-to-r from-[#0d1f3c] to-[#1e3a6e] text-white px-4 py-6 md:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2 bg-white/10 rounded-xl">
              <Wind size={22} className="text-sky-300" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold leading-tight">
                Appariements Poomsae
              </h1>
              <p className="text-white/60 text-sm mt-0.5">
                Round-Robin · Élimination Directe · Double Élimination — Classements par ceinture & performances solo
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 space-y-6">

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Passages', value: kpis.total, color: 'text-sky-600', bg: 'bg-sky-50' },
            { label: 'En attente', value: kpis.pending, color: 'text-gray-600', bg: 'bg-gray-50' },
            { label: 'En cours', value: kpis.inProgress, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Terminés', value: kpis.completed, color: 'text-green-600', bg: 'bg-green-50' },
          ].map(k => (
            <div key={k.label} className={`${k.bg} rounded-2xl p-4 border border-white shadow-sm`}>
              <p className="text-xs text-gray-500 font-medium">{k.label}</p>
              <p className={`text-3xl font-bold mt-1 ${k.color}`}>{k.value}</p>
            </div>
          ))}
        </div>

        {/* ── Config Panel ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-5">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Configuration</h2>

          {/* Competition selector */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Compétition</label>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.date_start ? ` (${c.date_start.slice(0, 10)})` : ''}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Tatami par défaut</label>
              <select
                value={defaultTatami}
                onChange={e => setDefaultTatami(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                {TATAMIS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {/* Format selector */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-2">Format de bracket</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(Object.keys(FORMAT_CONFIG) as PoomsaeFormat[])
                .filter(f => f !== 'double_elimination')
                .map(f => {
                const cfg = FORMAT_CONFIG[f];
                const active = format === f;
                return (
                  <button
                    key={f}
                    onClick={() => setFormat(f)}
                    className={`flex items-start gap-3 p-3 rounded-xl border-2 text-left transition-all ${active ? `${cfg.bg} border-current ${cfg.color}` : 'border-gray-200 hover:border-gray-300 bg-white text-gray-600'}`}
                  >
                    <span className={`mt-0.5 ${active ? cfg.color : 'text-gray-400'}`}>{cfg.icon}</span>
                    <div>
                      <p className="text-sm font-semibold leading-tight">{cfg.label}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{cfg.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-amber-700">
              La progression automatique par double élimination n’est pas disponible pour les passages individuels Poomsae.
            </p>
          </div>

          {/* Time & duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Heure de début</label>
              <input
                type="datetime-local"
                value={baseTimeStr}
                onChange={e => setBaseTimeStr(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Durée par passage (min)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={durationMin}
                onChange={e => setDurationMin(Number(e.target.value))}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-3 pt-1">
            <a
              href="/poomsae-judge-assignments"
              className="flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Users size={16} />
              Affecter les juges
            </a>
            <button
              onClick={handleGenerate}
              disabled={generating || !selectedComp}
              className="flex items-center gap-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors"
            >
              {generating ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Générer les appariements
            </button>
            <button
              onClick={deleteAll}
              disabled={!selectedComp || allMatches.length === 0}
              className="flex items-center gap-2 border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-40 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
            >
              <Trash2 size={15} />
              Supprimer tout
            </button>
            <button
              onClick={loadPairings}
              disabled={loading || !selectedComp}
              className="flex items-center gap-2 border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Filters ── */}
        {categories.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
            <div className="flex flex-wrap gap-3 items-center">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Filtres</span>
              <select value={filterGender} onChange={e => setFilterGender(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-400">
                <option value="all">Tous genres</option>
                <option value="H">Hommes</option>
                <option value="F">Femmes</option>
                <option value="Mixte">Mixte</option>
              </select>
              <select value={filterBelt} onChange={e => setFilterBelt(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-400">
                <option value="all">Toutes ceintures</option>
                {uniqueBelts.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
              <select value={filterPerfType} onChange={e => setFilterPerfType(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-400">
                <option value="all">Tous types</option>
                <option value="solo">Solo</option>
                <option value="paire">Paire</option>
                <option value="equipe">Équipe</option>
              </select>
              {format === 'double_elimination' && (
                <select value={filterSide} onChange={e => setFilterSide(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-400">
                  <option value="all">Tous tableaux</option>
                  <option value="winners">Tableau Gagnants</option>
                  <option value="losers">Tableau Perdants</option>
                  <option value="grand_final">Grande Finale</option>
                </select>
              )}
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-400">
                <option value="all">Tous statuts</option>
                <option value="pending">En attente</option>
                <option value="in_progress">En cours</option>
                <option value="completed">Terminés</option>
              </select>
              <span className="ml-auto text-xs text-gray-400">{totalAthletes} athlètes · {filteredCats.length} catégories</span>
            </div>
          </div>
        )}

        {/* ── Empty state ── */}
        {!loading && categories.length === 0 && selectedComp && (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center">
            <Wind size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">Aucun appariement Poomsae</p>
            <p className="text-gray-400 text-sm mt-1">Sélectionnez un format et cliquez sur « Générer les appariements »</p>
          </div>
        )}

        {!selectedComp && (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center">
            <Trophy size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">Sélectionnez une compétition</p>
            <p className="text-gray-400 text-sm mt-1">Choisissez une compétition pour voir ou générer les appariements Poomsae</p>
          </div>
        )}

        {/* ── Category groups ── */}
        {filteredCats.map(cat => {
          const catMatches = cat.matches.filter(m => {
            if (filterStatus !== 'all' && m.status !== filterStatus) return false;
            if (filterSide !== 'all' && m.bracket_side !== filterSide) return false;
            return true;
          });

          const rounds = Array.from(new Set(catMatches.map(m => m.round_number))).sort((a, b) => a - b);
          const maxRound = Math.max(...catMatches.map(m => m.round_number), 0);
          const perfCfg = PERF_TYPE_CONFIG[cat.performance_type];

          return (
            <div key={cat.key} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
              {/* Category header */}
              <button
                onClick={() => toggleCat(cat.key)}
                className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Star size={16} className="text-sky-500" />
                    <span className="font-semibold text-gray-800 text-sm">
                      {cat.belt_grade} — {cat.age_category}
                    </span>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cat.gender === 'H' ? 'bg-blue-100 text-blue-700' : cat.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-gray-100 text-gray-600'}`}>
                    {cat.gender === 'H' ? 'Hommes' : cat.gender === 'F' ? 'Femmes' : 'Mixte'}
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${perfCfg.color}`}>
                    {perfCfg.label}
                  </span>
                  <span className="text-xs text-gray-400 flex items-center gap-1">
                    <Users size={12} /> {cat.athletes.length} athlètes
                  </span>
                  <span className="text-xs text-gray-400">{catMatches.length} passages</span>
                </div>
                <ChevronDown size={18} className={`text-gray-400 transition-transform ${cat.expanded ? 'rotate-180' : ''}`} />
              </button>

              {cat.expanded && (
                <div className="border-t border-gray-100 px-5 pb-5 pt-4 space-y-6">
                  {catMatches.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-4">Aucun passage pour cette catégorie</p>
                  ) : (
                    rounds.map(roundNum => {
                      const roundMatches = catMatches.filter(m => m.round_number === roundNum);
                      const sideOfRound = roundMatches[0]?.bracket_side;
                      const roundLabel = getRoundLabel(cat.matches[0]?.format || format, roundNum, maxRound, sideOfRound);

                      return (
                        <div key={roundNum}>
                          <div className="flex items-center gap-2 mb-3">
                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{roundLabel}</span>
                            {sideOfRound && (
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${BRACKET_SIDE_CONFIG[sideOfRound].color}`}>
                                {BRACKET_SIDE_CONFIG[sideOfRound].label}
                              </span>
                            )}
                            <div className="flex-1 h-px bg-gray-100" />
                          </div>

                          <div className="space-y-2">
                            {roundMatches.map(match => {
                              const statusCfg = STATUS_CONFIG[match.status];
                              const isEditing = editingMatch === match.id;

                              return (
                                <div key={match.id} className={`rounded-xl border p-3 transition-all ${match.is_bye ? 'bg-gray-50 border-gray-200 opacity-60' : 'bg-white border-gray-200 hover:border-sky-200 hover:shadow-sm'}`}>
                                  {isEditing ? (
                                    <div className="space-y-3">
                                      <div className="grid grid-cols-2 gap-3">
                                        <div>
                                          <label className="text-xs text-gray-500">Score {match.athlete1_name}</label>
                                          <input
                                            value={editValues.score_athlete1 ?? match.score_athlete1}
                                            onChange={e => setEditValues(v => ({ ...v, score_athlete1: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm mt-1"
                                            placeholder="ex: 8.45"
                                          />
                                        </div>
                                        <div>
                                          <label className="text-xs text-gray-500">Score {match.athlete2_name}</label>
                                          <input
                                            value={editValues.score_athlete2 ?? match.score_athlete2}
                                            onChange={e => setEditValues(v => ({ ...v, score_athlete2: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm mt-1"
                                            placeholder="ex: 7.90"
                                          />
                                        </div>
                                      </div>
                                      <div>
                                        <label className="text-xs text-gray-500">Vainqueur</label>
                                        <select
                                          value={editValues.winner_name ?? match.winner_name}
                                          onChange={e => setEditValues(v => ({ ...v, winner_name: e.target.value }))}
                                          className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm mt-1"
                                        >
                                          <option value="">— Sélectionner —</option>
                                          <option value={match.athlete1_name}>{match.athlete1_name}</option>
                                          {!match.is_bye && <option value={match.athlete2_name}>{match.athlete2_name}</option>}
                                        </select>
                                      </div>
                                      <div>
                                        <label className="text-xs text-gray-500">Tatami</label>
                                        <select
                                          value={editValues.tatami ?? match.tatami}
                                          onChange={e => setEditValues(v => ({ ...v, tatami: e.target.value }))}
                                          className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm mt-1"
                                        >
                                          {TATAMIS.map(t => <option key={t} value={t}>{t}</option>)}
                                        </select>
                                      </div>
                                      <div>
                                        <label className="text-xs text-gray-500">Notes</label>
                                        <input
                                          value={editValues.notes ?? match.notes}
                                          onChange={e => setEditValues(v => ({ ...v, notes: e.target.value }))}
                                          className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm mt-1"
                                        />
                                      </div>
                                      <div className="flex gap-2">
                                        <button onClick={() => saveEdit(match.id)} disabled={saving} className="flex items-center gap-1.5 bg-sky-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium">
                                          {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Enregistrer
                                        </button>
                                        <button onClick={() => { setEditingMatch(null); setEditValues({}); }} className="border border-gray-200 text-gray-600 px-3 py-1.5 rounded-lg text-xs">Annuler</button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-3">
                                      <span className="text-xs text-gray-400 w-8 shrink-0 font-mono">#{match.match_number}</span>

                                      {/* Athletes */}
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <span className={`text-sm font-medium truncate ${match.winner_name === match.athlete1_name ? 'text-green-700' : 'text-gray-800'}`}>
                                              {match.athlete1_name}
                                            </span>
                                            {match.athlete1_club && <span className="text-xs text-gray-400 truncate hidden sm:block">({match.athlete1_club})</span>}
                                            {match.score_athlete1 && <span className="text-xs font-mono bg-sky-50 text-sky-700 px-1.5 py-0.5 rounded">{match.score_athlete1}</span>}
                                          </div>
                                          <span className="text-xs text-gray-400 font-medium shrink-0">vs</span>
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <span className={`text-sm font-medium truncate ${match.is_bye ? 'text-gray-400 italic' : match.winner_name === match.athlete2_name ? 'text-green-700' : 'text-gray-800'}`}>
                                              {match.athlete2_name}
                                            </span>
                                            {match.athlete2_club && !match.is_bye && <span className="text-xs text-gray-400 truncate hidden sm:block">({match.athlete2_club})</span>}
                                            {match.score_athlete2 && <span className="text-xs font-mono bg-sky-50 text-sky-700 px-1.5 py-0.5 rounded">{match.score_athlete2}</span>}
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                                          <span className="text-xs text-gray-400">{match.tatami}</span>
                                          {match.time_slot && <span className="text-xs text-gray-400">{new Date(match.time_slot).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>}
                                          {match.winner_name && (
                                            <span className="flex items-center gap-1 text-xs text-green-700 font-medium">
                                              <Medal size={11} /> {match.winner_name}
                                            </span>
                                          )}
                                          {match.notes && <span className="text-xs text-gray-400 italic truncate max-w-[200px]">{match.notes}</span>}
                                        </div>
                                      </div>

                                      {/* Status & actions */}
                                      <div className="flex items-center gap-2 shrink-0">
                                        <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${statusCfg.color}`}>
                                          {statusCfg.icon} {statusCfg.label}
                                        </span>
                                        {!match.is_bye && (
                                          <div className="flex items-center gap-1">
                                            {match.status !== 'in_progress' && match.status !== 'completed' && (
                                              <button onClick={() => updateStatus(match.id, 'in_progress')} title="Démarrer" className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-500 transition-colors">
                                                <Play size={13} />
                                              </button>
                                            )}
                                            {match.status !== 'completed' && (
                                              <button onClick={() => updateStatus(match.id, 'completed')} title="Terminer" className="p-1.5 rounded-lg hover:bg-green-50 text-green-500 transition-colors">
                                                <CheckCircle2 size={13} />
                                              </button>
                                            )}
                                            <button
                                              onClick={() => { setEditingMatch(match.id); setEditValues({}); }}
                                              title="Modifier"
                                              className="p-1.5 rounded-lg hover:bg-sky-50 text-sky-500 transition-colors"
                                            >
                                              <Edit2 size={13} />
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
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

        {loading && (
          <div className="flex justify-center py-12">
            <Loader2 size={32} className="animate-spin text-sky-400" />
          </div>
        )}
      </div>
    </div>
  );
}
