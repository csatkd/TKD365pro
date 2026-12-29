'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Trophy, RefreshCw, GripVertical, ArrowUpDown, Shuffle, CheckCircle2, Play, Users, Filter, LayoutGrid,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
}

interface KyorugiCategory {
  id: string;
  name: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
  format: string;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  category_id: string | null;
  round_name: string;
  match_number: number;
  tatami: number;
  scheduled_time: string | null;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  win_method: string;
  match_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

interface Athlete {
  id: string;
  name: string;
  club: string;
  seed: number;
  weight: number;
  gender: string;
  age_category: string;
  belt_grade: string;
}

// ─── Round order ──────────────────────────────────────────────────────────────
const ROUND_ORDER = ['Poules', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale'];

const statusConfig = {
  scheduled:   { label: 'Planifié',  color: 'bg-blue-100 text-blue-700',   dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',  color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500 animate-pulse' },
  completed:   { label: 'Terminé',   color: 'bg-green-100 text-green-700',  dot: 'bg-green-500' },
  cancelled:   { label: 'Annulé',    color: 'bg-gray-100 text-gray-500',    dot: 'bg-gray-400' },
};

// ─── Bracket Match Card ───────────────────────────────────────────────────────
function BracketMatchCard({
  match,
  compact = false,
}: {
  match: KyorugiMatch;
  compact?: boolean;
}) {
  const sc = statusConfig[match.match_status] ?? statusConfig.scheduled;
  const redWon = match.winner_side === 'red';
  const blueWon = match.winner_side === 'blue';

  return (
    <div className={`bg-white rounded-xl border transition-all duration-150 overflow-hidden ${
      match.match_status === 'in_progress' ?'border-orange-300 shadow-md shadow-orange-100'
        : match.match_status === 'completed' ?'border-green-200' :'border-navy-200'
    } ${compact ? 'text-xs' : 'text-sm'}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-navy-50 border-b border-navy-100">
        <span className="text-xs font-700 text-navy-500">#{match.match_number} · {match.round_name}</span>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
          <span className={`text-xs font-600 ${sc.color.split(' ')[1]}`}>{sc.label}</span>
        </div>
      </div>

      {/* Red corner */}
      <div className={`flex items-center justify-between px-3 py-2 border-b border-navy-50 ${redWon ? 'bg-red-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
          <div className="min-w-0">
            <p className={`font-700 truncate ${redWon ? 'text-red-700' : 'text-navy-700'} ${compact ? 'text-xs' : 'text-sm'}`}>
              {match.red_name || <span className="text-navy-300 italic">À déterminer</span>}
            </p>
            {!compact && <p className="text-xs text-navy-400 truncate">{match.red_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.red_penalties > 0 && (
            <span className="text-xs text-red-400 font-600">-{match.red_penalties}G</span>
          )}
          <span className={`font-800 ${compact ? 'text-base' : 'text-lg'} ${redWon ? 'text-red-600' : 'text-navy-600'}`}>
            {match.red_score}
          </span>
          {redWon && <Trophy size={12} className="text-yellow-500" />}
        </div>
      </div>

      {/* Blue corner */}
      <div className={`flex items-center justify-between px-3 py-2 ${blueWon ? 'bg-blue-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0" />
          <div className="min-w-0">
            <p className={`font-700 truncate ${blueWon ? 'text-blue-700' : 'text-navy-700'} ${compact ? 'text-xs' : 'text-sm'}`}>
              {match.blue_name || <span className="text-navy-300 italic">À déterminer</span>}
            </p>
            {!compact && <p className="text-xs text-navy-400 truncate">{match.blue_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.blue_penalties > 0 && (
            <span className="text-xs text-blue-400 font-600">-{match.blue_penalties}G</span>
          )}
          <span className={`font-800 ${compact ? 'text-base' : 'text-lg'} ${blueWon ? 'text-blue-600' : 'text-navy-600'}`}>
            {match.blue_score}
          </span>
          {blueWon && <Trophy size={12} className="text-yellow-500" />}
        </div>
      </div>

      {/* Win method */}
      {match.win_method && match.match_status === 'completed' && (
        <div className="px-3 py-1 bg-green-50 border-t border-green-100">
          <span className="text-xs text-green-600 font-600">{match.win_method}</span>
        </div>
      )}
    </div>
  );
}

// ─── Seeding Row (draggable) ──────────────────────────────────────────────────
function SeedRow({
  athlete,
  index,
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
}: {
  athlete: Athlete;
  index: number;
  onDragStart: (i: number) => void;
  onDragOver: (e: React.DragEvent, i: number) => void;
  onDrop: (i: number) => void;
  isDragging: boolean;
}) {
  return (
    <div
      draggable
      onDragStart={() => onDragStart(index)}
      onDragOver={(e) => { e.preventDefault(); onDragOver(e, index); }}
      onDrop={() => onDrop(index)}
      className={`flex items-center gap-3 p-3 rounded-xl border transition-all duration-150 cursor-grab active:cursor-grabbing ${
        isDragging ? 'opacity-40 border-primary-300 bg-primary-50' : 'border-navy-200 bg-white hover:border-primary-200 hover:bg-primary-50/30'
      }`}
    >
      <GripVertical size={16} className="text-navy-300 shrink-0" />
      <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 shrink-0 ${
        index === 0 ? 'bg-yellow-100 text-yellow-700' :
        index === 1 ? 'bg-gray-100 text-gray-600' :
        index === 2 ? 'bg-orange-100 text-orange-600': 'bg-navy-100 text-navy-600'
      }`}>
        {index + 1}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-700 text-navy-800 truncate">{athlete.name}</p>
        <p className="text-xs text-navy-400 truncate">{athlete.club}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-600">{athlete.weight}kg</span>
        <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${
          athlete.gender === 'H' ? 'bg-blue-100 text-blue-700' : 'bg-pink-100 text-pink-700'
        }`}>{athlete.gender}</span>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function KyorugiBracketPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [categories, setCategories] = useState<KyorugiCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<KyorugiCategory | null>(null);
  const [matches, setMatches] = useState<KyorugiMatch[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'bracket' | 'seeding'>('bracket');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [roundFilter, setRoundFilter] = useState<string>('all');

  // Drag state for seeding reorder
  const dragIndex = useRef<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start')
        .eq('comp_type', 'Kyorugi')
        .order('date_start', { ascending: false });
      if (data) {
        setCompetitions(data);
        if (data.length > 0) setSelectedComp(data[0]);
      }
    };
    fetchComps();
  }, []);

  // ── Fetch categories + matches ─────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const [catRes, matchRes] = await Promise.all([
      supabase.from('kyorugi_categories').select('*').eq('competition_id', selectedComp.id).order('weight_min'),
      supabase.from('kyorugi_matches').select('*').eq('competition_id', selectedComp.id).order('match_number'),
    ]);
    if (catRes.data) {
      setCategories(catRes.data);
      if (catRes.data.length > 0 && !selectedCategory) {
        setSelectedCategory(catRes.data[0]);
      }
    }
    if (matchRes.data) setMatches(matchRes.data);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Build athletes from registrations ─────────────────────────────────────
  useEffect(() => {
    if (!selectedComp || !selectedCategory) return;
    const fetchAthletes = async () => {
      const { data } = await supabase
        .from('kyorugi_registrations')
        .select('id, athlete_name, club_name, weight_category, athlete_gender, age_category, belt_grade')
        .eq('competition_id', selectedComp.id)
        .eq('registration_status', 'approved');

      if (data) {
        const filtered = data.filter((r: any) => {
          const w = parseFloat(r.weight_category?.replace(/[^0-9.]/g, '') || '0');
          return (
            r.athlete_gender === selectedCategory.gender ||
            selectedCategory.gender === 'Mixte'
          ) && w >= selectedCategory.weight_min && w <= selectedCategory.weight_max;
        });

        const mapped: Athlete[] = filtered.map((r: any, i: number) => ({
          id: r.id,
          name: r.athlete_name,
          club: r.club_name,
          seed: i + 1,
          weight: parseFloat(r.weight_category?.replace(/[^0-9.]/g, '') || '0'),
          gender: r.athlete_gender,
          age_category: r.age_category,
          belt_grade: r.belt_grade,
        }));

        // Auto-seed by weight ascending
        mapped.sort((a, b) => a.weight - b.weight);
        mapped.forEach((a, i) => { a.seed = i + 1; });
        setAthletes(mapped);
      }
    };
    fetchAthletes();
  }, [selectedComp, selectedCategory]);

  // ── Real-time ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase
      .channel(`bracket-${selectedComp.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, fetchData]);

  // ── Drag & Drop seeding ────────────────────────────────────────────────────
  const handleDragStart = (i: number) => {
    dragIndex.current = i;
    setDraggingIdx(i);
  };

  const handleDragOver = (e: React.DragEvent, i: number) => {
    e.preventDefault();
  };

  const handleDrop = (targetIdx: number) => {
    const fromIdx = dragIndex.current;
    if (fromIdx === null || fromIdx === targetIdx) {
      setDraggingIdx(null);
      dragIndex.current = null;
      return;
    }
    const updated = [...athletes];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(targetIdx, 0, moved);
    updated.forEach((a, i) => { a.seed = i + 1; });
    setAthletes(updated);
    dragIndex.current = null;
    setDraggingIdx(null);
  };

  const autoSeedByWeight = () => {
    const sorted = [...athletes].sort((a, b) => a.weight - b.weight);
    sorted.forEach((a, i) => { a.seed = i + 1; });
    setAthletes(sorted);
  };

  const shuffleSeeds = () => {
    const shuffled = [...athletes];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    shuffled.forEach((a, i) => { a.seed = i + 1; });
    setAthletes(shuffled);
  };

  // ── Derived data ───────────────────────────────────────────────────────────
  const categoryMatches = matches.filter(
    (m) => !selectedCategory || m.category_id === selectedCategory.id
  );

  const filteredMatches = roundFilter === 'all'
    ? categoryMatches
    : categoryMatches.filter((m) => m.round_name === roundFilter);

  const rounds = ROUND_ORDER.filter((r) =>
    categoryMatches.some((m) => m.round_name === r)
  );

  const matchesByRound = rounds.reduce<Record<string, KyorugiMatch[]>>((acc, r) => {
    acc[r] = categoryMatches.filter((m) => m.round_name === r);
    return acc;
  }, {});

  const totalMatches = categoryMatches.length;
  const completedMatches = categoryMatches.filter((m) => m.match_status === 'completed').length;
  const inProgressMatches = categoryMatches.filter((m) => m.match_status === 'in_progress').length;
  const progressPct = totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0;

  const finaleMatch = categoryMatches.find((m) => m.round_name === 'Finale' && m.match_status === 'completed');
  const petiteFinaleMatch = categoryMatches.find((m) => m.round_name === 'Petite finale' && m.match_status === 'completed');

  if (guardLoading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">Vérification des autorisations…</div>;
  }
  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Swords size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Tableau de Compétition Kyorugi</h1>
                {inProgressMatches > 0 && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-300 text-xs font-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
                    {inProgressMatches} en cours
                  </span>
                )}
              </div>
              <p className="text-navy-300 text-sm">Visualisation des tableaux, têtes de série et résultats par catégorie</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp?.id || ''}
                onChange={(e) => {
                  const comp = competitions.find((c) => c.id === e.target.value) || null;
                  setSelectedComp(comp);
                  setSelectedCategory(null);
                }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Sélectionner une compétition...</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={fetchData}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 lg:py-8">
        {!selectedComp ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
            <Swords size={48} className="text-navy-200 mx-auto mb-4" />
            <p className="text-navy-500 font-600 text-lg mb-1">Sélectionnez une compétition</p>
            <p className="text-navy-400 text-sm">Choisissez une compétition Kyorugi pour afficher le tableau</p>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Left Sidebar — Categories */}
            <div className="lg:w-64 xl:w-72 shrink-0 space-y-4">
              <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm overflow-hidden">
                <div className="p-4 border-b border-navy-100 flex items-center gap-2">
                  <Filter size={13} className="text-navy-400" />
                  <p className="text-sm font-700 text-navy-800">Catégories</p>
                </div>
                <div className="p-2">
                  {categories.length === 0 && !loading && (
                    <p className="text-xs text-navy-400 text-center py-4">Aucune catégorie</p>
                  )}
                  {categories.map((cat) => {
                    const catMatchCount = matches.filter((m) => m.category_id === cat.id).length;
                    const catDone = matches.filter((m) => m.category_id === cat.id && m.match_status === 'completed').length;
                    return (
                      <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat)}
                        className={`w-full text-left px-3 py-3 rounded-xl transition-all duration-150 mb-1 ${
                          selectedCategory?.id === cat.id
                            ? 'bg-primary-50 border border-primary-200' :'hover:bg-navy-50 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className={`text-sm font-700 truncate ${selectedCategory?.id === cat.id ? 'text-primary-700' : 'text-navy-800'}`}>
                            {cat.name}
                          </p>
                          <span className={`px-1.5 py-0.5 rounded-full text-xs font-600 shrink-0 ${
                            cat.gender === 'H' ? 'bg-blue-100 text-blue-700' :
                            cat.gender === 'F'? 'bg-pink-100 text-pink-700' : 'bg-purple-100 text-purple-700'
                          }`}>{cat.gender}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-navy-400">
                          <span>{cat.weight_min}–{cat.weight_max === 999 ? '+' : cat.weight_max}kg</span>
                          {catMatchCount > 0 && (
                            <span className="font-600">{catDone}/{catMatchCount}</span>
                          )}
                        </div>
                        {catMatchCount > 0 && (
                          <div className="mt-1.5 h-1 rounded-full bg-navy-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary-500 transition-all duration-500"
                              style={{ width: `${Math.round((catDone / catMatchCount) * 100)}%` }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Podium (if finale done) */}
              {finaleMatch && (
                <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <Trophy size={15} className="text-yellow-500" />
                    <p className="text-sm font-700 text-navy-800">Podium</p>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-yellow-50 border border-yellow-200">
                      <span className="text-base">🥇</span>
                      <div className="min-w-0">
                        <p className="text-xs font-700 text-navy-800 truncate">
                          {finaleMatch.winner_side === 'red' ? finaleMatch.red_name : finaleMatch.blue_name}
                        </p>
                        <p className="text-xs text-navy-400 truncate">
                          {finaleMatch.winner_side === 'red' ? finaleMatch.red_club : finaleMatch.blue_club}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-gray-50 border border-gray-200">
                      <span className="text-base">🥈</span>
                      <div className="min-w-0">
                        <p className="text-xs font-700 text-navy-800 truncate">
                          {finaleMatch.winner_side === 'red' ? finaleMatch.blue_name : finaleMatch.red_name}
                        </p>
                        <p className="text-xs text-navy-400 truncate">
                          {finaleMatch.winner_side === 'red' ? finaleMatch.blue_club : finaleMatch.red_club}
                        </p>
                      </div>
                    </div>
                    {petiteFinaleMatch && (
                      <div className="flex items-center gap-2 p-2 rounded-xl bg-orange-50 border border-orange-200">
                        <span className="text-base">🥉</span>
                        <div className="min-w-0">
                          <p className="text-xs font-700 text-navy-800 truncate">
                            {petiteFinaleMatch.winner_side === 'red' ? petiteFinaleMatch.red_name : petiteFinaleMatch.blue_name}
                          </p>
                          <p className="text-xs text-navy-400 truncate">
                            {petiteFinaleMatch.winner_side === 'red' ? petiteFinaleMatch.red_club : petiteFinaleMatch.blue_club}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Main Content */}
            <div className="flex-1 min-w-0">
              {/* KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                {[
                  { label: 'Total matchs', value: totalMatches, icon: Swords, color: 'bg-navy-50 text-navy-700' },
                  { label: 'Terminés', value: completedMatches, icon: CheckCircle2, color: 'bg-green-50 text-green-700' },
                  { label: 'En cours', value: inProgressMatches, icon: Play, color: 'bg-orange-50 text-orange-700' },
                  { label: 'Athlètes', value: athletes.length, icon: Users, color: 'bg-blue-50 text-blue-700' },
                ].map((kpi) => {
                  const KpiIcon = kpi.icon;
                  return (
                    <div key={kpi.label} className={`rounded-2xl p-4 ${kpi.color} border border-current/10`}>
                      <div className="flex items-center gap-2 mb-1">
                        <KpiIcon size={15} />
                        <span className="text-xs font-600">{kpi.label}</span>
                      </div>
                      <p className="text-2xl font-800">{kpi.value}</p>
                    </div>
                  );
                })}
              </div>

              {/* Progress bar */}
              {totalMatches > 0 && (
                <div className="bg-white rounded-2xl border border-navy-200 p-4 mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-700 text-navy-700">Progression de la compétition</p>
                    <span className="text-sm font-800 text-primary-600">{progressPct}%</span>
                  </div>
                  <div className="h-3 rounded-full bg-navy-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-600 transition-all duration-700"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-navy-400 mt-1.5">{completedMatches} / {totalMatches} matchs terminés</p>
                </div>
              )}

              {/* Tabs */}
              <div className="flex items-center gap-2 mb-5 flex-wrap">
                <div className="flex gap-1 bg-white rounded-xl border border-navy-200 p-1">
                  {[
                    { key: 'bracket', label: 'Tableau', icon: LayoutGrid },
                    { key: 'seeding', label: 'Têtes de série', icon: ArrowUpDown },
                  ].map((t) => {
                    const TabIcon = t.icon;
                    return (
                      <button
                        key={t.key}
                        onClick={() => setActiveTab(t.key as any)}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-all ${
                          activeTab === t.key ? 'bg-primary-600 text-white shadow-sm' : 'text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        <TabIcon size={14} />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {activeTab === 'bracket' && rounds.length > 0 && (
                  <div className="flex gap-1 flex-wrap ml-auto">
                    <button
                      onClick={() => setRoundFilter('all')}
                      className={`px-3 py-2 rounded-lg text-xs font-600 border transition-all ${
                        roundFilter === 'all' ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'
                      }`}
                    >
                      Tous les tours
                    </button>
                    {rounds.map((r) => (
                      <button
                        key={r}
                        onClick={() => setRoundFilter(r)}
                        className={`px-3 py-2 rounded-lg text-xs font-600 border transition-all ${
                          roundFilter === r ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* ── Bracket Tab ── */}
              {activeTab === 'bracket' && (
                <>
                  {categoryMatches.length === 0 && !loading && (
                    <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
                      <Swords size={40} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-navy-500 font-600">Aucun match pour cette catégorie</p>
                      <p className="text-navy-400 text-sm mt-1">Créez les matchs depuis la page Gestion Kyorugi</p>
                    </div>
                  )}

                  {/* Bracket by rounds */}
                  {roundFilter === 'all' && rounds.length > 0 && (
                    <div className="overflow-x-auto pb-4">
                      <div className="flex gap-6 min-w-max">
                        {rounds.map((round) => {
                          const roundMatches = matchesByRound[round] || [];
                          return (
                            <div key={round} className="flex flex-col gap-4" style={{ minWidth: '260px' }}>
                              {/* Round header */}
                              <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-700 text-sm ${
                                round === 'Finale' ? 'bg-yellow-100 text-yellow-800 border border-yellow-200' :
                                round === 'Demi-finales'? 'bg-primary-100 text-primary-800 border border-primary-200' : 'bg-navy-100 text-navy-700 border border-navy-200'
                              }`}>
                                {round === 'Finale' && <Trophy size={15} className="text-yellow-600" />}
                                {round}
                                <span className="ml-auto text-xs font-600 opacity-70">{roundMatches.length} match{roundMatches.length > 1 ? 's' : ''}</span>
                              </div>

                              {/* Matches in this round */}
                              <div className="flex flex-col gap-3">
                                {roundMatches.map((match) => (
                                  <BracketMatchCard key={match.id} match={match} />
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Filtered single round */}
                  {roundFilter !== 'all' && (
                    <div className="space-y-3">
                      {filteredMatches.map((match) => (
                        <BracketMatchCard key={match.id} match={match} />
                      ))}
                      {filteredMatches.length === 0 && (
                        <div className="bg-white rounded-2xl border border-navy-100 p-8 text-center text-sm text-navy-400">
                          Aucun match pour ce tour
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* ── Seeding Tab ── */}
              {activeTab === 'seeding' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <h2 className="font-700 text-navy-800">Têtes de série</h2>
                      <p className="text-xs text-navy-400 mt-0.5">
                        Glissez-déposez pour réordonner manuellement · {athletes.length} athlète(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={autoSeedByWeight}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-50 text-primary-700 text-sm font-600 border border-primary-200 hover:bg-primary-100 transition-all"
                      >
                        <ArrowUpDown size={14} />
                        Trier par poids
                      </button>
                      <button
                        onClick={shuffleSeeds}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-100 text-navy-700 text-sm font-600 border border-navy-200 hover:bg-navy-200 transition-all"
                      >
                        <Shuffle size={14} />
                        Mélanger
                      </button>
                    </div>
                  </div>

                  {athletes.length === 0 && (
                    <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                      <Users size={36} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-navy-500 font-600">Aucun athlète inscrit</p>
                      <p className="text-navy-400 text-sm mt-1">
                        Les athlètes approuvés dans cette catégorie de poids apparaîtront ici
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    {athletes.map((athlete, idx) => (
                      <SeedRow
                        key={athlete.id}
                        athlete={athlete}
                        index={idx}
                        onDragStart={handleDragStart}
                        onDragOver={handleDragOver}
                        onDrop={handleDrop}
                        isDragging={draggingIdx === idx}
                      />
                    ))}
                  </div>

                  {athletes.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                      <div className="flex items-start gap-2">
                        <ArrowUpDown size={15} className="text-blue-500 mt-0.5 shrink-0" />
                        <div>
                          <p className="text-sm font-600 text-blue-700">Têtes de série automatiques</p>
                          <p className="text-xs text-blue-600 mt-0.5">
                            Le classement est calculé automatiquement par poids croissant. Vous pouvez réordonner manuellement par glisser-déposer.
                            Le numéro de tête de série est mis à jour en temps réel.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
