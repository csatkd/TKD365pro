'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useBracketWriteGuard } from '@/hooks/useBracketWriteGuard';
import { createClient } from '@/lib/supabase/client';
import { GitBranch, Trophy, Users, Plus, Trash2, CheckCircle2, Edit2, Shield, ChevronDown, ChevronUp, Activity, Hash, Loader2, X, Save, Play, RotateCcw, Swords, Star, Zap, Shuffle, Scale, ChevronRight, AlertCircle, Award, Search, BarChart2, Layers, Target, ArrowUpDown, TrendingUp } from 'lucide-react';
import { shuffleForDraw } from '@/lib/randomDraw';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type SeedingMethod = 'belt_and_category' | 'belt_rank' | 'weight_category' | 'ranking_points' | 'random';
type BracketStatus = 'draft' | 'seeding' | 'active' | 'completed' | 'archived';
type RoundStatus = 'pending' | 'active' | 'completed';
type MatchResult = 'pending' | 'athlete_a' | 'athlete_b' | 'bye';
type ActiveView = 'pools' | 'brackets' | 'rounds' | 'overview';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  comp_type: string | null;
}

interface WeightPool {
  id: string;
  label: string;
  discipline: Discipline;
  weight_min: number | null;
  weight_max: number | null;
  age_category: string;
  gender: 'M' | 'F' | 'Mixed';
  athlete_count: number;
  bracket_status: BracketStatus;
  seeding_method: SeedingMethod;
  athletes: PoolAthlete[];
  rounds: BracketRound[];
  isExpanded: boolean;
  isSaving: boolean;
}

interface PoolAthlete {
  id: string;
  name: string;
  club: string;
  belt_rank: string;
  belt_order: number;
  weight_kg: number | null;
  ranking_points: number;
  seed_number: number;
  is_bye: boolean;
  is_withdrawn: boolean;
}

interface BracketRound {
  round_number: number;
  round_label: string;
  status: RoundStatus;
  matches: BracketMatch[];
}

interface BracketMatch {
  match_number: number;
  athlete_a: PoolAthlete | null;
  athlete_b: PoolAthlete | null;
  result: MatchResult;
  score_a: string;
  score_b: string;
  winner_id: string | null;
  tatami: string;
}

interface NewPoolForm {
  label: string;
  discipline: Discipline;
  weight_min: string;
  weight_max: string;
  age_category: string;
  gender: 'M' | 'F' | 'Mixed';
  seeding_method: SeedingMethod;
}

interface NewAthleteForm {
  name: string;
  club: string;
  belt_rank: string;
  weight_kg: string;
  ranking_points: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { value: Discipline; label: string; color: string; bg: string; border: string; icon: React.ReactNode }[] = [
  { value: 'kyorugi', label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={14} /> },
  { value: 'poomsae', label: 'Poomsae',  color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={14} /> },
  { value: 'casse',   label: 'Casse',    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={14} /> },
];

const SEEDING_METHODS: { value: SeedingMethod; label: string; desc: string }[] = [
  { value: 'belt_and_category', label: 'Ceinture + Catégorie', desc: 'Tri par grade puis catégorie' },
  { value: 'belt_rank',         label: 'Grade de Ceinture',    desc: 'Tri uniquement par grade' },
  { value: 'weight_category',   label: 'Catégorie Poids',      desc: 'Tri par catégorie poids/âge' },
  { value: 'ranking_points',    label: 'Points de Classement', desc: 'Tri par points fédéraux' },
  { value: 'random',            label: 'Aléatoire',            desc: 'Tirage au sort' },
];

const BELT_RANKS: { label: string; order: number }[] = [
  { label: 'Ceinture Noire 4e Dan', order: 1 },
  { label: 'Ceinture Noire 3e Dan', order: 2 },
  { label: 'Ceinture Noire 2e Dan', order: 3 },
  { label: 'Ceinture Noire 1er Dan', order: 4 },
  { label: 'Ceinture Brune',        order: 5 },
  { label: 'Ceinture Rouge',        order: 6 },
  { label: 'Ceinture Bleue',        order: 7 },
  { label: 'Ceinture Verte',        order: 8 },
  { label: 'Ceinture Jaune',        order: 9 },
  { label: 'Ceinture Blanche',      order: 10 },
];

const BRACKET_STATUS_CONFIG: Record<BracketStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  draft:     { label: 'Brouillon',  color: 'text-slate-600',   bg: 'bg-slate-100',   border: 'border-slate-200',   icon: <Edit2 size={12} /> },
  seeding:   { label: 'Seeding',    color: 'text-blue-700',    bg: 'bg-blue-50',     border: 'border-blue-200',    icon: <ArrowUpDown size={12} /> },
  active:    { label: 'En cours',   color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-200', icon: <Activity size={12} /> },
  completed: { label: 'Terminé',    color: 'text-violet-700',  bg: 'bg-violet-50',   border: 'border-violet-200',  icon: <CheckCircle2 size={12} /> },
  archived:  { label: 'Archivé',    color: 'text-slate-400',   bg: 'bg-slate-50',    border: 'border-slate-200',   icon: <Shield size={12} /> },
};

const ROUND_STATUS_CONFIG: Record<RoundStatus, { label: string; color: string; bg: string; dot: string }> = {
  pending:   { label: 'En attente', color: 'text-slate-500',   bg: 'bg-slate-50',   dot: 'bg-slate-400' },
  active:    { label: 'En cours',   color: 'text-emerald-700', bg: 'bg-emerald-50', dot: 'bg-emerald-500' },
  completed: { label: 'Terminé',    color: 'text-blue-700',    bg: 'bg-blue-50',    dot: 'bg-blue-500' },
};

const EMPTY_POOL: NewPoolForm = {
  label: '', discipline: 'kyorugi', weight_min: '', weight_max: '',
  age_category: 'Senior', gender: 'M', seeding_method: 'belt_and_category',
};

const EMPTY_ATHLETE: NewAthleteForm = {
  name: '', club: '', belt_rank: 'Ceinture Noire 1er Dan', weight_kg: '', ranking_points: '0',
};

const AGE_CATEGORIES = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
const WEIGHT_PRESETS: { label: string; min: number; max: number; gender: 'M' | 'F' }[] = [
  { label: '-54kg H', min: 0, max: 54, gender: 'M' },
  { label: '-58kg H', min: 54, max: 58, gender: 'M' },
  { label: '-63kg H', min: 58, max: 63, gender: 'M' },
  { label: '-68kg H', min: 63, max: 68, gender: 'M' },
  { label: '-74kg H', min: 68, max: 74, gender: 'M' },
  { label: '-80kg H', min: 74, max: 80, gender: 'M' },
  { label: '-87kg H', min: 80, max: 87, gender: 'M' },
  { label: '+87kg H', min: 87, max: 999, gender: 'M' },
  { label: '-46kg F', min: 0, max: 46, gender: 'F' },
  { label: '-49kg F', min: 46, max: 49, gender: 'F' },
  { label: '-53kg F', min: 49, max: 53, gender: 'F' },
  { label: '-57kg F', min: 53, max: 57, gender: 'F' },
  { label: '-62kg F', min: 57, max: 62, gender: 'F' },
  { label: '-67kg F', min: 62, max: 67, gender: 'F' },
  { label: '-73kg F', min: 67, max: 73, gender: 'F' },
  { label: '+73kg F', min: 73, max: 999, gender: 'F' },
];

// ─── Seeding logic ────────────────────────────────────────────────────────────

function seedAthletes(athletes: NewAthleteForm[], method: SeedingMethod): PoolAthlete[] {
  const mapped = athletes.map((a, i) => ({
    id: `local_${i}`,
    name: a.name,
    club: a.club,
    belt_rank: a.belt_rank,
    belt_order: BELT_RANKS.find(b => b.label === a.belt_rank)?.order ?? 99,
    weight_kg: a.weight_kg ? parseFloat(a.weight_kg) : null,
    ranking_points: parseInt(a.ranking_points) || 0,
    seed_number: 0,
    is_bye: false,
    is_withdrawn: false,
  }));

  let sorted: typeof mapped;
  if (method === 'belt_rank') {
    sorted = [...mapped].sort((a, b) => a.belt_order - b.belt_order);
  } else if (method === 'weight_category') {
    sorted = [...mapped].sort((a, b) => (a.weight_kg ?? 0) - (b.weight_kg ?? 0));
  } else if (method === 'ranking_points') {
    sorted = [...mapped].sort((a, b) => b.ranking_points - a.ranking_points);
  } else if (method === 'random') {
    sorted = shuffleForDraw(mapped);
  } else {
    sorted = [...mapped].sort((a, b) => {
      if (a.belt_order !== b.belt_order) return a.belt_order - b.belt_order;
      return b.ranking_points - a.ranking_points;
    });
  }

  return sorted.map((a, i) => ({ ...a, seed_number: i + 1 }));
}

function buildRounds(athletes: PoolAthlete[]): BracketRound[] {
  const active = athletes.filter(a => !a.is_withdrawn);
  if (active.length < 2) return [];

  // Pad to next power of 2
  let size = 1;
  while (size < active.length) size *= 2;
  const byes = size - active.length;
  const padded = [...active];
  for (let i = 0; i < byes; i++) {
    padded.push({ id: `bye_${i}`, name: 'BYE', club: '', belt_rank: '', belt_order: 99, weight_kg: null, ranking_points: 0, seed_number: 99, is_bye: true, is_withdrawn: false });
  }

  const rounds: BracketRound[] = [];
  let roundAthletes = padded;
  let roundNum = 1;
  const totalRounds = Math.log2(size);

  const roundLabels: Record<number, string> = {
    1: totalRounds === 1 ? 'Finale' : totalRounds === 2 ? 'Demi-finales' : `Tour ${roundNum}`,
  };
  const getRoundLabel = (num: number, total: number): string => {
    const remaining = total - num + 1;
    if (remaining === 1) return 'Finale';
    if (remaining === 2) return 'Demi-finales';
    if (remaining === 3) return 'Quarts de finale';
    return `Tour ${num}`;
  };

  while (roundAthletes.length > 1) {
    const matches: BracketMatch[] = [];
    for (let i = 0; i < roundAthletes.length; i += 2) {
      const a = roundAthletes[i];
      const b = roundAthletes[i + 1];
      const isByeMatch = a.is_bye || b.is_bye;
      matches.push({
        match_number: matches.length + 1,
        athlete_a: a.is_bye ? null : a,
        athlete_b: b.is_bye ? null : b,
        result: isByeMatch ? 'bye' : 'pending',
        score_a: '',
        score_b: '',
        winner_id: isByeMatch ? (a.is_bye ? b.id : a.id) : null,
        tatami: '',
      });
    }
    rounds.push({
      round_number: roundNum,
      round_label: getRoundLabel(roundNum, totalRounds),
      status: roundNum === 1 ? 'pending' : 'pending',
      matches,
    });
    roundAthletes = matches.map(m => {
      if (m.result === 'bye') return m.athlete_a ?? m.athlete_b ?? padded[0];
      return { id: `winner_r${roundNum}_m${m.match_number}`, name: `Vainqueur M${m.match_number}`, club: '', belt_rank: '', belt_order: 99, weight_kg: null, ranking_points: 0, seed_number: 99, is_bye: false, is_withdrawn: false };
    });
    roundNum++;
  }

  return rounds;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationTournamentBracketsPage() {
  const { user, profile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeView, setActiveView] = useState<ActiveView>('pools');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'disconnected'>('disconnected');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<BracketStatus | 'all'>('all');

  // Pools state
  const [pools, setPools] = useState<WeightPool[]>([]);
  const [showNewPool, setShowNewPool] = useState(false);
  const [newPool, setNewPool] = useState<NewPoolForm>({ ...EMPTY_POOL });
  const [newAthletes, setNewAthletes] = useState<NewAthleteForm[]>([{ ...EMPTY_ATHLETE }]);
  const [isSavingPool, setIsSavingPool] = useState(false);

  // Active round management
  const [activePoolId, setActivePoolId] = useState<string | null>(null);
  const [activeRoundView, setActiveRoundView] = useState<WeightPool | null>(null);

  // ─── Load competitions ────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, comp_type')
        .order('date_start', { ascending: false })
        .limit(50);
      setCompetitions(data || []);
      if (data && data.length > 0 && !selectedCompId) {
        setSelectedCompId(data[0].id);
      }
    } catch (e: any) { console.log('load competitions error:', e.message); }
  }, [supabase, selectedCompId]);

  // ─── Load pools from bracket_generation_sessions ──────────────────────────

  const loadPools = useCallback(async (compId: string) => {
    if (!compId) return;
    try {
      const { data: sessions } = await supabase
        .from('bracket_generation_sessions')
        .select('*')
        .eq('competition_id', compId)
        .order('created_at', { ascending: false });

      const poolList: WeightPool[] = [];
      for (const s of (sessions || [])) {
        const { data: seeds } = await supabase
          .from('bracket_athlete_seeds')
          .select('*')
          .eq('session_id', s.id)
          .order('seed_number', { ascending: true });

        const athletes: PoolAthlete[] = (seeds || []).map((sd: any) => ({
          id: sd.id,
          name: sd.athlete_name ?? '',
          club: sd.athlete_club ?? '',
          belt_rank: sd.belt_rank ?? '',
          belt_order: sd.belt_rank_order ?? 99,
          weight_kg: sd.weight_category ? parseFloat(sd.weight_category) || null : null,
          ranking_points: 0,
          seed_number: sd.seed_number ?? 0,
          is_bye: sd.is_bye ?? false,
          is_withdrawn: false,
        }));

        const rounds = buildRounds(athletes);

        // Parse weight from category_name e.g. "-68kg Seniors H"
        const weightMatch = s.category_name?.match(/[-+]?(\d+)kg/i);
        const weightMax = weightMatch ? parseInt(weightMatch[1]) : null;

        poolList.push({
          id: s.id,
          label: s.category_name ?? 'Pool sans nom',
          discipline: s.discipline ?? 'kyorugi',
          weight_min: null,
          weight_max: weightMax,
          age_category: s.category_name?.split(' ').find((w: string) => AGE_CATEGORIES.includes(w)) ?? 'Senior',
          gender: s.category_name?.includes(' F') || s.category_name?.includes('Féminin') ? 'F' : 'M',
          athlete_count: athletes.length,
          bracket_status: (s.status as BracketStatus) ?? 'draft',
          seeding_method: (s.seeding_method as SeedingMethod) ?? 'belt_and_category',
          athletes,
          rounds,
          isExpanded: false,
          isSaving: false,
        });
      }
      setPools(poolList);
    } catch (e: any) { console.log('load pools error:', e.message); }
  }, [supabase]);

  // ─── Initial load ─────────────────────────────────────────────────────────

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await loadCompetitions();
      setLoading(false);
    };
    init();
  }, [loadCompetitions]);

  useEffect(() => {
    if (!selectedCompId) return;
    loadPools(selectedCompId);
  }, [selectedCompId, loadPools]);

  // ─── Real-time subscription ───────────────────────────────────────────────

  useEffect(() => {
    if (!selectedCompId) return;
    const channel = supabase
      .channel(`fed_brackets_${selectedCompId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_generation_sessions', filter: `competition_id=eq.${selectedCompId}` }, () => {
        loadPools(selectedCompId);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_athlete_seeds' }, () => {
        loadPools(selectedCompId);
      })
      .subscribe((status: string) => {
        setRealtimeStatus(status === 'SUBSCRIBED' ? 'connected' : 'disconnected');
      });
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase, loadPools]);

  // ─── Create pool ──────────────────────────────────────────────────────────

  const handleCreatePool = async () => {
    if (!newPool.label.trim()) { showToast('Nom de la pool requis', 'error'); return; }
    if (!selectedCompId) { showToast('Sélectionnez une compétition', 'error'); return; }
    const validAthletes = newAthletes.filter(a => a.name.trim());
    if (validAthletes.length < 2) { showToast('Minimum 2 athlètes requis', 'error'); return; }

    setIsSavingPool(true);
    try {
      const seeded = seedAthletes(validAthletes, newPool.seeding_method);
      const { data: sess, error: sessErr } = await supabase
        .from('bracket_generation_sessions')
        .insert({
          competition_id: selectedCompId,
          discipline: newPool.discipline,
          category_name: newPool.label,
          seeding_method: newPool.seeding_method,
          status: 'draft',
          total_athletes: seeded.length,
          total_matchups: Math.ceil(seeded.length / 2),
          generation_notes: `Pool ${newPool.gender} · ${newPool.age_category}${newPool.weight_max ? ` · -${newPool.weight_max}kg` : ''}`,
          created_by: user?.id,
        })
        .select()
        .single();

      if (sessErr) { showToast('Erreur création pool', 'error'); return; }

      const seedRows = seeded.map(a => ({
        session_id: sess.id,
        competition_id: selectedCompId,
        athlete_name: a.name,
        athlete_club: a.club,
        belt_rank: a.belt_rank,
        belt_rank_order: a.belt_order,
        weight_category: a.weight_kg ? `${a.weight_kg}kg` : '',
        age_category: newPool.age_category,
        seed_number: a.seed_number,
        matchup_slot: a.seed_number,
        is_bye: false,
      }));

      await supabase.from('bracket_athlete_seeds').insert(seedRows);

      showToast(`Pool créée — ${seeded.length} athlètes seedés`, 'success');
      setShowNewPool(false);
      setNewPool({ ...EMPTY_POOL });
      setNewAthletes([{ ...EMPTY_ATHLETE }]);
      await loadPools(selectedCompId);
    } catch (e: any) {
      showToast('Erreur création pool', 'error');
    } finally {
      setIsSavingPool(false);
    }
  };

  // ─── Update pool status ───────────────────────────────────────────────────

  const handleUpdatePoolStatus = async (poolId: string, newStatus: BracketStatus) => {
    setPools(prev => prev.map(p => p.id === poolId ? { ...p, isSaving: true } : p));
    try {
      const { error } = await supabase
        .from('bracket_generation_sessions')
        .update({ status: newStatus })
        .eq('id', poolId);
      if (error) { showToast('Erreur mise à jour statut', 'error'); return; }
      setPools(prev => prev.map(p => p.id === poolId ? { ...p, bracket_status: newStatus, isSaving: false } : p));
      if (activeRoundView?.id === poolId) {
        setActiveRoundView(prev => prev ? { ...prev, bracket_status: newStatus } : null);
      }
      showToast(`Statut : ${BRACKET_STATUS_CONFIG[newStatus].label}`, 'success');
    } catch (e: any) {
      setPools(prev => prev.map(p => p.id === poolId ? { ...p, isSaving: false } : p));
    }
  };

  // ─── Delete pool ──────────────────────────────────────────────────────────

  const handleDeletePool = async (poolId: string) => {
    if (!confirm('Supprimer cette pool et tous ses athlètes ?')) return;
    try {
      await supabase.from('bracket_athlete_seeds').delete().eq('session_id', poolId);
      await supabase.from('bracket_generation_sessions').delete().eq('id', poolId);
      setPools(prev => prev.filter(p => p.id !== poolId));
      if (activeRoundView?.id === poolId) setActiveRoundView(null);
      showToast('Pool supprimée', 'success');
    } catch (e: any) { showToast('Erreur suppression', 'error'); }
  };

  // ─── Advance round ────────────────────────────────────────────────────────

  const handleAdvanceRound = (pool: WeightPool, roundIdx: number) => {
    const round = pool.rounds[roundIdx];
    const allDecided = round.matches.every(m => m.result !== 'pending');
    if (!allDecided) { showToast('Tous les matchs du round doivent être décidés', 'error'); return; }

    setPools(prev => prev.map(p => {
      if (p.id !== pool.id) return p;
      const newRounds = p.rounds.map((r, i) => {
        if (i === roundIdx) return { ...r, status: 'completed' as RoundStatus };
        if (i === roundIdx + 1) return { ...r, status: 'active' as RoundStatus };
        return r;
      });
      return { ...p, rounds: newRounds };
    }));

    if (activeRoundView?.id === pool.id) {
      setActiveRoundView(prev => {
        if (!prev) return null;
        const newRounds = prev.rounds.map((r, i) => {
          if (i === roundIdx) return { ...r, status: 'completed' as RoundStatus };
          if (i === roundIdx + 1) return { ...r, status: 'active' as RoundStatus };
          return r;
        });
        return { ...prev, rounds: newRounds };
      });
    }

    const isLastRound = roundIdx === pool.rounds.length - 1;
    if (isLastRound) {
      handleUpdatePoolStatus(pool.id, 'completed');
      showToast('Tournoi terminé ! Bracket complété.', 'success');
    } else {
      showToast(`Round ${round.round_label} terminé — Round suivant activé`, 'success');
    }
  };

  // ─── Set match result ─────────────────────────────────────────────────────

  const handleSetMatchResult = (poolId: string, roundIdx: number, matchIdx: number, result: MatchResult, winnerId: string | null) => {
    const updatePool = (p: WeightPool): WeightPool => {
      if (p.id !== poolId) return p;
      const newRounds = p.rounds.map((r, ri) => {
        if (ri !== roundIdx) return r;
        const newMatches = r.matches.map((m, mi) => {
          if (mi !== matchIdx) return m;
          return { ...m, result, winner_id: winnerId };
        });
        return { ...r, matches: newMatches };
      });
      return { ...p, rounds: newRounds };
    };
    setPools(prev => prev.map(updatePool));
    if (activeRoundView?.id === poolId) {
      setActiveRoundView(prev => prev ? updatePool(prev) : null);
    }
  };

  // ─── Helpers ──────────────────────────────────────────────────────────────

  const getDisciplineConfig = (d: Discipline) => DISCIPLINES.find(x => x.value === d) ?? DISCIPLINES[0];

  const filteredPools = pools.filter(p => {
    if (filterDiscipline !== 'all' && p.discipline !== filterDiscipline) return false;
    if (filterStatus !== 'all' && p.bracket_status !== filterStatus) return false;
    if (searchQuery && !p.label.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  const kpis = {
    totalPools: pools.length,
    activePools: pools.filter(p => p.bracket_status === 'active').length,
    completedPools: pools.filter(p => p.bracket_status === 'completed').length,
    totalAthletes: pools.reduce((sum, p) => sum + p.athlete_count, 0),
  };

  const openRoundView = (pool: WeightPool) => {
    setActiveRoundView(pool);
    setActiveView('rounds');
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const { isAuthorized: isAllowed } = useBracketWriteGuard();

  if (!isAllowed && !loading) {
    return (
      <>
        <TopBar />
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="text-center p-8">
            <Shield size={48} className="text-slate-300 mx-auto mb-4" />
            <p className="text-slate-500 font-500">Accès réservé au staff fédéral.</p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="min-h-screen bg-slate-50">

        {/* ── Header ── */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-600 to-primary-700 flex items-center justify-center shrink-0 shadow-sm">
                  <Layers size={20} className="text-white" />
                </div>
                <div>
                  <h1 className="text-lg font-700 text-navy-900">Brackets Tournoi — Staff Fédéral</h1>
                  <p className="text-xs text-slate-500">Pools par catégorie poids, seeding, avancement rounds en temps réel</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${realtimeStatus === 'connected' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${realtimeStatus === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                  {realtimeStatus === 'connected' ? 'Temps réel' : 'Hors ligne'}
                </span>
              </div>
            </div>

            {/* Competition selector */}
            <div className="mt-4 flex flex-col sm:flex-row gap-3">
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="w-full sm:w-72 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-navy-800 font-500 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
                ))}
              </select>
              {selectedCompId && (
                <button
                  onClick={() => { setShowNewPool(true); setActiveView('pools'); }}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors"
                >
                  <Plus size={15} />Créer une pool
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── KPI bento ── */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Pools créées',    value: kpis.totalPools,     icon: <Layers size={16} />,     color: 'text-primary-600', bg: 'bg-primary-50' },
              { label: 'En cours',        value: kpis.activePools,    icon: <Activity size={16} />,   color: 'text-emerald-600', bg: 'bg-emerald-50' },
              { label: 'Terminées',       value: kpis.completedPools, icon: <Trophy size={16} />,     color: 'text-violet-600',  bg: 'bg-violet-50' },
              { label: 'Athlètes total',  value: kpis.totalAthletes,  icon: <Users size={16} />,      color: 'text-blue-600',    bg: 'bg-blue-50' },
            ].map((kpi, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                  <span className={kpi.color}>{kpi.icon}</span>
                </div>
                <div>
                  <p className="text-xl font-700 text-navy-900">{kpi.value}</p>
                  <p className="text-xs text-slate-500 leading-tight">{kpi.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Navigation tabs ── */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
            {([
              { key: 'pools',    label: 'Pools & Seeding',    icon: <Scale size={14} /> },
              { key: 'brackets', label: 'Brackets',           icon: <GitBranch size={14} /> },
              { key: 'rounds',   label: 'Avancement Rounds',  icon: <TrendingUp size={14} /> },
              { key: 'overview', label: 'Vue d\'ensemble',    icon: <BarChart2 size={14} /> },
            ] as { key: ActiveView; label: string; icon: React.ReactNode }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveView(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-600 transition-all ${activeView === tab.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-700'}`}
              >
                {tab.icon}<span className="hidden sm:inline">{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-4">

          {/* ══════════════════════════════════════════════════════════════
              VIEW: POOLS & SEEDING
          ══════════════════════════════════════════════════════════════ */}
          {activeView === 'pools' && (
            <div className="space-y-4">

              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 max-w-xs">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Rechercher une pool..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select
                  value={filterDiscipline}
                  onChange={e => setFilterDiscipline(e.target.value as Discipline | 'all')}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="all">Toutes disciplines</option>
                  {DISCIPLINES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value as BracketStatus | 'all')}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="all">Tous statuts</option>
                  {(Object.keys(BRACKET_STATUS_CONFIG) as BracketStatus[]).map(s => (
                    <option key={s} value={s}>{BRACKET_STATUS_CONFIG[s].label}</option>
                  ))}
                </select>
                <p className="text-sm text-slate-500 self-center">{filteredPools.length} pool{filteredPools.length !== 1 ? 's' : ''}</p>
              </div>

              {/* New pool form */}
              {showNewPool && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
                    <div className="flex items-center gap-2">
                      <Scale size={16} className="text-primary-600" />
                      <span className="font-700 text-navy-900 text-sm">Nouvelle Pool — Catégorie Poids</span>
                    </div>
                    <button onClick={() => setShowNewPool(false)} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors">
                      <X size={16} />
                    </button>
                  </div>

                  <div className="p-5 space-y-5">
                    {/* Pool config */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="lg:col-span-2">
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Nom de la pool *</label>
                        <input
                          type="text"
                          value={newPool.label}
                          onChange={e => setNewPool(p => ({ ...p, label: e.target.value }))}
                          placeholder="ex: -68kg Seniors Hommes"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Discipline</label>
                        <div className="flex gap-2 flex-wrap">
                          {DISCIPLINES.map(d => (
                            <button
                              key={d.value}
                              onClick={() => setNewPool(p => ({ ...p, discipline: d.value }))}
                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${newPool.discipline === d.value ? `${d.bg} ${d.color} ${d.border}` : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}
                            >
                              {d.icon}{d.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Weight presets */}
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-2">Catégories poids officielles (raccourcis)</label>
                      <div className="flex flex-wrap gap-1.5">
                        {WEIGHT_PRESETS.map(wp => (
                          <button
                            key={wp.label}
                            onClick={() => setNewPool(p => ({ ...p, label: p.label || wp.label, weight_min: String(wp.min), weight_max: String(wp.max), gender: wp.gender }))}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-primary-50 hover:text-primary-700 transition-colors border border-transparent hover:border-primary-200"
                          >
                            {wp.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Poids min (kg)</label>
                        <input type="number" value={newPool.weight_min} onChange={e => setNewPool(p => ({ ...p, weight_min: e.target.value }))} placeholder="0" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Poids max (kg)</label>
                        <input type="number" value={newPool.weight_max} onChange={e => setNewPool(p => ({ ...p, weight_max: e.target.value }))} placeholder="68" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Catégorie âge</label>
                        <select value={newPool.age_category} onChange={e => setNewPool(p => ({ ...p, age_category: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                          {AGE_CATEGORIES.map(a => <option key={a} value={a}>{a}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Genre</label>
                        <select value={newPool.gender} onChange={e => setNewPool(p => ({ ...p, gender: e.target.value as 'M' | 'F' | 'Mixed' }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                          <option value="M">Hommes</option>
                          <option value="F">Femmes</option>
                          <option value="Mixed">Mixte</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Méthode de seeding</label>
                      <div className="flex flex-wrap gap-2">
                        {SEEDING_METHODS.map(m => (
                          <button
                            key={m.value}
                            onClick={() => setNewPool(p => ({ ...p, seeding_method: m.value }))}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${newPool.seeding_method === m.value ? 'bg-primary-50 text-primary-700 border-primary-200' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Athletes table */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-600 text-slate-600">Athlètes ({newAthletes.filter(a => a.name.trim()).length} valides)</label>
                        <button onClick={() => setNewAthletes(prev => [...prev, { ...EMPTY_ATHLETE }])} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors">
                          <Plus size={12} />Ajouter
                        </button>
                      </div>
                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200">
                              <tr>
                                {['#', 'Nom Athlète', 'Club', 'Grade Ceinture', 'Poids (kg)', 'Points', ''].map(h => (
                                  <th key={h} className="px-3 py-2 text-left font-600 text-slate-500">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {newAthletes.map((a, idx) => (
                                <tr key={idx} className="hover:bg-slate-50">
                                  <td className="px-3 py-2 text-slate-400 font-600">{idx + 1}</td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.name} onChange={e => setNewAthletes(prev => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} placeholder="Nom Prénom" className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.club} onChange={e => setNewAthletes(prev => prev.map((x, i) => i === idx ? { ...x, club: e.target.value } : x))} placeholder="Club" className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <select value={a.belt_rank} onChange={e => setNewAthletes(prev => prev.map((x, i) => i === idx ? { ...x, belt_rank: e.target.value } : x))} className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300">
                                      {BELT_RANKS.map(b => <option key={b.label} value={b.label}>{b.label}</option>)}
                                    </select>
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="number" value={a.weight_kg} onChange={e => setNewAthletes(prev => prev.map((x, i) => i === idx ? { ...x, weight_kg: e.target.value } : x))} placeholder="68" className="w-20 px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="number" value={a.ranking_points} onChange={e => setNewAthletes(prev => prev.map((x, i) => i === idx ? { ...x, ranking_points: e.target.value } : x))} placeholder="0" className="w-16 px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    {newAthletes.length > 1 && (
                                      <button onClick={() => setNewAthletes(prev => prev.filter((_, i) => i !== idx))} className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    {/* Seeding preview */}
                    {newAthletes.filter(a => a.name.trim()).length >= 2 && (
                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                        <p className="text-xs font-700 text-slate-600 mb-3 flex items-center gap-1.5">
                          <Shuffle size={12} />Aperçu seeding — {SEEDING_METHODS.find(m => m.value === newPool.seeding_method)?.label}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {seedAthletes(newAthletes.filter(a => a.name.trim()), newPool.seeding_method).map((a, i) => (
                            <div key={i} className="flex items-center gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2">
                              <span className="w-5 h-5 rounded-full bg-primary-100 text-primary-700 text-xs font-700 flex items-center justify-center shrink-0">{a.seed_number}</span>
                              <div>
                                <p className="text-xs font-600 text-navy-800">{a.name}</p>
                                <p className="text-xs text-slate-400">{a.belt_rank.replace('Ceinture ', '')}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                      <button onClick={() => setShowNewPool(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-50 transition-colors">Annuler</button>
                      <button onClick={handleCreatePool} disabled={isSavingPool} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors">
                        {isSavingPool ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        Créer la pool
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Pools list */}
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : filteredPools.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <Scale size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">{pools.length === 0 ? 'Aucune pool créée' : 'Aucune pool correspond aux filtres'}</p>
                  <p className="text-slate-400 text-xs mt-1">Créez des pools par catégorie poids pour organiser le tournoi</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredPools.map((pool) => {
                    const disc = getDisciplineConfig(pool.discipline);
                    const statusCfg = BRACKET_STATUS_CONFIG[pool.bracket_status];
                    const completedRounds = pool.rounds.filter(r => r.status === 'completed').length;
                    const activeRound = pool.rounds.find(r => r.status === 'active');
                    return (
                      <div key={pool.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="flex items-center gap-3 px-5 py-4">
                          <div className={`w-9 h-9 rounded-xl ${disc.bg} flex items-center justify-center shrink-0`}>
                            <span className={disc.color}>{disc.icon}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-700 text-navy-900 text-sm">{pool.label}</span>
                              <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>
                                {statusCfg.icon}{statusCfg.label}
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${disc.bg} ${disc.color} border ${disc.border}`}>{disc.label}</span>
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                              <span className="text-xs text-slate-500 flex items-center gap-1"><Users size={11} />{pool.athlete_count} athlètes</span>
                              <span className="text-xs text-slate-500 flex items-center gap-1"><Hash size={11} />{pool.rounds.length} rounds</span>
                              {completedRounds > 0 && <span className="text-xs text-emerald-600 flex items-center gap-1"><CheckCircle2 size={11} />{completedRounds}/{pool.rounds.length} rounds</span>}
                              {activeRound && <span className="text-xs text-blue-600 flex items-center gap-1"><Activity size={11} />{activeRound.round_label} actif</span>}
                              <span className="text-xs text-slate-400">{SEEDING_METHODS.find(m => m.value === pool.seeding_method)?.label}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                            {/* Status transitions */}
                            {pool.bracket_status === 'draft' && (
                              <button onClick={() => handleUpdatePoolStatus(pool.id, 'seeding')} disabled={pool.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors disabled:opacity-50">
                                {pool.isSaving ? <Loader2 size={11} className="animate-spin" /> : <ArrowUpDown size={11} />}Seeding
                              </button>
                            )}
                            {pool.bracket_status === 'seeding' && (
                              <button onClick={() => handleUpdatePoolStatus(pool.id, 'active')} disabled={pool.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors disabled:opacity-50">
                                {pool.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}Démarrer
                              </button>
                            )}
                            {pool.bracket_status === 'active' && (
                              <button onClick={() => openRoundView(pool)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-colors">
                                <TrendingUp size={11} />Gérer rounds
                              </button>
                            )}
                            {pool.bracket_status === 'completed' && (
                              <button onClick={() => handleUpdatePoolStatus(pool.id, 'archived')} disabled={pool.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors disabled:opacity-50">
                                {pool.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Shield size={11} />}Archiver
                              </button>
                            )}
                            {pool.bracket_status === 'archived' && (
                              <button onClick={() => handleUpdatePoolStatus(pool.id, 'draft')} disabled={pool.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors disabled:opacity-50">
                                {pool.isSaving ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />}Réactiver
                              </button>
                            )}
                            <button
                              onClick={() => setPools(prev => prev.map(p => p.id === pool.id ? { ...p, isExpanded: !p.isExpanded } : p))}
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                            >
                              {pool.isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                            <button onClick={() => handleDeletePool(pool.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Expanded: seeded athletes */}
                        {pool.isExpanded && pool.athletes.length > 0 && (
                          <div className="border-t border-slate-100 px-5 py-4">
                            <p className="text-xs font-700 text-slate-500 mb-3 flex items-center gap-1.5">
                              <ArrowUpDown size={12} />Athlètes seedés
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {pool.athletes.filter(a => !a.is_bye).map((a) => (
                                <div key={a.id} className="flex items-center gap-2 bg-slate-50 rounded-lg border border-slate-200 px-3 py-2">
                                  <span className="w-6 h-6 rounded-full bg-primary-100 text-primary-700 text-xs font-700 flex items-center justify-center shrink-0">{a.seed_number}</span>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-600 text-navy-800 truncate">{a.name}</p>
                                    <p className="text-xs text-slate-400 truncate">{a.club} · {a.belt_rank.replace('Ceinture ', '')}</p>
                                  </div>
                                  {a.weight_kg && <span className="text-xs text-slate-400 shrink-0">{a.weight_kg}kg</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              VIEW: BRACKETS (visual bracket tree)
          ══════════════════════════════════════════════════════════════ */}
          {activeView === 'brackets' && (
            <div className="space-y-4">
              {pools.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <GitBranch size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">Aucune pool créée</p>
                  <p className="text-slate-400 text-xs mt-1">Créez des pools dans l'onglet Pools & Seeding</p>
                </div>
              ) : (
                pools.map(pool => {
                  const disc = getDisciplineConfig(pool.discipline);
                  const statusCfg = BRACKET_STATUS_CONFIG[pool.bracket_status];
                  return (
                    <div key={pool.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 bg-slate-50">
                        <div className={`w-8 h-8 rounded-lg ${disc.bg} flex items-center justify-center shrink-0`}>
                          <span className={disc.color}>{disc.icon}</span>
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-700 text-navy-900 text-sm">{pool.label}</span>
                            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>
                              {statusCfg.icon}{statusCfg.label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">{pool.athlete_count} athlètes · {pool.rounds.length} rounds</p>
                        </div>
                        {pool.bracket_status === 'active' && (
                          <button onClick={() => openRoundView(pool)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-colors">
                            <TrendingUp size={12} />Gérer
                          </button>
                        )}
                      </div>

                      {pool.rounds.length === 0 ? (
                        <div className="p-8 text-center">
                          <p className="text-xs text-slate-400">Pas assez d'athlètes pour générer un bracket</p>
                        </div>
                      ) : (
                        <div className="p-5 overflow-x-auto">
                          <div className="flex gap-6 min-w-max">
                            {pool.rounds.map((round, ri) => {
                              const rCfg = ROUND_STATUS_CONFIG[round.status];
                              return (
                                <div key={ri} className="flex flex-col gap-2">
                                  <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${rCfg.bg} mb-1`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${rCfg.dot}`} />
                                    <span className={`text-xs font-700 ${rCfg.color}`}>{round.round_label}</span>
                                  </div>
                                  <div className="flex flex-col gap-3">
                                    {round.matches.map((match, mi) => (
                                      <div key={mi} className={`w-52 rounded-xl border overflow-hidden ${round.status === 'active' ? 'border-primary-200 shadow-sm' : 'border-slate-200'}`}>
                                        {/* Athlete A */}
                                        <div className={`flex items-center gap-2 px-3 py-2 border-b border-slate-100 ${match.result === 'athlete_a' ? 'bg-emerald-50' : 'bg-white'}`}>
                                          <span className="text-xs font-700 text-slate-400 w-4">{match.athlete_a ? match.athlete_a.seed_number : '—'}</span>
                                          <span className={`flex-1 text-xs font-600 truncate ${match.result === 'athlete_a' ? 'text-emerald-700' : 'text-navy-800'}`}>
                                            {match.athlete_a ? match.athlete_a.name : 'BYE'}
                                          </span>
                                          {match.result === 'athlete_a' && <Trophy size={11} className="text-emerald-600 shrink-0" />}
                                        </div>
                                        {/* Athlete B */}
                                        <div className={`flex items-center gap-2 px-3 py-2 ${match.result === 'athlete_b' ? 'bg-emerald-50' : 'bg-white'}`}>
                                          <span className="text-xs font-700 text-slate-400 w-4">{match.athlete_b ? match.athlete_b.seed_number : '—'}</span>
                                          <span className={`flex-1 text-xs font-600 truncate ${match.result === 'athlete_b' ? 'text-emerald-700' : 'text-navy-800'}`}>
                                            {match.athlete_b ? match.athlete_b.name : 'BYE'}
                                          </span>
                                          {match.result === 'athlete_b' && <Trophy size={11} className="text-emerald-600 shrink-0" />}
                                        </div>
                                        {/* Match status */}
                                        <div className="px-3 py-1 bg-slate-50 border-t border-slate-100">
                                          <span className={`text-xs font-600 ${match.result === 'pending' ? 'text-slate-400' : match.result === 'bye' ? 'text-slate-400 italic' : 'text-emerald-600'}`}>
                                            {match.result === 'pending' ? 'En attente' : match.result === 'bye' ? 'BYE' : 'Terminé'}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              VIEW: ROUND ADVANCEMENT
          ══════════════════════════════════════════════════════════════ */}
          {activeView === 'rounds' && (
            <div className="space-y-4">
              {/* Pool selector for round management */}
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                <label className="text-sm font-600 text-slate-600 shrink-0">Pool à gérer :</label>
                <select
                  value={activeRoundView?.id ?? ''}
                  onChange={e => {
                    const p = pools.find(x => x.id === e.target.value);
                    setActiveRoundView(p ?? null);
                  }}
                  className="flex-1 max-w-sm px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">— Sélectionner une pool —</option>
                  {pools.map(p => (
                    <option key={p.id} value={p.id}>{p.label} ({BRACKET_STATUS_CONFIG[p.bracket_status].label})</option>
                  ))}
                </select>
              </div>

              {!activeRoundView ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <TrendingUp size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">Sélectionnez une pool pour gérer ses rounds</p>
                </div>
              ) : activeRoundView.rounds.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <AlertCircle size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">Pas assez d'athlètes pour générer des rounds</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Pool header */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-4">
                    <div className={`w-10 h-10 rounded-xl ${getDisciplineConfig(activeRoundView.discipline).bg} flex items-center justify-center shrink-0`}>
                      <span className={getDisciplineConfig(activeRoundView.discipline).color}>{getDisciplineConfig(activeRoundView.discipline).icon}</span>
                    </div>
                    <div className="flex-1">
                      <h2 className="font-700 text-navy-900">{activeRoundView.label}</h2>
                      <p className="text-xs text-slate-500">{activeRoundView.athlete_count} athlètes · {activeRoundView.rounds.length} rounds · {getDisciplineConfig(activeRoundView.discipline).label}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 border ${BRACKET_STATUS_CONFIG[activeRoundView.bracket_status].bg} ${BRACKET_STATUS_CONFIG[activeRoundView.bracket_status].color} ${BRACKET_STATUS_CONFIG[activeRoundView.bracket_status].border}`}>
                        {BRACKET_STATUS_CONFIG[activeRoundView.bracket_status].icon}
                        {BRACKET_STATUS_CONFIG[activeRoundView.bracket_status].label}
                      </span>
                      {activeRoundView.bracket_status === 'seeding' && (
                        <button onClick={() => handleUpdatePoolStatus(activeRoundView.id, 'active')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-600 hover:bg-emerald-700 transition-colors">
                          <Play size={12} />Démarrer le tournoi
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Rounds */}
                  {activeRoundView.rounds.map((round, roundIdx) => {
                    const rCfg = ROUND_STATUS_CONFIG[round.status];
                    const allDecided = round.matches.every(m => m.result !== 'pending');
                    const isLastRound = roundIdx === activeRoundView.rounds.length - 1;
                    return (
                      <div key={roundIdx} className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${round.status === 'active' ? 'border-primary-200' : 'border-slate-200'}`}>
                        {/* Round header */}
                        <div className={`flex items-center justify-between px-5 py-3 border-b ${round.status === 'active' ? 'bg-primary-50 border-primary-100' : 'bg-slate-50 border-slate-100'}`}>
                          <div className="flex items-center gap-3">
                            <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full ${rCfg.bg}`}>
                              <span className={`w-2 h-2 rounded-full ${rCfg.dot} ${round.status === 'active' ? 'animate-pulse' : ''}`} />
                              <span className={`text-xs font-700 ${rCfg.color}`}>{rCfg.label}</span>
                            </div>
                            <span className="font-700 text-navy-900">{round.round_label}</span>
                            <span className="text-xs text-slate-400">{round.matches.filter(m => m.result !== 'pending' && m.result !== 'bye').length}/{round.matches.filter(m => m.result !== 'bye').length} matchs décidés</span>
                          </div>
                          {round.status === 'active' && allDecided && (
                            <button
                              onClick={() => handleAdvanceRound(activeRoundView, roundIdx)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-colors"
                            >
                              {isLastRound ? <><Trophy size={12} />Finaliser le tournoi</> : <><ChevronRight size={12} />Avancer au round suivant</>}
                            </button>
                          )}
                          {round.status === 'completed' && (
                            <span className="flex items-center gap-1 text-xs font-600 text-emerald-600">
                              <CheckCircle2 size={14} />Round terminé
                            </span>
                          )}
                        </div>

                        {/* Matches */}
                        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {round.matches.map((match, matchIdx) => {
                            if (match.result === 'bye') {
                              return (
                                <div key={matchIdx} className="rounded-xl border border-dashed border-slate-200 p-3 bg-slate-50">
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-600 text-slate-400">Match {match.match_number}</span>
                                    <span className="text-xs text-slate-400 italic">BYE automatique</span>
                                  </div>
                                  <p className="text-xs font-600 text-navy-700">{match.athlete_a?.name ?? match.athlete_b?.name} → avance</p>
                                </div>
                              );
                            }
                            return (
                              <div key={matchIdx} className={`rounded-xl border overflow-hidden ${match.result !== 'pending' ? 'border-emerald-200' : round.status === 'active' ? 'border-primary-200' : 'border-slate-200'}`}>
                                <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                                  <span className="text-xs font-600 text-slate-500">Match {match.match_number}</span>
                                  {match.tatami && <span className="text-xs text-slate-400">Tatami {match.tatami}</span>}
                                  {match.result !== 'pending' && <CheckCircle2 size={12} className="text-emerald-500" />}
                                </div>

                                {/* Athlete A */}
                                <div className={`flex items-center gap-2 px-3 py-2.5 border-b border-slate-100 ${match.result === 'athlete_a' ? 'bg-emerald-50' : 'bg-white'}`}>
                                  <span className="text-xs font-700 text-slate-400 w-5 shrink-0">{match.athlete_a?.seed_number ?? '?'}</span>
                                  <div className="flex-1 min-w-0">
                                    <p className={`text-xs font-600 truncate ${match.result === 'athlete_a' ? 'text-emerald-700' : 'text-navy-800'}`}>{match.athlete_a?.name ?? '—'}</p>
                                    <p className="text-xs text-slate-400 truncate">{match.athlete_a?.club}</p>
                                  </div>
                                  {round.status === 'active' && match.result === 'pending' && match.athlete_a && (
                                    <button
                                      onClick={() => handleSetMatchResult(activeRoundView.id, roundIdx, matchIdx, 'athlete_a', match.athlete_a!.id)}
                                      className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors border border-emerald-200"
                                    >
                                      Gagne
                                    </button>
                                  )}
                                  {match.result === 'athlete_a' && <Trophy size={14} className="text-emerald-600 shrink-0" />}
                                </div>

                                {/* VS divider */}
                                <div className="flex items-center justify-center py-1 bg-slate-50">
                                  <span className="text-xs font-700 text-slate-300">VS</span>
                                </div>

                                {/* Athlete B */}
                                <div className={`flex items-center gap-2 px-3 py-2.5 ${match.result === 'athlete_b' ? 'bg-emerald-50' : 'bg-white'}`}>
                                  <span className="text-xs font-700 text-slate-400 w-5 shrink-0">{match.athlete_b?.seed_number ?? '?'}</span>
                                  <div className="flex-1 min-w-0">
                                    <p className={`text-xs font-600 truncate ${match.result === 'athlete_b' ? 'text-emerald-700' : 'text-navy-800'}`}>{match.athlete_b?.name ?? '—'}</p>
                                    <p className="text-xs text-slate-400 truncate">{match.athlete_b?.club}</p>
                                  </div>
                                  {round.status === 'active' && match.result === 'pending' && match.athlete_b && (
                                    <button
                                      onClick={() => handleSetMatchResult(activeRoundView.id, roundIdx, matchIdx, 'athlete_b', match.athlete_b!.id)}
                                      className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors border border-emerald-200"
                                    >
                                      Gagne
                                    </button>
                                  )}
                                  {match.result === 'athlete_b' && <Trophy size={14} className="text-emerald-600 shrink-0" />}
                                </div>

                                {/* Undo result */}
                                {match.result !== 'pending' && round.status === 'active' && (
                                  <div className="px-3 py-2 bg-slate-50 border-t border-slate-100">
                                    <button
                                      onClick={() => handleSetMatchResult(activeRoundView.id, roundIdx, matchIdx, 'pending', null)}
                                      className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 transition-colors"
                                    >
                                      <RotateCcw size={11} />Annuler résultat
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {/* Final result */}
                  {activeRoundView.bracket_status === 'completed' && (() => {
                    const finalRound = activeRoundView.rounds[activeRoundView.rounds.length - 1];
                    const finalMatch = finalRound?.matches[0];
                    const winner = finalMatch?.result === 'athlete_a' ? finalMatch.athlete_a : finalMatch?.result === 'athlete_b' ? finalMatch.athlete_b : null;
                    return winner ? (
                      <div className="bg-gradient-to-r from-amber-50 to-yellow-50 rounded-2xl border border-amber-200 p-6 text-center">
                        <Award size={40} className="text-amber-500 mx-auto mb-3" />
                        <p className="text-xs font-600 text-amber-600 uppercase tracking-wider mb-1">Vainqueur — {activeRoundView.label}</p>
                        <p className="text-2xl font-700 text-navy-900">{winner.name}</p>
                        <p className="text-sm text-slate-500 mt-1">{winner.club} · Seed #{winner.seed_number}</p>
                      </div>
                    ) : null;
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              VIEW: OVERVIEW
          ══════════════════════════════════════════════════════════════ */}
          {activeView === 'overview' && (
            <div className="space-y-4">
              {/* By discipline */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><GitBranch size={15} className="text-primary-600" />Pools par discipline</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {DISCIPLINES.map(d => {
                    const discPools = pools.filter(p => p.discipline === d.value);
                    return (
                      <div key={d.value} className={`rounded-xl border p-4 ${d.bg} ${d.border}`}>
                        <div className="flex items-center gap-2 mb-3">
                          <span className={d.color}>{d.icon}</span>
                          <span className={`font-700 text-sm ${d.color}`}>{d.label}</span>
                        </div>
                        <p className="text-2xl font-700 text-navy-900">{discPools.length}</p>
                        <p className="text-xs text-slate-500 mt-1">pool{discPools.length !== 1 ? 's' : ''}</p>
                        <div className="mt-3 space-y-1">
                          {(Object.keys(BRACKET_STATUS_CONFIG) as BracketStatus[]).map(st => {
                            const count = discPools.filter(p => p.bracket_status === st).length;
                            if (count === 0) return null;
                            return (
                              <div key={st} className="flex items-center justify-between">
                                <span className={`text-xs font-600 ${BRACKET_STATUS_CONFIG[st].color}`}>{BRACKET_STATUS_CONFIG[st].label}</span>
                                <span className="text-xs font-700 text-navy-700">{count}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pools progress table */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100">
                  <h3 className="font-700 text-navy-900 text-sm flex items-center gap-2"><Target size={15} className="text-primary-600" />Progression des pools</h3>
                </div>
                {pools.length === 0 ? (
                  <div className="p-8 text-center">
                    <p className="text-sm text-slate-400">Aucune pool créée</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          {['Pool', 'Discipline', 'Athlètes', 'Rounds', 'Progression', 'Statut'].map(h => (
                            <th key={h} className="px-4 py-3 text-left text-xs font-600 text-slate-500">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pools.map(pool => {
                          const disc = getDisciplineConfig(pool.discipline);
                          const statusCfg = BRACKET_STATUS_CONFIG[pool.bracket_status];
                          const completedRounds = pool.rounds.filter(r => r.status === 'completed').length;
                          const progressPct = pool.rounds.length > 0 ? Math.round((completedRounds / pool.rounds.length) * 100) : 0;
                          return (
                            <tr key={pool.id} className="hover:bg-slate-50">
                              <td className="px-4 py-3">
                                <p className="font-600 text-navy-800 text-xs">{pool.label}</p>
                                <p className="text-xs text-slate-400">{SEEDING_METHODS.find(m => m.value === pool.seeding_method)?.label}</p>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-xs font-600 ${disc.bg} ${disc.color} border ${disc.border}`}>
                                  {disc.icon}{disc.label}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span className="text-xs font-600 text-navy-700">{pool.athlete_count}</span>
                              </td>
                              <td className="px-4 py-3">
                                <span className="text-xs text-slate-500">{completedRounds}/{pool.rounds.length}</span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden max-w-24">
                                    <div
                                      className="h-full bg-primary-500 rounded-full transition-all"
                                      style={{ width: `${progressPct}%` }}
                                    />
                                  </div>
                                  <span className="text-xs text-slate-500">{progressPct}%</span>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-xs font-600 border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>
                                  {statusCfg.icon}{statusCfg.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Winners podium */}
              {pools.filter(p => p.bracket_status === 'completed').length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><Award size={15} className="text-amber-500" />Vainqueurs par pool</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {pools.filter(p => p.bracket_status === 'completed').map(pool => {
                      const finalRound = pool.rounds[pool.rounds.length - 1];
                      const finalMatch = finalRound?.matches[0];
                      const winner = finalMatch?.result === 'athlete_a' ? finalMatch.athlete_a : finalMatch?.result === 'athlete_b' ? finalMatch.athlete_b : null;
                      const disc = getDisciplineConfig(pool.discipline);
                      return (
                        <div key={pool.id} className="flex items-center gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50">
                          <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                            <Trophy size={16} className="text-amber-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-700 text-navy-800 truncate">{winner?.name ?? 'N/A'}</p>
                            <p className="text-xs text-slate-500 truncate">{pool.label}</p>
                            <span className={`text-xs font-600 ${disc.color}`}>{disc.label}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
