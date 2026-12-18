'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, RefreshCw, Trash2, CheckCircle2, Clock, ChevronDown, ChevronRight, Play, Trophy, Shuffle, MapPin, Users, Filter, Loader2, X, Edit2, Save } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { shuffleForDraw } from '@/lib/randomDraw';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'poomsae' | 'casse';
type MatchFormat = 'round_robin' | 'knockout';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type Gender = 'H' | 'F' | 'Mixte';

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
  registrant_type: string;
  athlete_gender: Gender;
  club_name?: string;
}

interface CasseAthlete {
  id: string;
  athlete_name: string;
  athlete_license: string;
  belt_grade: string;
  weight_category: string;
  board_difficulty: string;
  age_category: string;
  athlete_gender: Gender;
  club_name?: string;
}

interface MatchPairing {
  id: string;
  competition_id: string;
  belt_grade: string;
  age_category: string;
  gender: Gender;
  format: MatchFormat;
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
  // Poomsae-specific
  registrant_type?: string;
  // Casse-specific
  weight_category?: string;
  board_difficulty?: string;
}

interface PoomsaeCategoryGroup {
  key: string;
  belt_grade: string;
  age_category: string;
  registrant_type: string;
  gender: Gender;
  athletes: PoomsaeAthlete[];
  matches: MatchPairing[];
  expanded: boolean;
}

interface CasseCategoryGroup {
  key: string;
  belt_grade: string;
  weight_category: string;
  board_difficulty: string;
  age_category: string;
  gender: Gender;
  athletes: CasseAthlete[];
  matches: MatchPairing[];
  expanded: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_GRADES = [
  'Blanche', 'Blanche-Jaune', 'Jaune', 'Jaune-Verte', 'Verte',
  'Verte-Bleue', 'Bleue', 'Bleue-Rouge', 'Rouge', 'Rouge-Noire',
  '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan+',
];

const AGE_CATS = [
  'Poussin (8-9 ans)', 'Benjamin (10-11 ans)', 'Minime (12-13 ans)',
  'Cadet (14-15 ans)', 'Junior (16-17 ans)', 'Senior (18-35 ans)', 'Vétéran (36+ ans)',
];

const WEIGHT_CATS_H = [
  'Fin (-54kg)', 'Fin (-58kg)', 'Léger (-63kg)', 'Welter (-68kg)',
  'Moyen (-74kg)', 'Mi-Lourd (-80kg)', 'Lourd (-87kg)', 'Super Lourd (+87kg)',
];
const WEIGHT_CATS_F = [
  'Fin (-46kg)', 'Fin (-49kg)', 'Léger (-53kg)', 'Welter (-57kg)',
  'Moyen (-62kg)', 'Mi-Lourd (-67kg)', 'Lourd (-73kg)', 'Super Lourd (+73kg)',
];

const BOARD_DIFFICULTIES: Record<string, string> = {
  niveau_1: 'Niveau 1 — Débutant',
  niveau_2: 'Niveau 2 — Intermédiaire',
  niveau_3: 'Niveau 3 — Avancé',
  niveau_4: 'Niveau 4 — Expert',
  niveau_5: 'Niveau 5 — Élite',
};

const REGISTRANT_TYPES: Record<string, string> = {
  individual: 'Individuel',
  pair: 'Paire',
  team: 'Équipe',
};

const TATAMIS = ['Tatami 1', 'Tatami 2', 'Tatami 3', 'Tatami 4', 'Tatami 5', 'Tatami 6'];

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:     { label: 'En attente',  color: 'bg-gray-100 text-gray-600',   icon: <Clock size={12} /> },
  in_progress: { label: 'En cours',    color: 'bg-amber-100 text-amber-700', icon: <Play size={12} /> },
  completed:   { label: 'Terminé',     color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={12} /> },
  cancelled:   { label: 'Annulé',      color: 'bg-red-100 text-red-600',     icon: <X size={12} /> },
};

// ─── Pairing Algorithms ───────────────────────────────────────────────────────

function generateRoundRobin<T extends { id: string; athlete_name: string; athlete_license: string; club_name?: string }>(
  athletes: T[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
  categoryFields: Pick<MatchPairing, 'belt_grade' | 'age_category' | 'gender'> & Partial<Omit<MatchPairing, 'id'>>
): Omit<MatchPairing, 'id'>[] {
  const matches: Omit<MatchPairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  const list = [...athletes] as (T & { id: string })[];
  const byeAthlete = { id: 'bye', athlete_name: 'BYE', athlete_license: '', club_name: '' } as T;
  if (n % 2 !== 0) list.push(byeAthlete);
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
        ...categoryFields,
        competition_id: competitionId,
        format: 'round_robin',
        round_number: r + 1,
        match_number: matchNum++,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club_name || '',
        athlete2_name: isBye ? 'BYE' : real2.athlete_name,
        athlete2_license: isBye ? '' : real2.athlete_license,
        athlete2_club: isBye ? '' : (real2.club_name || ''),
        is_bye: isBye,
        tatami,
        time_slot: slotTime.toISOString(),
        duration_minutes: durationMin,
        status: 'pending',
        winner_name: '',
        score_athlete1: '',
        score_athlete2: '',
        notes: '',
      });
      slotTime = new Date(slotTime.getTime() + (durationMin + 2) * 60000);
    }
    const last = list.pop()!;
    list.splice(1, 0, last);
  }
  return matches;
}

function generateKnockout<T extends { id: string; athlete_name: string; athlete_license: string; club_name?: string }>(
  athletes: T[],
  competitionId: string,
  tatami: string,
  baseTime: Date,
  durationMin: number,
  categoryFields: Pick<MatchPairing, 'belt_grade' | 'age_category' | 'gender'> & Partial<Omit<MatchPairing, 'id'>>
): Omit<MatchPairing, 'id'>[] {
  const matches: Omit<MatchPairing, 'id'>[] = [];
  const n = athletes.length;
  if (n < 2) return matches;

  const seeded = shuffleForDraw(athletes);
  const size = Math.pow(2, Math.ceil(Math.log2(n)));
  const byeAthlete = { id: 'bye', athlete_name: 'BYE', athlete_license: '', club_name: '' } as T;
  while (seeded.length < size) seeded.push(byeAthlete);

  let matchNum = 1;
  let slotTime = new Date(baseTime);
  let round = 1;
  let current = seeded;

  while (current.length > 1) {
    const next: T[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a1 = current[i];
      const a2 = current[i + 1];
      const isBye = a1.id === 'bye' || a2.id === 'bye';
      const real1 = a1.id === 'bye' ? a2 : a1;
      const real2 = a2.id === 'bye' ? a1 : a2;
      matches.push({
        ...categoryFields,
        competition_id: competitionId,
        format: 'knockout',
        round_number: round,
        match_number: matchNum++,
        athlete1_name: real1.athlete_name,
        athlete1_license: real1.athlete_license,
        athlete1_club: real1.club_name || '',
        athlete2_name: isBye ? 'BYE' : real2.athlete_name,
        athlete2_license: isBye ? '' : real2.athlete_license,
        athlete2_club: isBye ? '' : (real2.club_name || ''),
        is_bye: isBye,
        tatami,
        time_slot: slotTime.toISOString(),
        duration_minutes: durationMin,
        status: isBye ? 'completed' : 'pending',
        winner_name: isBye ? real1.athlete_name : '',
        score_athlete1: '',
        score_athlete2: '',
        notes: isBye ? 'Exemption (BYE)' : '',
      });
      slotTime = new Date(slotTime.getTime() + (durationMin + 2) * 60000);
      next.push(isBye ? real1 : { ...real1, id: `winner_${matchNum}` });
    }
    current = next;
    round++;
  }
  return matches;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTimeSlot(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function roundLabel(format: MatchFormat, round: number, totalRounds: number): string {
  if (format === 'round_robin') return `Tour ${round}`;
  if (totalRounds === 1) return 'Finale';
  const diff = totalRounds - round;
  if (diff === 0) return 'Finale';
  if (diff === 1) return 'Demi-finale';
  if (diff === 2) return 'Quart de finale';
  return `Tour ${round}`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function PoomsaeCasseMatchPairingsPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  // ── State ──────────────────────────────────────────────────────────────────
  const [discipline, setDiscipline] = useState<Discipline>('poomsae');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [format, setFormat] = useState<MatchFormat>('round_robin');
  const [selectedTatami, setSelectedTatami] = useState<string>('Tatami 1');
  const [baseTimeStr, setBaseTimeStr] = useState<string>('09:00');
  const [durationMin, setDurationMin] = useState<number>(3);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterBelt, setFilterBelt] = useState<string>('all');
  const [filterDifficulty, setFilterDifficulty] = useState<string>('all');

  // Poomsae
  const [poomsaeAthletes, setPoomsaeAthletes] = useState<PoomsaeAthlete[]>([]);
  const [poomsaeGroups, setPoomsaeGroups] = useState<PoomsaeCategoryGroup[]>([]);
  const [poomsaePairings, setPoomsaePairings] = useState<MatchPairing[]>([]);

  // Casse
  const [casseAthletes, setCasseAthletes] = useState<CasseAthlete[]>([]);
  const [casseGroups, setCasseGroups] = useState<CasseCategoryGroup[]>([]);
  const [cassePairings, setCassePairings] = useState<MatchPairing[]>([]);

  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFields, setEditFields] = useState<Partial<MatchPairing>>({});

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    supabase
      .from('competitions')
      .select('id, name, date_start')
      .order('date_start', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (data) {
          setCompetitions(data);
          if (data.length > 0) setSelectedComp(data[0].id);
        }
      });
  }, []);

  // ── Load athletes & pairings when comp/discipline changes ─────────────────
  const loadData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    try {
      if (discipline === 'poomsae') {
        const [athRes, pairRes] = await Promise.all([
          supabase
            .from('poomsae_registrations')
            .select('id, athlete_name, athlete_license, belt_grade, age_category, registrant_type, athlete_gender, club_name')
            .eq('competition_id', selectedComp)
            .eq('registration_status', 'approved'),
          supabase
            .from('poomsae_match_pairings')
            .select('*')
            .eq('competition_id', selectedComp)
            .order('round_number')
            .order('match_number'),
        ]);
        if (athRes.data) setPoomsaeAthletes(athRes.data as PoomsaeAthlete[]);
        if (pairRes.data) setPoomsaePairings(pairRes.data as MatchPairing[]);
      } else {
        const [athRes, pairRes] = await Promise.all([
          supabase
            .from('casse_registrations')
            .select('id, athlete_name, athlete_license, belt_grade, weight_category, board_difficulty, age_category, athlete_gender, club_name')
            .eq('competition_id', selectedComp)
            .eq('registration_status', 'approved'),
          supabase
            .from('casse_match_pairings')
            .select('*')
            .eq('competition_id', selectedComp)
            .order('round_number')
            .order('match_number'),
        ]);
        if (athRes.data) setCasseAthletes(athRes.data as CasseAthlete[]);
        if (pairRes.data) setCassePairings(pairRes.data as MatchPairing[]);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedComp, discipline]);

  useEffect(() => { loadData(); }, [loadData]);

  // ── Build category groups ──────────────────────────────────────────────────
  useEffect(() => {
    if (discipline === 'poomsae') {
      const map = new Map<string, PoomsaeCategoryGroup>();
      poomsaeAthletes.forEach(a => {
        const key = `${a.belt_grade}|${a.age_category}|${a.registrant_type}|${a.athlete_gender}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            belt_grade: a.belt_grade,
            age_category: a.age_category,
            registrant_type: a.registrant_type,
            gender: a.athlete_gender as Gender,
            athletes: [],
            matches: poomsaePairings.filter(p =>
              p.belt_grade === a.belt_grade &&
              p.age_category === a.age_category &&
              p.registrant_type === a.registrant_type &&
              p.gender === a.athlete_gender
            ),
            expanded: true,
          });
        }
        map.get(key)!.athletes.push(a);
      });
      // Rebuild matches per group from pairings
      map.forEach((grp, key) => {
        grp.matches = poomsaePairings.filter(p =>
          p.belt_grade === grp.belt_grade &&
          p.age_category === grp.age_category &&
          p.registrant_type === grp.registrant_type &&
          p.gender === grp.gender
        );
      });
      setPoomsaeGroups(Array.from(map.values()));
    } else {
      const map = new Map<string, CasseCategoryGroup>();
      casseAthletes.forEach(a => {
        const key = `${a.belt_grade}|${a.weight_category}|${a.board_difficulty}|${a.age_category}|${a.athlete_gender}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            belt_grade: a.belt_grade,
            weight_category: a.weight_category,
            board_difficulty: a.board_difficulty,
            age_category: a.age_category,
            gender: a.athlete_gender as Gender,
            athletes: [],
            matches: [],
            expanded: true,
          });
        }
        map.get(key)!.athletes.push(a);
      });
      map.forEach(grp => {
        grp.matches = cassePairings.filter(p =>
          p.belt_grade === grp.belt_grade &&
          p.weight_category === grp.weight_category &&
          p.board_difficulty === grp.board_difficulty &&
          p.age_category === grp.age_category &&
          p.gender === grp.gender
        );
      });
      setCasseGroups(Array.from(map.values()));
    }
  }, [discipline, poomsaeAthletes, poomsaePairings, casseAthletes, cassePairings]);

  // ── KPI counts ────────────────────────────────────────────────────────────
  const allPairings = discipline === 'poomsae' ? poomsaePairings : cassePairings;
  const kpis = {
    total: allPairings.length,
    pending: allPairings.filter(m => m.status === 'pending').length,
    in_progress: allPairings.filter(m => m.status === 'in_progress').length,
    completed: allPairings.filter(m => m.status === 'completed').length,
  };

  // ── Generate pairings ─────────────────────────────────────────────────────
  const handleGenerate = async () => {
    if (!selectedComp) return;
    setGenerating(true);
    try {
      const baseDate = new Date();
      const [h, m] = baseTimeStr.split(':').map(Number);
      baseDate.setHours(h, m, 0, 0);

      let allMatches: Omit<MatchPairing, 'id'>[] = [];

      if (discipline === 'poomsae') {
        poomsaeGroups.forEach((grp, gi) => {
          if (grp.athletes.length < 2) return;
          const slotBase = new Date(baseDate.getTime() + gi * 60 * 60000);
          const catFields = {
            belt_grade: grp.belt_grade,
            age_category: grp.age_category,
            registrant_type: grp.registrant_type,
            gender: grp.gender,
          };
          const fn = format === 'round_robin' ? generateRoundRobin : generateKnockout;
          const ms = fn(grp.athletes, selectedComp, selectedTatami, slotBase, durationMin, catFields);
          allMatches = allMatches.concat(ms as Omit<MatchPairing, 'id'>[]);
        });

        // Delete existing then insert
        await supabase.from('poomsae_match_pairings').delete().eq('competition_id', selectedComp);
        if (allMatches.length > 0) {
          const { error } = await supabase.from('poomsae_match_pairings').insert(allMatches);
          if (error) throw error;
        }
      } else {
        casseGroups.forEach((grp, gi) => {
          if (grp.athletes.length < 2) return;
          const slotBase = new Date(baseDate.getTime() + gi * 60 * 60000);
          const catFields = {
            belt_grade: grp.belt_grade,
            weight_category: grp.weight_category,
            board_difficulty: grp.board_difficulty,
            age_category: grp.age_category,
            gender: grp.gender,
          };
          const fn = format === 'round_robin' ? generateRoundRobin : generateKnockout;
          const ms = fn(grp.athletes, selectedComp, selectedTatami, slotBase, durationMin, catFields);
          allMatches = allMatches.concat(ms as Omit<MatchPairing, 'id'>[]);
        });

        await supabase.from('casse_match_pairings').delete().eq('competition_id', selectedComp);
        if (allMatches.length > 0) {
          const { error } = await supabase.from('casse_match_pairings').insert(allMatches);
          if (error) throw error;
        }
      }

      addToast(`${allMatches.length} appariements générés avec succès`, 'success');
      await loadData();
    } catch (err: unknown) {
      addToast('Erreur lors de la génération', 'error');
    } finally {
      setGenerating(false);
    }
  };

  // ── Delete all pairings ───────────────────────────────────────────────────
  const handleDeleteAll = async () => {
    if (!selectedComp) return;
    const table = discipline === 'poomsae' ? 'poomsae_match_pairings' : 'casse_match_pairings';
    await supabase.from(table).delete().eq('competition_id', selectedComp);
    addToast('Appariements supprimés', 'success');
    await loadData();
  };

  // ── Inline edit ───────────────────────────────────────────────────────────
  const startEdit = (m: MatchPairing) => {
    setEditingId(m.id);
    setEditFields({
      tatami: m.tatami,
      time_slot: m.time_slot,
      status: m.status,
      winner_name: m.winner_name,
      score_athlete1: m.score_athlete1,
      score_athlete2: m.score_athlete2,
      notes: m.notes,
    });
  };

  const saveEdit = async (id: string) => {
    const table = discipline === 'poomsae' ? 'poomsae_match_pairings' : 'casse_match_pairings';
    const { error } = await supabase.from(table).update(editFields).eq('id', id);
    if (error) { addToast('Erreur de sauvegarde', 'error'); return; }
    addToast('Match mis à jour', 'success');
    setEditingId(null);
    await loadData();
  };

  const updateStatus = async (id: string, status: MatchStatus) => {
    const table = discipline === 'poomsae' ? 'poomsae_match_pairings' : 'casse_match_pairings';
    await supabase.from(table).update({ status }).eq('id', id);
    await loadData();
  };

  const toggleGroup = (key: string) => {
    if (discipline === 'poomsae') {
      setPoomsaeGroups(g => g.map(x => x.key === key ? { ...x, expanded: !x.expanded } : x));
    } else {
      setCasseGroups(g => g.map(x => x.key === key ? { ...x, expanded: !x.expanded } : x));
    }
  };

  // ── Filtered pairings ─────────────────────────────────────────────────────
  const filteredPairings = (matches: MatchPairing[]) => {
    return matches.filter(m => {
      if (filterStatus !== 'all' && m.status !== filterStatus) return false;
      if (filterBelt !== 'all' && m.belt_grade !== filterBelt) return false;
      if (discipline === 'casse' && filterDifficulty !== 'all' && m.board_difficulty !== filterDifficulty) return false;
      return true;
    });
  };

  const groups = discipline === 'poomsae' ? poomsaeGroups : casseGroups;
  const totalGroups = groups.length;
  const totalAthletes = discipline === 'poomsae'
    ? poomsaeAthletes.length
    : casseAthletes.length;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Swords className="text-indigo-600" size={26} />
              Appariements Poomsae &amp; Casse
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Génération Round-Robin &amp; Élimination Directe par ceinture, poids et difficulté
            </p>
          </div>
          <button
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Discipline tabs */}
        <div className="flex gap-2 mb-6">
          {(['poomsae', 'casse'] as Discipline[]).map(d => (
            <button
              key={d}
              onClick={() => setDiscipline(d)}
              className={`px-5 py-2 rounded-lg font-medium text-sm transition-colors ${
                discipline === d
                  ? 'bg-indigo-600 text-white shadow'
                  : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {d === 'poomsae' ? '🥋 Poomsae' : '🪵 Casse'}
            </button>
          ))}
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total matchs', value: kpis.total, color: 'text-indigo-600', bg: 'bg-indigo-50' },
            { label: 'En attente', value: kpis.pending, color: 'text-gray-600', bg: 'bg-gray-50' },
            { label: 'En cours', value: kpis.in_progress, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Terminés', value: kpis.completed, color: 'text-green-600', bg: 'bg-green-50' },
          ].map(k => (
            <div key={k.label} className={`${k.bg} rounded-xl p-4 border border-white shadow-sm`}>
              <p className="text-xs text-gray-500 mb-1">{k.label}</p>
              <p className={`text-2xl font-bold ${k.color}`}>{k.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* ── Sidebar controls ── */}
          <div className="lg:col-span-1 space-y-4">
            {/* Competition selector */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Trophy size={14} className="text-indigo-500" /> Compétition
              </h3>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* Generation settings */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Shuffle size={14} className="text-indigo-500" /> Génération
              </h3>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Format</label>
                  <div className="flex gap-2">
                    {(['round_robin', 'knockout'] as MatchFormat[]).map(f => (
                      <button
                        key={f}
                        onClick={() => setFormat(f)}
                        className={`flex-1 py-1.5 text-xs rounded-lg border transition-colors ${
                          format === f
                            ? 'bg-indigo-600 text-white border-indigo-600' :'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {f === 'round_robin' ? 'Round-Robin' : 'Knockout'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Tatami par défaut</label>
                  <select
                    value={selectedTatami}
                    onChange={e => setSelectedTatami(e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  >
                    {TATAMIS.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Heure de début</label>
                  <input
                    type="time"
                    value={baseTimeStr}
                    onChange={e => setBaseTimeStr(e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Durée (min)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={durationMin}
                    onChange={e => setDurationMin(Number(e.target.value))}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  />
                </div>
                <button
                  onClick={handleGenerate}
                  disabled={generating || !selectedComp || totalAthletes === 0}
                  className="w-full flex items-center justify-center gap-2 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {generating ? <Loader2 size={14} className="animate-spin" /> : <Shuffle size={14} />}
                  Générer les appariements
                </button>
                {kpis.total > 0 && (
                  <button
                    onClick={handleDeleteAll}
                    className="w-full flex items-center justify-center gap-2 py-2 bg-red-50 text-red-600 text-sm rounded-lg hover:bg-red-100 border border-red-200 transition-colors"
                  >
                    <Trash2 size={14} />
                    Supprimer tout
                  </button>
                )}
              </div>
            </div>

            {/* Filters */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Filter size={14} className="text-indigo-500" /> Filtres
              </h3>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Statut</label>
                  <select
                    value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  >
                    <option value="all">Tous</option>
                    <option value="pending">En attente</option>
                    <option value="in_progress">En cours</option>
                    <option value="completed">Terminé</option>
                    <option value="cancelled">Annulé</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Ceinture</label>
                  <select
                    value={filterBelt}
                    onChange={e => setFilterBelt(e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  >
                    <option value="all">Toutes</option>
                    {BELT_GRADES.map(b => <option key={b}>{b}</option>)}
                  </select>
                </div>
                {discipline === 'casse' && (
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Difficulté</label>
                    <select
                      value={filterDifficulty}
                      onChange={e => setFilterDifficulty(e.target.value)}
                      className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                    >
                      <option value="all">Toutes</option>
                      {Object.entries(BOARD_DIFFICULTIES).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Summary */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Users size={14} className="text-indigo-500" /> Résumé
              </h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Athlètes approuvés</span>
                  <span className="font-semibold text-gray-800">{totalAthletes}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Catégories</span>
                  <span className="font-semibold text-gray-800">{totalGroups}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Matchs générés</span>
                  <span className="font-semibold text-indigo-600">{kpis.total}</span>
                </div>
              </div>
            </div>
          </div>

          {/* ── Main content ── */}
          <div className="lg:col-span-3 space-y-4">
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 size={32} className="animate-spin text-indigo-500" />
              </div>
            ) : groups.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                <Swords size={40} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500 font-medium">Aucune catégorie trouvée</p>
                <p className="text-sm text-gray-400 mt-1">
                  Sélectionnez une compétition avec des inscriptions approuvées pour générer les appariements.
                </p>
              </div>
            ) : (
              groups.map(grp => {
                const isPoomsae = discipline === 'poomsae';
                const pg = grp as PoomsaeCategoryGroup;
                const cg = grp as CasseCategoryGroup;
                const groupMatches = filteredPairings(grp.matches);
                const maxRound = groupMatches.reduce((mx, m) => Math.max(mx, m.round_number), 0);

                return (
                  <div key={grp.key} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                    {/* Group header */}
                    <button
                      onClick={() => toggleGroup(grp.key)}
                      className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        {grp.expanded ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
                        <div className="text-left">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-gray-800 text-sm">
                              {isPoomsae
                                ? `${pg.belt_grade} — ${REGISTRANT_TYPES[pg.registrant_type] || pg.registrant_type}`
                                : `${cg.belt_grade} — ${cg.weight_category}`}
                            </span>
                            {!isPoomsae && (
                              <span className="px-2 py-0.5 bg-orange-100 text-orange-700 text-xs rounded-full">
                                {BOARD_DIFFICULTIES[cg.board_difficulty] || cg.board_difficulty}
                              </span>
                            )}
                            <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded-full">
                              {grp.age_category}
                            </span>
                            <span className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded-full">
                              {grp.gender}
                            </span>
                          </div>
                          <p className="text-xs text-gray-400 mt-0.5">
                            {grp.athletes.length} athlète{grp.athletes.length > 1 ? 's' : ''} · {grp.matches.length} match{grp.matches.length > 1 ? 's' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {(['pending', 'in_progress', 'completed'] as MatchStatus[]).map(s => {
                          const cnt = grp.matches.filter(m => m.status === s).length;
                          if (!cnt) return null;
                          const cfg = STATUS_CONFIG[s];
                          return (
                            <span key={s} className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${cfg.color}`}>
                              {cfg.icon} {cnt}
                            </span>
                          );
                        })}
                      </div>
                    </button>

                    {grp.expanded && (
                      <div className="border-t border-gray-100">
                        {groupMatches.length === 0 ? (
                          <p className="text-sm text-gray-400 text-center py-6">
                            Aucun match — cliquez sur &quot;Générer les appariements&quot;
                          </p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                                <tr>
                                  <th className="px-4 py-2 text-left">Tour</th>
                                  <th className="px-4 py-2 text-left">Match</th>
                                  <th className="px-4 py-2 text-left">Athlète 1</th>
                                  <th className="px-4 py-2 text-left">Athlète 2</th>
                                  <th className="px-4 py-2 text-left">Tatami</th>
                                  <th className="px-4 py-2 text-left">Heure</th>
                                  <th className="px-4 py-2 text-left">Statut</th>
                                  <th className="px-4 py-2 text-left">Gagnant</th>
                                  <th className="px-4 py-2 text-left">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-50">
                                {groupMatches.map(m => {
                                  const isEditing = editingId === m.id;
                                  const cfg = STATUS_CONFIG[m.status];
                                  return (
                                    <tr key={m.id} className={`hover:bg-gray-50 ${m.is_bye ? 'opacity-60' : ''}`}>
                                      <td className="px-4 py-2 text-gray-500 text-xs">
                                        {roundLabel(m.format, m.round_number, maxRound)}
                                      </td>
                                      <td className="px-4 py-2 font-mono text-xs text-gray-500">#{m.match_number}</td>
                                      <td className="px-4 py-2">
                                        <div className="font-medium text-gray-800">{m.athlete1_name}</div>
                                        {m.athlete1_club && <div className="text-xs text-gray-400">{m.athlete1_club}</div>}
                                      </td>
                                      <td className="px-4 py-2">
                                        {m.is_bye ? (
                                          <span className="text-gray-400 italic text-xs">BYE</span>
                                        ) : (
                                          <>
                                            <div className="font-medium text-gray-800">{m.athlete2_name}</div>
                                            {m.athlete2_club && <div className="text-xs text-gray-400">{m.athlete2_club}</div>}
                                          </>
                                        )}
                                      </td>
                                      <td className="px-4 py-2">
                                        {isEditing ? (
                                          <select
                                            value={editFields.tatami || m.tatami}
                                            onChange={e => setEditFields(f => ({ ...f, tatami: e.target.value }))}
                                            className="text-xs border border-gray-200 rounded px-2 py-1 w-24"
                                          >
                                            {TATAMIS.map(t => <option key={t}>{t}</option>)}
                                          </select>
                                        ) : (
                                          <span className="flex items-center gap-1 text-xs text-gray-600">
                                            <MapPin size={10} className="text-indigo-400" /> {m.tatami}
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-4 py-2 text-xs text-gray-500">
                                        {formatTimeSlot(m.time_slot)}
                                      </td>
                                      <td className="px-4 py-2">
                                        {isEditing ? (
                                          <select
                                            value={editFields.status || m.status}
                                            onChange={e => setEditFields(f => ({ ...f, status: e.target.value as MatchStatus }))}
                                            className="text-xs border border-gray-200 rounded px-2 py-1"
                                          >
                                            {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                                              <option key={k} value={k}>{v.label}</option>
                                            ))}
                                          </select>
                                        ) : (
                                          <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${cfg.color}`}>
                                            {cfg.icon} {cfg.label}
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-4 py-2">
                                        {isEditing ? (
                                          <input
                                            type="text"
                                            value={editFields.winner_name || ''}
                                            onChange={e => setEditFields(f => ({ ...f, winner_name: e.target.value }))}
                                            placeholder="Gagnant"
                                            className="text-xs border border-gray-200 rounded px-2 py-1 w-28"
                                          />
                                        ) : (
                                          m.winner_name ? (
                                            <span className="flex items-center gap-1 text-xs text-green-700 font-medium">
                                              <Trophy size={10} /> {m.winner_name}
                                            </span>
                                          ) : <span className="text-gray-300 text-xs">—</span>
                                        )}
                                      </td>
                                      <td className="px-4 py-2">
                                        <div className="flex items-center gap-1">
                                          {isEditing ? (
                                            <>
                                              <button
                                                onClick={() => saveEdit(m.id)}
                                                className="p-1 text-green-600 hover:bg-green-50 rounded"
                                                title="Sauvegarder"
                                              >
                                                <Save size={14} />
                                              </button>
                                              <button
                                                onClick={() => setEditingId(null)}
                                                className="p-1 text-gray-400 hover:bg-gray-100 rounded"
                                                title="Annuler"
                                              >
                                                <X size={14} />
                                              </button>
                                            </>
                                          ) : (
                                            <>
                                              <button
                                                onClick={() => startEdit(m)}
                                                className="p-1 text-indigo-500 hover:bg-indigo-50 rounded"
                                                title="Modifier"
                                              >
                                                <Edit2 size={13} />
                                              </button>
                                              {m.status === 'pending' && !m.is_bye && (
                                                <button
                                                  onClick={() => updateStatus(m.id, 'in_progress')}
                                                  className="p-1 text-amber-500 hover:bg-amber-50 rounded"
                                                  title="Démarrer"
                                                >
                                                  <Play size={13} />
                                                </button>
                                              )}
                                              {m.status === 'in_progress' && (
                                                <button
                                                  onClick={() => updateStatus(m.id, 'completed')}
                                                  className="p-1 text-green-500 hover:bg-green-50 rounded"
                                                  title="Terminer"
                                                >
                                                  <CheckCircle2 size={13} />
                                                </button>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
