'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import {
  Calendar, MapPin, Plus, Trash2, Edit2, Save, X, Loader2,
  Swords, Star, Zap, Search, Shield, LayoutGrid, Wand2,
  ChevronDown, ChevronRight, Clock, RefreshCw, CheckCircle2,
  AlertCircle, Users
} from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'postponed' | 'cancelled';
type ViewMode = 'calendar' | 'list';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
}

interface BracketPool {
  id: string;
  pool_label: string;
  discipline: Discipline;
  age_category: string;
  gender: string;
  weight_min: number | null;
  weight_max: number | null;
  bracket_status: string;
  athlete_count: number;
}

interface BracketConfigPool {
  id: string;
  pool_label: string;
  discipline: string;
  age_category: string | null;
  gender: string | null;
  ring_number: number | null;
  athlete_count: number;
  pool_status: string;
  bracket_config_id: string;
  seeds: BracketPoolSeed[];
}

interface BracketPoolSeed {
  id: string;
  athlete_name: string;
  athlete_club: string | null;
  seed_number: number;
  belt_rank: string | null;
  ranking_points: number;
  is_bye: boolean;
  is_withdrawn: boolean;
}

interface ScheduledMatch {
  id: string;
  competition_id: string;
  bracket_session_id: string | null;
  pool_label: string;
  discipline: Discipline;
  ring_number: string;
  match_date: string;
  match_time: string;
  round_label: string;
  match_number: number;
  athlete_a_name: string;
  athlete_a_club: string;
  athlete_b_name: string;
  athlete_b_club: string;
  status: MatchStatus;
  notes: string;
  created_by: string | null;
}

interface MatchFormData {
  competition_id: string;
  bracket_session_id: string;
  pool_label: string;
  discipline: Discipline;
  ring_number: string;
  match_date: string;
  match_time: string;
  round_label: string;
  match_number: number;
  athlete_a_name: string;
  athlete_a_club: string;
  athlete_b_name: string;
  athlete_b_club: string;
  status: MatchStatus;
  notes: string;
}

interface AutoGenConfig {
  startDate: string;
  startTime: string;
  matchDurationMinutes: number;
  breakBetweenMatchesMinutes: number;
  ringsToUse: number;
  roundLabel: string;
  selectedPoolIds: string[];
  clearExisting: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { value: Discipline; label: string; color: string; bg: string; border: string; icon: React.ReactNode }[] = [
  { value: 'kyorugi', label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  { value: 'poomsae', label: 'Poomsae',  color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={13} /> },
  { value: 'casse',   label: 'Cassé',    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={13} /> },
];

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
  scheduled:   { label: 'Planifié',    color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',    color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  completed:   { label: 'Terminé',     color: 'text-slate-600',   bg: 'bg-slate-100',  border: 'border-slate-200',   dot: 'bg-slate-400' },
  postponed:   { label: 'Reporté',     color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200',   dot: 'bg-amber-500' },
  cancelled:   { label: 'Annulé',      color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200',     dot: 'bg-red-500' },
};

const ROUND_OPTIONS = [
  'Tour de qualification', 'Huitièmes de finale', 'Quarts de finale',
  'Demi-finales', 'Finale Bronze', 'Finale', 'Repêchage'
];

const RING_OPTIONS = Array.from({ length: 12 }, (_, i) => `Ring ${i + 1}`);

const EMPTY_FORM: MatchFormData = {
  competition_id: '',
  bracket_session_id: '',
  pool_label: '',
  discipline: 'kyorugi',
  ring_number: 'Ring 1',
  match_date: new Date().toISOString().split('T')[0],
  match_time: '09:00',
  round_label: 'Tour de qualification',
  match_number: 1,
  athlete_a_name: '',
  athlete_a_club: '',
  athlete_b_name: '',
  athlete_b_club: '',
  status: 'scheduled',
  notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getDisciplineConfig(d: Discipline) {
  return DISCIPLINES.find(x => x.value === d) ?? DISCIPLINES[0];
}

function groupByDate(matches: ScheduledMatch[]): Record<string, ScheduledMatch[]> {
  return matches.reduce((acc, m) => {
    const key = m.match_date;
    if (!acc[key]) acc[key] = [];
    acc[key].push(m);
    return acc;
  }, {} as Record<string, ScheduledMatch[]>);
}

function groupByRing(matches: ScheduledMatch[]): Record<string, ScheduledMatch[]> {
  return matches.reduce((acc, m) => {
    const key = m.ring_number;
    if (!acc[key]) acc[key] = [];
    acc[key].push(m);
    return acc;
  }, {} as Record<string, ScheduledMatch[]>);
}

/** Add minutes to a HH:MM string, returns new HH:MM */
function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

/**
 * Generate match pairings from a seeded list.
 * Standard bracket seeding: seed 1 vs seed N, seed 2 vs seed N-1, etc.
 */
function generatePairings(seeds: BracketPoolSeed[]): Array<[BracketPoolSeed, BracketPoolSeed]> {
  const active = seeds
    .filter(s => !s.is_withdrawn && !s.is_bye)
    .sort((a, b) => a.seed_number - b.seed_number);

  const pairs: Array<[BracketPoolSeed, BracketPoolSeed]> = [];
  let lo = 0;
  let hi = active.length - 1;
  while (lo < hi) {
    pairs.push([active[lo], active[hi]]);
    lo++;
    hi--;
  }
  return pairs;
}

// ─── Auto-Generate Modal ──────────────────────────────────────────────────────

interface AutoGenerateModalProps {
  competitionId: string;
  onClose: () => void;
  onGenerated: () => void;
  userId: string | null;
}

function AutoGenerateModal({ competitionId, onClose, onGenerated, userId }: AutoGenerateModalProps) {
  const supabase = createClient();
  const { showToast } = useToast();

  const [pools, setPools] = useState<BracketConfigPool[]>([]);
  const [loadingPools, setLoadingPools] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generationResult, setGenerationResult] = useState<{ total: number; pools: number } | null>(null);
  const [expandedPool, setExpandedPool] = useState<string | null>(null);

  const [config, setConfig] = useState<AutoGenConfig>({
    startDate: new Date().toISOString().split('T')[0],
    startTime: '09:00',
    matchDurationMinutes: 8,
    breakBetweenMatchesMinutes: 2,
    ringsToUse: 2,
    roundLabel: 'Tour de qualification',
    selectedPoolIds: [],
    clearExisting: false,
  });

  // Fetch bracket_pools with seeds from bracket_configs
  useEffect(() => {
    async function load() {
      setLoadingPools(true);
      try {
        // Get bracket_configs for this competition
        const { data: configs } = await supabase
          .from('bracket_configs')
          .select('id, discipline, category_name, config_status')
          .eq('competition_id', competitionId);

        if (!configs || configs.length === 0) {
          // Fallback: try bracket_generation_sessions
          const { data: sessions } = await supabase
            .from('bracket_generation_sessions')
            .select('id, pool_label, discipline, age_category, gender, athlete_count, bracket_status')
            .eq('competition_id', competitionId);

          if (sessions && sessions.length > 0) {
            // For each session, fetch bracket_athlete_seeds
            const poolsWithSeeds: BracketConfigPool[] = await Promise.all(
              sessions.map(async (s: any) => {
                const { data: seeds } = await supabase
                  .from('bracket_athlete_seeds')
                  .select('id, athlete_name, athlete_club, seed_number, belt_rank, is_bye')
                  .eq('session_id', s.id)
                  .order('seed_number', { ascending: true });

                return {
                  id: s.id,
                  pool_label: s.pool_label,
                  discipline: s.discipline,
                  age_category: s.age_category,
                  gender: s.gender,
                  ring_number: null,
                  athlete_count: s.athlete_count,
                  pool_status: s.bracket_status,
                  bracket_config_id: s.id,
                  seeds: (seeds ?? []).map((seed: any) => ({
                    ...seed,
                    ranking_points: 0,
                    is_withdrawn: false,
                  })),
                } as BracketConfigPool;
              })
            );
            setPools(poolsWithSeeds);
          }
          setLoadingPools(false);
          return;
        }

        // Get all pools for these configs
        const configIds = configs.map((c: any) => c.id);
        const { data: bpools } = await supabase
          .from('bracket_pools')
          .select('id, pool_label, discipline, age_category, gender, ring_number, athlete_count, pool_status, bracket_config_id')
          .in('bracket_config_id', configIds)
          .order('pool_number', { ascending: true });

        if (!bpools || bpools.length === 0) {
          setPools([]);
          setLoadingPools(false);
          return;
        }

        // Fetch seeds for each pool
        const poolsWithSeeds: BracketConfigPool[] = await Promise.all(
          bpools.map(async (p: any) => {
            const { data: seeds } = await supabase
              .from('bracket_pool_seeds')
              .select('id, athlete_name, athlete_club, seed_number, belt_rank, ranking_points, is_bye, is_withdrawn')
              .eq('pool_id', p.id)
              .order('seed_number', { ascending: true });

            return {
              ...p,
              seeds: seeds ?? [],
            } as BracketConfigPool;
          })
        );

        setPools(poolsWithSeeds);
      } catch (e: any) {
        console.log('AutoGenerate load error:', e.message);
      } finally {
        setLoadingPools(false);
      }
    }
    load();
  }, [competitionId, supabase]);

  const togglePool = (poolId: string) => {
    setConfig(c => ({
      ...c,
      selectedPoolIds: c.selectedPoolIds.includes(poolId)
        ? c.selectedPoolIds.filter(id => id !== poolId)
        : [...c.selectedPoolIds, poolId],
    }));
  };

  const selectAll = () => setConfig(c => ({ ...c, selectedPoolIds: pools.map(p => p.id) }));
  const deselectAll = () => setConfig(c => ({ ...c, selectedPoolIds: [] }));

  const handleGenerate = async () => {
    if (config.selectedPoolIds.length === 0) {
      showToast('Sélectionnez au moins un pool.', 'error');
      return;
    }

    setGenerating(true);
    try {
      const selectedPools = pools.filter(p => config.selectedPoolIds.includes(p.id));

      // Optionally clear existing scheduled matches
      if (config.clearExisting) {
        await supabase
          .from('tournament_match_calendar')
          .delete()
          .eq('competition_id', competitionId)
          .eq('status', 'scheduled');
      }

      const matchesToInsert: any[] = [];
      let globalMatchNumber = 1;

      // Ring-time tracker: for each ring, track current time slot
      const ringTimeMap: Record<number, string> = {};
      for (let r = 1; r <= config.ringsToUse; r++) {
        ringTimeMap[r] = config.startTime;
      }

      // Distribute pools across rings round-robin
      selectedPools.forEach((pool, poolIndex) => {
        const pairings = generatePairings(pool.seeds);
        if (pairings.length === 0) return;

        pairings.forEach((pair, pairIndex) => {
          // Assign ring round-robin
          const ringIndex = ((poolIndex + pairIndex) % config.ringsToUse) + 1;
          const currentTime = ringTimeMap[ringIndex];

          matchesToInsert.push({
            competition_id: competitionId,
            bracket_session_id: null,
            pool_label: pool.pool_label,
            discipline: pool.discipline,
            ring_number: `Ring ${ringIndex}`,
            match_date: config.startDate,
            match_time: currentTime,
            round_label: config.roundLabel,
            match_number: globalMatchNumber++,
            athlete_a_name: pair[0].athlete_name,
            athlete_a_club: pair[0].athlete_club ?? '',
            athlete_b_name: pair[1].athlete_name,
            athlete_b_club: pair[1].athlete_club ?? '',
            status: 'scheduled',
            notes: `Seed #${pair[0].seed_number} vs Seed #${pair[1].seed_number}`,
            created_by: userId,
          });

          // Advance ring time
          ringTimeMap[ringIndex] = addMinutes(
            currentTime,
            config.matchDurationMinutes + config.breakBetweenMatchesMinutes
          );
        });
      });

      if (matchesToInsert.length === 0) {
        showToast('Aucun appariement généré. Vérifiez que les pools ont des athlètes seedés.', 'error');
        setGenerating(false);
        return;
      }

      // Insert in batches of 50
      const batchSize = 50;
      for (let i = 0; i < matchesToInsert.length; i += batchSize) {
        const batch = matchesToInsert.slice(i, i + batchSize);
        const { error } = await supabase.from('tournament_match_calendar').insert(batch);
        if (error) {
          showToast(`Erreur lors de l'insertion: ${error.message}`, 'error');
          setGenerating(false);
          return;
        }
      }

      setGenerationResult({ total: matchesToInsert.length, pools: selectedPools.length });
      showToast(`${matchesToInsert.length} matchs générés avec succès !`, 'success');
      onGenerated();
    } catch (e: any) {
      showToast('Erreur inattendue lors de la génération.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const totalPairings = pools
    .filter(p => config.selectedPoolIds.includes(p.id))
    .reduce((sum, p) => sum + generatePairings(p.seeds).length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <Wand2 size={16} className="text-blue-600" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Génération automatique des matchs</h2>
              <p className="text-xs text-slate-500">Appariements depuis les pools seedés</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {generationResult ? (
            /* Success state */
            <div className="text-center py-8">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 size={32} className="text-emerald-600" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">Génération réussie !</h3>
              <p className="text-slate-600 text-sm">
                <span className="font-semibold text-emerald-700">{generationResult.total} matchs</span> générés depuis{' '}
                <span className="font-semibold">{generationResult.pools} pools</span>
              </p>
              <button
                onClick={onClose}
                className="mt-6 px-6 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 transition-colors"
              >
                Voir le calendrier
              </button>
            </div>
          ) : (
            <>
              {/* Schedule Config */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">
                  Configuration du planning
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Date de début</label>
                    <input
                      type="date"
                      value={config.startDate}
                      onChange={e => setConfig(c => ({ ...c, startDate: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Heure de début</label>
                    <input
                      type="time"
                      value={config.startTime}
                      onChange={e => setConfig(c => ({ ...c, startTime: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Durée match (min)</label>
                    <input
                      type="number"
                      min={3}
                      max={60}
                      value={config.matchDurationMinutes}
                      onChange={e => setConfig(c => ({ ...c, matchDurationMinutes: parseInt(e.target.value) || 8 }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Pause entre matchs (min)</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={config.breakBetweenMatchesMinutes}
                      onChange={e => setConfig(c => ({ ...c, breakBetweenMatchesMinutes: parseInt(e.target.value) || 2 }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Nombre de rings</label>
                    <select
                      value={config.ringsToUse}
                      onChange={e => setConfig(c => ({ ...c, ringsToUse: parseInt(e.target.value) }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {[1, 2, 3, 4, 5, 6, 8].map(n => (
                        <option key={n} value={n}>{n} ring{n > 1 ? 's' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Tour / Round</label>
                    <select
                      value={config.roundLabel}
                      onChange={e => setConfig(c => ({ ...c, roundLabel: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {ROUND_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="clearExisting"
                    checked={config.clearExisting}
                    onChange={e => setConfig(c => ({ ...c, clearExisting: e.target.checked }))}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="clearExisting" className="text-xs text-slate-600">
                    Supprimer les matchs &quot;planifiés&quot; existants avant génération
                  </label>
                </div>
              </div>

              {/* Pool Selection */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Pools à inclure
                  </h3>
                  <div className="flex gap-2">
                    <button onClick={selectAll} className="text-xs text-blue-600 hover:underline">Tout sélectionner</button>
                    <span className="text-slate-300">|</span>
                    <button onClick={deselectAll} className="text-xs text-slate-500 hover:underline">Désélectionner</button>
                  </div>
                </div>

                {loadingPools ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 size={20} className="animate-spin text-blue-500" />
                    <span className="ml-2 text-sm text-slate-500">Chargement des pools...</span>
                  </div>
                ) : pools.length === 0 ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
                    <AlertCircle size={16} className="text-amber-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-amber-800">Aucun pool trouvé</p>
                      <p className="text-xs text-amber-600 mt-0.5">
                        Créez d&apos;abord des pools de brackets avec des athlètes seedés dans la configuration de bracket.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {pools.map(pool => {
                      const isSelected = config.selectedPoolIds.includes(pool.id);
                      const pairings = generatePairings(pool.seeds);
                      const disc = getDisciplineConfig(pool.discipline as Discipline);
                      const isExpanded = expandedPool === pool.id;

                      return (
                        <div
                          key={pool.id}
                          className={`rounded-lg border transition-colors ${isSelected ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white'}`}
                        >
                          <div className="flex items-center gap-3 p-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => togglePool(pool.id)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${disc.bg} ${disc.color} ${disc.border} border`}>
                              {disc.icon} {disc.label}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold text-slate-800 truncate">{pool.pool_label}</div>
                              <div className="text-xs text-slate-500">
                                {pool.seeds.length} athlètes · {pairings.length} appariements générés
                              </div>
                            </div>
                            {pool.seeds.length > 0 && (
                              <button
                                onClick={() => setExpandedPool(isExpanded ? null : pool.id)}
                                className="p-1 rounded hover:bg-slate-200 text-slate-400"
                              >
                                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                              </button>
                            )}
                          </div>

                          {isExpanded && pool.seeds.length > 0 && (
                            <div className="border-t border-slate-200 px-3 pb-3 pt-2">
                              <p className="text-xs font-medium text-slate-500 mb-2">Appariements prévus (seed 1 vs seed N):</p>
                              <div className="space-y-1">
                                {generatePairings(pool.seeds).map((pair, i) => (
                                  <div key={i} className="flex items-center gap-2 text-xs text-slate-700">
                                    <span className="w-4 text-slate-400 font-mono">{i + 1}.</span>
                                    <span className="font-medium">{pair[0].athlete_name}</span>
                                    <span className="text-slate-400 text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                                      #{pair[0].seed_number}
                                    </span>
                                    <span className="text-slate-400">vs</span>
                                    <span className="font-medium">{pair[1].athlete_name}</span>
                                    <span className="text-slate-400 text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                                      #{pair[1].seed_number}
                                    </span>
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

              {/* Summary */}
              {config.selectedPoolIds.length > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                    <Users size={14} className="text-blue-600" />
                  </div>
                  <div className="text-sm text-blue-800">
                    <span className="font-bold">{totalPairings} matchs</span> seront générés depuis{' '}
                    <span className="font-bold">{config.selectedPoolIds.length} pool(s)</span> sur{' '}
                    <span className="font-bold">{config.ringsToUse} ring(s)</span> à partir de{' '}
                    <span className="font-bold">{config.startTime}</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!generationResult && (
          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
            <button
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={handleGenerate}
              disabled={generating || config.selectedPoolIds.length === 0 || totalPairings === 0}
              className="flex items-center gap-2 px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {generating ? (
                <><Loader2 size={14} className="animate-spin" /> Génération en cours...</>
              ) : (
                <><Wand2 size={14} /> Générer {totalPairings > 0 ? `${totalPairings} matchs` : 'les matchs'}</>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function TournamentMatchCalendarPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const supabase = createClient();

  // State
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [bracketPools, setBracketPools] = useState<BracketPool[]>([]);
  const [matches, setMatches] = useState<ScheduledMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [poolsLoading, setPoolsLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [showForm, setShowForm] = useState(false);
  const [showAutoGenModal, setShowAutoGenModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MatchFormData>({ ...EMPTY_FORM });

  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'all'>('all');
  const [filterRing, setFilterRing] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<MatchStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, city')
        .order('date_start', { ascending: false })
        .limit(30);
      if (error) { console.log('competitions fetch error:', error.message); return; }
      setCompetitions(data ?? []);
      if (data && data.length > 0 && !selectedCompetition) {
        setSelectedCompetition(data[0].id);
      }
    } catch (e: any) { console.log('fetchCompetitions error:', e.message); }
  }, [supabase, selectedCompetition]);

  const fetchBracketPools = useCallback(async (compId: string) => {
    if (!compId) return;
    setPoolsLoading(true);
    try {
      const { data, error } = await supabase
        .from('bracket_generation_sessions')
        .select('id, pool_label, discipline, age_category, gender, weight_min, weight_max, bracket_status, athlete_count')
        .eq('competition_id', compId)
        .order('created_at', { ascending: true });
      if (error) { console.log('pools fetch error:', error.message); return; }
      setBracketPools(data ?? []);
    } catch (e: any) { console.log('fetchBracketPools error:', e.message); }
    finally { setPoolsLoading(false); }
  }, [supabase]);

  const fetchMatches = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('tournament_match_calendar')
        .select('*')
        .eq('competition_id', compId)
        .order('match_date', { ascending: true })
        .order('match_time', { ascending: true });
      if (error) { console.log('matches fetch error:', error.message); return; }
      setMatches(data ?? []);
    } catch (e: any) { console.log('fetchMatches error:', e.message); }
    finally { setLoading(false); }
  }, [supabase]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  useEffect(() => {
    if (selectedCompetition) {
      fetchBracketPools(selectedCompetition);
      fetchMatches(selectedCompetition);
      setForm(f => ({ ...f, competition_id: selectedCompetition }));
    }
  }, [selectedCompetition, fetchBracketPools, fetchMatches]);

  // ─── CRUD ───────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!form.competition_id || !form.pool_label || !form.athlete_a_name || !form.athlete_b_name) {
      showToast('Veuillez remplir tous les champs obligatoires.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        competition_id: form.competition_id,
        bracket_session_id: form.bracket_session_id || null,
        pool_label: form.pool_label,
        discipline: form.discipline,
        ring_number: form.ring_number,
        match_date: form.match_date,
        match_time: form.match_time,
        round_label: form.round_label,
        match_number: form.match_number,
        athlete_a_name: form.athlete_a_name,
        athlete_a_club: form.athlete_a_club,
        athlete_b_name: form.athlete_b_name,
        athlete_b_club: form.athlete_b_club,
        status: form.status,
        notes: form.notes,
        created_by: user?.id ?? null,
      };

      if (editingId) {
        const { error } = await supabase
          .from('tournament_match_calendar')
          .update(payload)
          .eq('id', editingId);
        if (error) { showToast('Erreur lors de la mise à jour.', 'error'); return; }
        showToast('Match mis à jour avec succès.', 'success');
      } else {
        const { error } = await supabase
          .from('tournament_match_calendar')
          .insert(payload);
        if (error) { showToast('Erreur lors de la création.', 'error'); return; }
        showToast('Match planifié avec succès.', 'success');
      }

      setShowForm(false);
      setEditingId(null);
      setForm({ ...EMPTY_FORM, competition_id: selectedCompetition });
      fetchMatches(selectedCompetition);
    } catch (e: any) { showToast('Erreur inattendue.', 'error'); }
    finally { setSaving(false); }
  };

  const handleEdit = (match: ScheduledMatch) => {
    setForm({
      competition_id: match.competition_id,
      bracket_session_id: match.bracket_session_id ?? '',
      pool_label: match.pool_label,
      discipline: match.discipline,
      ring_number: match.ring_number,
      match_date: match.match_date,
      match_time: match.match_time,
      round_label: match.round_label,
      match_number: match.match_number,
      athlete_a_name: match.athlete_a_name,
      athlete_a_club: match.athlete_a_club,
      athlete_b_name: match.athlete_b_name,
      athlete_b_club: match.athlete_b_club,
      status: match.status,
      notes: match.notes,
    });
    setEditingId(match.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer ce match du calendrier ?')) return;
    try {
      const { error } = await supabase
        .from('tournament_match_calendar')
        .delete()
        .eq('id', id);
      if (error) { showToast('Erreur lors de la suppression.', 'error'); return; }
      showToast('Match supprimé.', 'success');
      fetchMatches(selectedCompetition);
    } catch (e: any) { showToast('Erreur inattendue.', 'error'); }
  };

  const handleStatusChange = async (id: string, status: MatchStatus) => {
    try {
      const { error } = await supabase
        .from('tournament_match_calendar')
        .update({ status })
        .eq('id', id);
      if (error) { showToast('Erreur mise à jour statut.', 'error'); return; }
      setMatches(prev => prev.map(m => m.id === id ? { ...m, status } : m));
    } catch (e: any) { showToast('Erreur inattendue.', 'error'); }
  };

  const handlePoolSelect = (pool: BracketPool) => {
    setForm(f => ({
      ...f,
      bracket_session_id: pool.id,
      pool_label: pool.pool_label,
      discipline: pool.discipline as Discipline,
    }));
  };

  // ─── Filtered Matches ───────────────────────────────────────────────────────

  const filteredMatches = matches.filter(m => {
    if (filterDiscipline !== 'all' && m.discipline !== filterDiscipline) return false;
    if (filterRing !== 'all' && m.ring_number !== filterRing) return false;
    if (filterStatus !== 'all' && m.status !== filterStatus) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        m.athlete_a_name.toLowerCase().includes(q) ||
        m.athlete_b_name.toLowerCase().includes(q) ||
        m.pool_label.toLowerCase().includes(q) ||
        m.round_label.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const byDate = groupByDate(filteredMatches);
  const byRing = groupByRing(filteredMatches);
  const sortedDates = Object.keys(byDate).sort();
  const sortedRings = Object.keys(byRing).sort();

  const usedRings = [...new Set(matches.map(m => m.ring_number))].sort();

  // ─── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: matches.length,
    scheduled: matches.filter(m => m.status === 'scheduled').length,
    inProgress: matches.filter(m => m.status === 'in_progress').length,
    completed: matches.filter(m => m.status === 'completed').length,
    rings: usedRings.length,
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      {showAutoGenModal && selectedCompetition && (
        <AutoGenerateModal
          competitionId={selectedCompetition}
          userId={user?.id ?? null}
          onClose={() => setShowAutoGenModal(false)}
          onGenerated={() => {
            fetchMatches(selectedCompetition);
          }}
        />
      )}

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Calendar size={22} className="text-blue-600" />
              Calendrier Tournoi — Planification Matchs
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Planifiez les horaires, rings et appariements athlètes par pool de bracket
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAutoGenModal(true)}
              disabled={!selectedCompetition}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 transition-colors"
            >
              <Wand2 size={15} />
              Générer automatiquement
            </button>
            <button
              onClick={() => {
                setForm({ ...EMPTY_FORM, competition_id: selectedCompetition });
                setEditingId(null);
                setShowForm(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
            >
              <Plus size={15} />
              Planifier un match
            </button>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Compétition
          </label>
          <select
            value={selectedCompetition}
            onChange={e => setSelectedCompetition(e.target.value)}
            className="w-full sm:w-96 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">— Sélectionner une compétition —</option>
            {competitions.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}{c.city ? ` — ${c.city}` : ''}{c.date_start ? ` (${c.date_start})` : ''}
              </option>
            ))}
          </select>
        </div>

        {selectedCompetition && (
          <>
            {/* ── Stats Row ── */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: 'Total matchs', value: stats.total, color: 'text-slate-700', bg: 'bg-white' },
                { label: 'Planifiés', value: stats.scheduled, color: 'text-blue-700', bg: 'bg-blue-50' },
                { label: 'En cours', value: stats.inProgress, color: 'text-emerald-700', bg: 'bg-emerald-50' },
                { label: 'Terminés', value: stats.completed, color: 'text-slate-500', bg: 'bg-slate-100' },
                { label: 'Rings actifs', value: stats.rings, color: 'text-violet-700', bg: 'bg-violet-50' },
              ].map(s => (
                <div key={s.label} className={`${s.bg} rounded-xl border border-slate-200 p-3 text-center`}>
                  <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>

            {/* ── Auto-Generate CTA Banner (when no matches) ── */}
            {matches.length === 0 && !loading && (
              <div className="bg-gradient-to-r from-emerald-50 to-blue-50 border border-emerald-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center flex-shrink-0">
                  <Wand2 size={20} className="text-emerald-600" />
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-slate-800">Générez automatiquement les matchs</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Importez les appariements depuis vos pools de brackets seedés. Les matchs seront distribués automatiquement sur les rings avec des créneaux horaires.
                  </p>
                </div>
                <button
                  onClick={() => setShowAutoGenModal(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 transition-colors flex-shrink-0"
                >
                  <Wand2 size={14} />
                  Générer maintenant
                </button>
              </div>
            )}

            {/* ── Bracket Pools Panel ── */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <Shield size={15} className="text-slate-400" />
                  Pools de Brackets disponibles
                </h2>
                <div className="flex items-center gap-2">
                  {poolsLoading && <Loader2 size={14} className="animate-spin text-slate-400" />}
                  <button
                    onClick={() => fetchBracketPools(selectedCompetition)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                    title="Actualiser"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
              </div>
              {bracketPools.length === 0 ? (
                <p className="text-sm text-slate-400 italic">
                  Aucun pool de bracket trouvé pour cette compétition.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {bracketPools.map(pool => {
                    const disc = getDisciplineConfig(pool.discipline as Discipline);
                    return (
                      <button
                        key={pool.id}
                        onClick={() => handlePoolSelect(pool)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${disc.bg} ${disc.border} ${disc.color} hover:opacity-80`}
                      >
                        {disc.icon}
                        <span>{pool.pool_label}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{pool.athlete_count} athlètes</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── Schedule Form ── */}
            {showForm && (
              <div className="bg-white rounded-xl border border-blue-200 shadow-sm p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-slate-800">
                    {editingId ? 'Modifier le match' : 'Planifier un nouveau match'}
                  </h2>
                  <button
                    onClick={() => { setShowForm(false); setEditingId(null); }}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Pool Label */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Pool / Catégorie *</label>
                    <input
                      value={form.pool_label}
                      onChange={e => setForm(f => ({ ...f, pool_label: e.target.value }))}
                      placeholder="ex: -58kg H Senior"
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Discipline */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Discipline</label>
                    <select
                      value={form.discipline}
                      onChange={e => setForm(f => ({ ...f, discipline: e.target.value as Discipline }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {DISCIPLINES.map(d => (
                        <option key={d.value} value={d.value}>{d.label}</option>
                      ))}
                    </select>
                  </div>

                  {/* Ring */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Ring / Tatami</label>
                    <select
                      value={form.ring_number}
                      onChange={e => setForm(f => ({ ...f, ring_number: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {RING_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>

                  {/* Date */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Date du match *</label>
                    <input
                      type="date"
                      value={form.match_date}
                      onChange={e => setForm(f => ({ ...f, match_date: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Time */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Heure</label>
                    <input
                      type="time"
                      value={form.match_time}
                      onChange={e => setForm(f => ({ ...f, match_time: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Round */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Tour / Round</label>
                    <select
                      value={form.round_label}
                      onChange={e => setForm(f => ({ ...f, round_label: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {ROUND_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>

                  {/* Match Number */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">N° Match</label>
                    <input
                      type="number"
                      min={1}
                      value={form.match_number}
                      onChange={e => setForm(f => ({ ...f, match_number: parseInt(e.target.value) || 1 }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Status */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Statut</label>
                    <select
                      value={form.status}
                      onChange={e => setForm(f => ({ ...f, status: e.target.value as MatchStatus }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Athletes */}
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-blue-50 rounded-lg p-3 space-y-2">
                    <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Athlète A</p>
                    <input
                      value={form.athlete_a_name}
                      onChange={e => setForm(f => ({ ...f, athlete_a_name: e.target.value }))}
                      placeholder="Nom complet *"
                      className="w-full border border-blue-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                    <input
                      value={form.athlete_a_club}
                      onChange={e => setForm(f => ({ ...f, athlete_a_club: e.target.value }))}
                      placeholder="Club"
                      className="w-full border border-blue-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div className="bg-red-50 rounded-lg p-3 space-y-2">
                    <p className="text-xs font-semibold text-red-700 uppercase tracking-wide">Athlète B</p>
                    <input
                      value={form.athlete_b_name}
                      onChange={e => setForm(f => ({ ...f, athlete_b_name: e.target.value }))}
                      placeholder="Nom complet *"
                      className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 bg-white"
                    />
                    <input
                      value={form.athlete_b_club}
                      onChange={e => setForm(f => ({ ...f, athlete_b_club: e.target.value }))}
                      placeholder="Club"
                      className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 bg-white"
                    />
                  </div>
                </div>

                {/* Notes */}
                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                  <textarea
                    value={form.notes}
                    onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                    rows={2}
                    placeholder="Remarques, instructions spéciales..."
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  />
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="flex items-center gap-2 px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
                  >
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {editingId ? 'Mettre à jour' : 'Planifier'}
                  </button>
                  <button
                    onClick={() => { setShowForm(false); setEditingId(null); }}
                    className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            {/* ── Filters & View Toggle ── */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
                <div className="flex flex-wrap gap-2 items-center">
                  {/* Search */}
                  <div className="relative">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Rechercher athlète, pool..."
                      className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-48"
                    />
                  </div>

                  {/* Discipline filter */}
                  <select
                    value={filterDiscipline}
                    onChange={e => setFilterDiscipline(e.target.value as Discipline | 'all')}
                    className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Toutes disciplines</option>
                    {DISCIPLINES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>

                  {/* Ring filter */}
                  <select
                    value={filterRing}
                    onChange={e => setFilterRing(e.target.value)}
                    className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Tous les rings</option>
                    {usedRings.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>

                  {/* Status filter */}
                  <select
                    value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value as MatchStatus | 'all')}
                    className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Tous statuts</option>
                    {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>

                {/* View toggle */}
                <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1">
                  <button
                    onClick={() => setViewMode('calendar')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${viewMode === 'calendar' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <Calendar size={13} /> Par date
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${viewMode === 'list' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <LayoutGrid size={13} /> Par ring
                  </button>
                </div>
              </div>
            </div>

            {/* ── Match List ── */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={24} className="animate-spin text-blue-500" />
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <Calendar size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucun match planifié</p>
                <p className="text-sm text-slate-400 mt-1">
                  Utilisez &quot;Générer automatiquement&quot; ou &quot;Planifier un match&quot; pour commencer.
                </p>
              </div>
            ) : viewMode === 'calendar' ? (
              /* ── Calendar View (grouped by date) ── */
              <div className="space-y-5">
                {sortedDates.map(date => (
                  <div key={date} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center gap-2">
                      <Calendar size={15} className="text-blue-500" />
                      <span className="font-semibold text-slate-700 text-sm">
                        {new Date(date + 'T00:00:00').toLocaleDateString('fr-FR', {
                          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
                        })}
                      </span>
                      <span className="ml-auto text-xs text-slate-400">{byDate[date].length} match(s)</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {byDate[date]
                        .sort((a, b) => a.match_time.localeCompare(b.match_time))
                        .map(match => (
                          <MatchRow
                            key={match.id}
                            match={match}
                            onEdit={handleEdit}
                            onDelete={handleDelete}
                            onStatusChange={handleStatusChange}
                          />
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* ── Ring View (grouped by ring) ── */
              <div className="space-y-5">
                {sortedRings.map(ring => (
                  <div key={ring} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center gap-2">
                      <MapPin size={15} className="text-violet-500" />
                      <span className="font-semibold text-slate-700 text-sm">{ring}</span>
                      <span className="ml-auto text-xs text-slate-400">{byRing[ring].length} match(s)</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {byRing[ring]
                        .sort((a, b) => a.match_date.localeCompare(b.match_date) || a.match_time.localeCompare(b.match_time))
                        .map(match => (
                          <MatchRow
                            key={match.id}
                            match={match}
                            onEdit={handleEdit}
                            onDelete={handleDelete}
                            onStatusChange={handleStatusChange}
                          />
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Match Row Component ───────────────────────────────────────────────────────

interface MatchRowProps {
  match: ScheduledMatch;
  onEdit: (m: ScheduledMatch) => void;
  onDelete: (id: string) => void;
  onStatusChange: (id: string, status: MatchStatus) => void;
}

function MatchRow({ match, onEdit, onDelete, onStatusChange }: MatchRowProps) {
  const disc = getDisciplineConfig(match.discipline);
  const statusCfg = STATUS_CONFIG[match.status];

  return (
    <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-slate-50 transition-colors">
      {/* Time + Ring */}
      <div className="flex items-center gap-3 min-w-[120px]">
        <div className="text-center">
          <div className="text-sm font-bold text-slate-800 flex items-center gap-1">
            <Clock size={11} className="text-slate-400" />
            {match.match_time}
          </div>
          <div className="text-xs text-slate-400">{match.match_date}</div>
        </div>
        <div className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded font-medium">
          {match.ring_number}
        </div>
      </div>

      {/* Discipline + Pool + Round */}
      <div className="flex items-center gap-2 min-w-[180px]">
        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${disc.bg} ${disc.color} ${disc.border} border`}>
          {disc.icon} {disc.label}
        </span>
        <div>
          <div className="text-xs font-semibold text-slate-700">{match.pool_label}</div>
          <div className="text-xs text-slate-400">{match.round_label} · #{match.match_number}</div>
        </div>
      </div>

      {/* Athletes */}
      <div className="flex-1 flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-slate-800 truncate">{match.athlete_a_name}</div>
          <div className="text-xs text-slate-400 truncate">{match.athlete_a_club}</div>
        </div>
        <div className="flex-shrink-0">
          <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">VS</span>
        </div>
        <div className="flex-1 min-w-0 text-right">
          <div className="text-sm font-semibold text-slate-800 truncate">{match.athlete_b_name}</div>
          <div className="text-xs text-slate-400 truncate">{match.athlete_b_club}</div>
        </div>
      </div>

      {/* Status + Actions */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <select
          value={match.status}
          onChange={e => onStatusChange(match.id, e.target.value as MatchStatus)}
          className={`text-xs font-medium px-2 py-1 rounded-lg border focus:outline-none ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}
        >
          {Object.entries(STATUS_CONFIG).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <button
          onClick={() => onEdit(match)}
          className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"
          title="Modifier"
        >
          <Edit2 size={14} />
        </button>
        <button
          onClick={() => onDelete(match.id)}
          className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
          title="Supprimer"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
