'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { shuffleForDraw } from '@/lib/randomDraw';
import { GitBranch, Settings, Users, Plus, Trash2, CheckCircle2, Edit2, ChevronDown, ChevronUp, Loader2, X, Save, Lock, Unlock, Shuffle, Swords, Star, Zap, Hash, Trophy, Layers, Clock, Target, ArrowRight, AlertCircle, Calendar, RefreshCw, Eye } from 'lucide-react';
import BracketPreview from './components/BracketPreview';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type BracketFormat = 'single_elimination' | 'double_elimination' | 'round_robin' | 'pool_then_elimination' | 'repechage';
type SeedingAlgorithm = 'ranking_points' | 'belt_rank' | 'weight_category' | 'belt_and_category' | 'random' | 'manual';
type ConfigStatus = 'draft' | 'ready' | 'locked' | 'active';
type PoolStatus = 'pending' | 'seeded' | 'locked' | 'active' | 'completed';
type RoundType = 'pool_play' | 'round_of_64' | 'round_of_32' | 'round_of_16' | 'quarterfinal' | 'semifinal' | 'bronze_final' | 'final' | 'repechage_round';
type ActiveTab = 'configs' | 'pools' | 'rounds' | 'preview';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  comp_type: string | null;
}

interface BracketConfig {
  id: string;
  competition_id: string;
  discipline: Discipline;
  category_name: string;
  bracket_format: BracketFormat;
  seeding_algorithm: SeedingAlgorithm;
  config_status: ConfigStatus;
  total_pools: number;
  athletes_per_pool: number;
  total_rounds: number;
  allow_byes: boolean;
  notes: string;
  locked_at: string | null;
  created_at: string;
  isExpanded: boolean;
  isSaving: boolean;
}

interface BracketPool {
  id: string;
  bracket_config_id: string;
  pool_number: number;
  pool_label: string;
  discipline: string;
  weight_min: number | null;
  weight_max: number | null;
  age_category: string;
  gender: 'M' | 'F' | 'Mixed';
  ring_number: number | null;
  pool_status: PoolStatus;
  athlete_count: number;
  notes: string;
  seeds: PoolSeed[];
  isExpanded: boolean;
}

interface PoolSeed {
  id: string;
  athlete_name: string;
  athlete_club: string;
  belt_rank: string;
  belt_rank_order: number;
  weight_kg: number | null;
  ranking_points: number;
  seed_number: number;
  matchup_slot: number;
  is_bye: boolean;
  is_withdrawn: boolean;
}

interface RoundConfig {
  id: string;
  bracket_config_id: string;
  round_number: number;
  round_label: string;
  round_type: RoundType;
  scheduled_start: string | null;
  duration_minutes: number;
  ring_number: number | null;
  max_matches: number | null;
  notes: string;
  isEditing: boolean;
}

interface NewConfigForm {
  discipline: Discipline;
  category_name: string;
  bracket_format: BracketFormat;
  seeding_algorithm: SeedingAlgorithm;
  total_pools: string;
  athletes_per_pool: string;
  total_rounds: string;
  allow_byes: boolean;
  notes: string;
}

interface NewPoolForm {
  pool_label: string;
  weight_min: string;
  weight_max: string;
  age_category: string;
  gender: 'M' | 'F' | 'Mixed';
  ring_number: string;
  notes: string;
}

interface NewSeedForm {
  athlete_name: string;
  athlete_club: string;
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

const BRACKET_FORMATS: { value: BracketFormat; label: string; description: string }[] = [
  { value: 'single_elimination', label: 'Élimination directe', description: 'Un seul match perdu = éliminé' },
  { value: 'double_elimination', label: 'Double élimination', description: 'Deux défaites pour être éliminé' },
  { value: 'round_robin', label: 'Round Robin', description: 'Chaque participant affronte tous les autres' },
  { value: 'pool_then_elimination', label: 'Poules + Élimination', description: 'Phase de poules puis élimination directe' },
  { value: 'repechage', label: 'Repêchage', description: 'Les perdants des demi-finales sont repêchés' },
];

const SEEDING_ALGORITHMS: { value: SeedingAlgorithm; label: string; description: string }[] = [
  { value: 'ranking_points', label: 'Points de classement', description: 'Basé sur les points fédéraux accumulés' },
  { value: 'belt_rank', label: 'Grade ceinture', description: 'Classement par niveau de ceinture (Dan/Kup)' },
  { value: 'weight_category', label: 'Catégorie de poids', description: 'Répartition par tranche de poids' },
  { value: 'belt_and_category', label: 'Ceinture + Catégorie', description: 'Combinaison grade et catégorie de poids' },
  { value: 'random', label: 'Tirage aléatoire', description: 'Attribution aléatoire des têtes de série' },
  { value: 'manual', label: 'Manuel', description: 'Seeding défini manuellement par le staff' },
];

const ROUND_TYPES: { value: RoundType; label: string }[] = [
  { value: 'pool_play', label: 'Phase de poules' },
  { value: 'round_of_64', label: 'Tour de 64' },
  { value: 'round_of_32', label: 'Tour de 32' },
  { value: 'round_of_16', label: 'Huitièmes de finale' },
  { value: 'quarterfinal', label: 'Quarts de finale' },
  { value: 'semifinal', label: 'Demi-finales' },
  { value: 'bronze_final', label: 'Finale Bronze' },
  { value: 'final', label: 'Finale' },
  { value: 'repechage_round', label: 'Tour de repêchage' },
];

const STATUS_CONFIG: Record<ConfigStatus, { label: string; color: string; bg: string; border: string }> = {
  draft:  { label: 'Brouillon', color: 'text-slate-600',  bg: 'bg-slate-50',  border: 'border-slate-200' },
  ready:  { label: 'Prêt',      color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  locked: { label: 'Verrouillé', color: 'text-amber-700', bg: 'bg-amber-50',  border: 'border-amber-200' },
  active: { label: 'Actif',     color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200' },
};

const POOL_STATUS_CONFIG: Record<PoolStatus, { label: string; color: string; bg: string }> = {
  pending:   { label: 'En attente', color: 'text-slate-600',  bg: 'bg-slate-100' },
  seeded:    { label: 'Seedé',      color: 'text-blue-700',   bg: 'bg-blue-100' },
  locked:    { label: 'Verrouillé', color: 'text-amber-700',  bg: 'bg-amber-100' },
  active:    { label: 'Actif',      color: 'text-emerald-700', bg: 'bg-emerald-100' },
  completed: { label: 'Terminé',    color: 'text-slate-500',  bg: 'bg-slate-100' },
};

const BELT_RANKS = ['10e Kup', '9e Kup', '8e Kup', '7e Kup', '6e Kup', '5e Kup', '4e Kup', '3e Kup', '2e Kup', '1er Kup', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan', '7e Dan', '8e Dan', '9e Dan'];

const DEFAULT_CONFIG_FORM: NewConfigForm = {
  discipline: 'kyorugi',
  category_name: '',
  bracket_format: 'single_elimination',
  seeding_algorithm: 'ranking_points',
  total_pools: '1',
  athletes_per_pool: '8',
  total_rounds: '3',
  allow_byes: true,
  notes: '',
};

const DEFAULT_POOL_FORM: NewPoolForm = {
  pool_label: '',
  weight_min: '',
  weight_max: '',
  age_category: '',
  gender: 'M',
  ring_number: '',
  notes: '',
};

const DEFAULT_SEED_FORM: NewSeedForm = {
  athlete_name: '',
  athlete_club: '',
  belt_rank: '1er Dan',
  weight_kg: '',
  ranking_points: '0',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function TournamentBracketConfigPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('configs');
  const [configs, setConfigs] = useState<BracketConfig[]>([]);
  const [pools, setPools] = useState<BracketPool[]>([]);
  const [rounds, setRounds] = useState<RoundConfig[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showPoolModal, setShowPoolModal] = useState(false);
  const [showSeedModal, setShowSeedModal] = useState<string | null>(null);
  const [configForm, setConfigForm] = useState<NewConfigForm>(DEFAULT_CONFIG_FORM);
  const [poolForm, setPoolForm] = useState<NewPoolForm>(DEFAULT_POOL_FORM);
  const [seedForm, setSeedForm] = useState<NewSeedForm>(DEFAULT_SEED_FORM);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingPool, setSavingPool] = useState(false);
  const [savingSeed, setSavingSeed] = useState(false);
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'all'>('all');
  const [generatingConfigId, setGeneratingConfigId] = useState<string | null>(null);
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);

  // ─── Fetch competitions ───────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, comp_type')
      .order('date_start', { ascending: false })
      .limit(50);
    if (data) setCompetitions(data);
  }, [supabase]);

  // ─── Fetch configs ────────────────────────────────────────────────────────

  const fetchConfigs = useCallback(async () => {
    if (!selectedCompetition) return;
    setLoading(true);
    const query = supabase
      .from('bracket_configs')
      .select('*')
      .eq('competition_id', selectedCompetition)
      .order('created_at', { ascending: false });
    if (filterDiscipline !== 'all') query.eq('discipline', filterDiscipline);
    const { data, error } = await query;
    if (error) { showToast('Erreur chargement configurations', 'error'); }
    else {
      setConfigs((data || []).map(c => ({ ...c, isExpanded: false, isSaving: false })));
    }
    setLoading(false);
  }, [supabase, selectedCompetition, filterDiscipline, showToast]);

  // ─── Fetch pools ──────────────────────────────────────────────────────────

  const fetchPools = useCallback(async () => {
    if (!selectedConfigId) return;
    const { data: poolData, error } = await supabase
      .from('bracket_pools')
      .select('*')
      .eq('bracket_config_id', selectedConfigId)
      .order('pool_number', { ascending: true });
    if (error) { showToast('Erreur chargement poules', 'error'); return; }

    const poolsWithSeeds: BracketPool[] = [];
    for (const pool of poolData || []) {
      const { data: seedData } = await supabase
        .from('bracket_pool_seeds')
        .select('*')
        .eq('pool_id', pool.id)
        .order('seed_number', { ascending: true });
      poolsWithSeeds.push({ ...pool, seeds: seedData || [], isExpanded: false });
    }
    setPools(poolsWithSeeds);
  }, [supabase, selectedConfigId, showToast]);

  // ─── Fetch rounds ─────────────────────────────────────────────────────────

  const fetchRounds = useCallback(async () => {
    if (!selectedConfigId) return;
    const { data, error } = await supabase
      .from('bracket_round_configs')
      .select('*')
      .eq('bracket_config_id', selectedConfigId)
      .order('round_number', { ascending: true });
    if (error) { showToast('Erreur chargement rounds', 'error'); return; }
    setRounds((data || []).map(r => ({ ...r, isEditing: false })));
  }, [supabase, selectedConfigId, showToast]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);
  useEffect(() => { fetchConfigs(); }, [fetchConfigs]);
  useEffect(() => {
    if (selectedConfigId) {
      fetchPools();
      fetchRounds();
    }
  }, [selectedConfigId, fetchPools, fetchRounds]);

  // ─── Auto-generate rounds ─────────────────────────────────────────────────

  const generateDefaultRounds = (format: BracketFormat, totalRounds: number): { round_number: number; round_label: string; round_type: RoundType; duration_minutes: number }[] => {
    const roundDefs: { round_label: string; round_type: RoundType; duration_minutes: number }[] = [];
    if (format === 'pool_then_elimination') {
      roundDefs.push({ round_label: 'Phase de Poules', round_type: 'pool_play', duration_minutes: 60 });
    }
    const elimRounds = format === 'pool_then_elimination' ? totalRounds - 1 : totalRounds;
    const elimTypes: { label: string; type: RoundType; duration: number }[] = [
      { label: 'Tour de 64', type: 'round_of_64', duration: 30 },
      { label: 'Tour de 32', type: 'round_of_32', duration: 30 },
      { label: 'Huitièmes de Finale', type: 'round_of_16', duration: 35 },
      { label: 'Quarts de Finale', type: 'quarterfinal', duration: 40 },
      { label: 'Demi-Finales', type: 'semifinal', duration: 45 },
      { label: 'Finale Bronze', type: 'bronze_final', duration: 45 },
      { label: 'Finale', type: 'final', duration: 60 },
    ];
    const slice = elimTypes.slice(Math.max(0, elimTypes.length - elimRounds));
    slice.forEach(r => roundDefs.push({ round_label: r.label, round_type: r.type, duration_minutes: r.duration }));
    return roundDefs.map((r, i) => ({ round_number: i + 1, ...r }));
  };

  // ─── Save config ──────────────────────────────────────────────────────────

  const handleSaveConfig = async () => {
    if (!selectedCompetition || !configForm.category_name.trim()) {
      showToast('Compétition et catégorie requis', 'error'); return;
    }
    setSavingConfig(true);
    const payload = {
      competition_id: selectedCompetition,
      discipline: configForm.discipline,
      category_name: configForm.category_name.trim(),
      bracket_format: configForm.bracket_format,
      seeding_algorithm: configForm.seeding_algorithm,
      config_status: 'draft' as ConfigStatus,
      total_pools: parseInt(configForm.total_pools) || 1,
      athletes_per_pool: parseInt(configForm.athletes_per_pool) || 8,
      total_rounds: parseInt(configForm.total_rounds) || 3,
      allow_byes: configForm.allow_byes,
      notes: configForm.notes.trim(),
      created_by: user?.id || null,
    };
    const { data, error } = await supabase.from('bracket_configs').insert(payload).select().single();
    if (error) { showToast('Erreur création configuration: ' + error.message, 'error'); }
    else {
      // Auto-generate rounds
      const defaultRounds = generateDefaultRounds(configForm.bracket_format, parseInt(configForm.total_rounds) || 3);
      if (defaultRounds.length > 0) {
        await supabase.from('bracket_round_configs').insert(
          defaultRounds.map(r => ({ ...r, bracket_config_id: data.id }))
        );
      }
      // Auto-generate pools
      if (parseInt(configForm.total_pools) > 0) {
        const poolInserts = Array.from({ length: parseInt(configForm.total_pools) }, (_, i) => ({
          bracket_config_id: data.id,
          pool_number: i + 1,
          pool_label: `Poule ${String.fromCharCode(65 + i)}`,
          discipline: configForm.discipline,
          gender: 'M' as const,
          pool_status: 'pending' as PoolStatus,
          athlete_count: 0,
        }));
        await supabase.from('bracket_pools').insert(poolInserts);
      }
      showToast('Configuration créée avec succès', 'success');
      setShowConfigModal(false);
      setConfigForm(DEFAULT_CONFIG_FORM);
      fetchConfigs();
    }
    setSavingConfig(false);
  };

  // ─── Update config status ─────────────────────────────────────────────────

  const handleUpdateStatus = async (configId: string, newStatus: ConfigStatus) => {
    const { error } = await supabase
      .from('bracket_configs')
      .update({ config_status: newStatus, locked_at: newStatus === 'locked' ? new Date().toISOString() : null })
      .eq('id', configId);
    if (error) { showToast('Erreur mise à jour statut', 'error'); }
    else {
      showToast(`Statut mis à jour: ${STATUS_CONFIG[newStatus].label}`, 'success');
      fetchConfigs();
    }
  };

  // ─── Delete config ────────────────────────────────────────────────────────

  // ─── Generate matches from seeded pools ───────────────────────────────────

  const handleGenerateMatches = async (config: BracketConfig) => {
    if (!config.competition_id) { showToast('Compétition manquante', 'error'); return; }
    setGeneratingConfigId(config.id);
    try {
      const { data: poolData, error: poolErr } = await supabase
        .from('bracket_pools')
        .select('*')
        .eq('bracket_config_id', config.id)
        .order('pool_number', { ascending: true });
      if (poolErr) throw poolErr;

      const { data: roundData } = await supabase
        .from('bracket_round_configs')
        .select('round_label, scheduled_start')
        .eq('bracket_config_id', config.id)
        .order('round_number', { ascending: true })
        .limit(1);
      const firstRoundLabel = roundData?.[0]?.round_label || 'Tour de qualification';
      const startIso = roundData?.[0]?.scheduled_start as string | null | undefined;
      const startDate = startIso ? new Date(startIso) : null;
      const matchDate = startDate ? startDate.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
      const matchTime = startDate ? startDate.toISOString().slice(11, 19) : '09:00:00';

      const rows: Record<string, unknown>[] = [];
      for (const pool of poolData || []) {
        const { data: seedData } = await supabase
          .from('bracket_pool_seeds')
          .select('*')
          .eq('pool_id', pool.id)
          .eq('is_withdrawn', false)
          .order('seed_number', { ascending: true });
        const seeds = (seedData || []) as PoolSeed[];
        if (seeds.length < 2) continue;

        let matchNumber = 1;
        if (config.bracket_format === 'round_robin' || config.bracket_format === 'pool_then_elimination') {
          for (let i = 0; i < seeds.length; i++) {
            for (let j = i + 1; j < seeds.length; j++) {
              rows.push({
                competition_id: config.competition_id,
                pool_label: pool.pool_label,
                discipline: config.discipline,
                ring_number: pool.ring_number ? `Ring ${pool.ring_number}` : 'Ring 1',
                match_date: matchDate,
                match_time: matchTime,
                round_label: config.bracket_format === 'round_robin' ? 'Round Robin' : 'Phase de Poules',
                match_number: matchNumber++,
                athlete_a_name: seeds[i].athlete_name,
                athlete_a_club: seeds[i].athlete_club || '',
                athlete_b_name: seeds[j].athlete_name,
                athlete_b_club: seeds[j].athlete_club || '',
                status: 'scheduled',
                notes: `Auto-généré — ${config.category_name}`,
                created_by: user?.id ?? null,
              });
            }
          }
        } else {
          const n = seeds.length;
          let size = 2;
          while (size < n) size *= 2;
          for (let i = 0; i < size / 2; i++) {
            const high = seeds[i];
            const low = seeds[size - 1 - i];
            if (!high) continue;
            if (!low && !config.allow_byes) continue;
            rows.push({
              competition_id: config.competition_id,
              pool_label: pool.pool_label,
              discipline: config.discipline,
              ring_number: pool.ring_number ? `Ring ${pool.ring_number}` : 'Ring 1',
              match_date: matchDate,
              match_time: matchTime,
              round_label: firstRoundLabel,
              match_number: matchNumber++,
              athlete_a_name: high.athlete_name,
              athlete_a_club: high.athlete_club || '',
              athlete_b_name: low ? low.athlete_name : 'BYE',
              athlete_b_club: low ? (low.athlete_club || '') : '',
              status: 'scheduled',
              notes: `Auto-généré — ${config.category_name}${low ? '' : ' (exempt)'}`,
              created_by: user?.id ?? null,
            });
          }
        }
      }

      if (rows.length === 0) {
        showToast('Aucun athlète seedé: ajoutez au moins 2 athlètes par poule', 'error');
        return;
      }

      const { error: insErr } = await supabase.from('tournament_match_calendar').insert(rows);
      if (insErr) throw insErr;

      await supabase.from('bracket_configs').update({ config_status: 'active' }).eq('id', config.id);
      showToast(`${rows.length} match${rows.length > 1 ? 's' : ''} généré${rows.length > 1 ? 's' : ''} automatiquement`, 'success');
      setPreviewRefreshKey(k => k + 1);
      fetchConfigs();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur inconnue';
      showToast('Erreur génération matchs: ' + message, 'error');
    } finally {
      setGeneratingConfigId(null);
    }
  };

  // ─── Delete config (handler below) ────────────────────────────────────────

  const handleDeleteConfig = async (configId: string) => {
    const { error } = await supabase.from('bracket_configs').delete().eq('id', configId);
    if (error) { showToast('Erreur suppression', 'error'); }
    else {
      showToast('Configuration supprimée', 'success');
      if (selectedConfigId === configId) setSelectedConfigId('');
      fetchConfigs();
    }
  };

  // ─── Save pool ────────────────────────────────────────────────────────────

  const handleSavePool = async () => {
    if (!selectedConfigId || !poolForm.pool_label.trim()) {
      showToast('Label de poule requis', 'error'); return;
    }
    setSavingPool(true);
    const nextPoolNumber = pools.length + 1;
    const selectedConfig = configs.find(c => c.id === selectedConfigId);
    const { error } = await supabase.from('bracket_pools').insert({
      bracket_config_id: selectedConfigId,
      pool_number: nextPoolNumber,
      pool_label: poolForm.pool_label.trim(),
      discipline: selectedConfig?.discipline || 'kyorugi',
      weight_min: poolForm.weight_min ? parseFloat(poolForm.weight_min) : null,
      weight_max: poolForm.weight_max ? parseFloat(poolForm.weight_max) : null,
      age_category: poolForm.age_category.trim(),
      gender: poolForm.gender,
      ring_number: poolForm.ring_number ? parseInt(poolForm.ring_number) : null,
      pool_status: 'pending',
      athlete_count: 0,
      notes: poolForm.notes.trim(),
    });
    if (error) { showToast('Erreur création poule: ' + error.message, 'error'); }
    else {
      showToast('Poule créée', 'success');
      setShowPoolModal(false);
      setPoolForm(DEFAULT_POOL_FORM);
      fetchPools();
    }
    setSavingPool(false);
  };

  // ─── Save seed ────────────────────────────────────────────────────────────

  const handleSaveSeed = async (poolId: string) => {
    if (!seedForm.athlete_name.trim()) { showToast('Nom athlète requis', 'error'); return; }
    setSavingSeed(true);
    const pool = pools.find(p => p.id === poolId);
    const nextSeed = (pool?.seeds.length || 0) + 1;
    const beltOrder = BELT_RANKS.indexOf(seedForm.belt_rank);
    const { error } = await supabase.from('bracket_pool_seeds').insert({
      pool_id: poolId,
      bracket_config_id: selectedConfigId,
      athlete_name: seedForm.athlete_name.trim(),
      athlete_club: seedForm.athlete_club.trim(),
      belt_rank: seedForm.belt_rank,
      belt_rank_order: beltOrder >= 0 ? beltOrder : 0,
      weight_kg: seedForm.weight_kg ? parseFloat(seedForm.weight_kg) : null,
      ranking_points: parseInt(seedForm.ranking_points) || 0,
      seed_number: nextSeed,
      matchup_slot: nextSeed,
      is_bye: false,
      is_withdrawn: false,
    });
    if (error) { showToast('Erreur ajout athlète: ' + error.message, 'error'); }
    else {
      // Update athlete count
      await supabase.from('bracket_pools').update({ athlete_count: nextSeed }).eq('id', poolId);
      showToast('Athlète ajouté', 'success');
      setShowSeedModal(null);
      setSeedForm(DEFAULT_SEED_FORM);
      fetchPools();
    }
    setSavingSeed(false);
  };

  // ─── Auto-seed pool ───────────────────────────────────────────────────────

  const handleAutoSeed = async (poolId: string) => {
    const pool = pools.find(p => p.id === poolId);
    if (!pool || pool.seeds.length === 0) { showToast('Aucun athlète à seeder', 'error'); return; }
    const config = configs.find(c => c.id === selectedConfigId);
    const algo = config?.seeding_algorithm || 'ranking_points';
    const sorted = algo === 'random' ? shuffleForDraw(pool.seeds) : [...pool.seeds].sort((a, b) => {
      if (algo === 'ranking_points') return b.ranking_points - a.ranking_points;
      if (algo === 'belt_rank') return b.belt_rank_order - a.belt_rank_order;
      return b.ranking_points - a.ranking_points;
    });
    for (let i = 0; i < sorted.length; i++) {
      await supabase.from('bracket_pool_seeds').update({ seed_number: i + 1, matchup_slot: i + 1 }).eq('id', sorted[i].id);
    }
    await supabase.from('bracket_pools').update({ pool_status: 'seeded', seeded_at: new Date().toISOString() }).eq('id', poolId);
    showToast(`Seeding automatique appliqué (${SEEDING_ALGORITHMS.find(a => a.value === algo)?.label})`, 'success');
    fetchPools();
  };

  // ─── Update round ─────────────────────────────────────────────────────────

  const handleUpdateRound = async (roundId: string, updates: Partial<RoundConfig>) => {
    const { error } = await supabase.from('bracket_round_configs').update({
      round_label: updates.round_label,
      round_type: updates.round_type,
      duration_minutes: updates.duration_minutes,
      ring_number: updates.ring_number,
      notes: updates.notes,
    }).eq('id', roundId);
    if (error) { showToast('Erreur mise à jour round', 'error'); }
    else {
      showToast('Round mis à jour', 'success');
      setRounds(prev => prev.map(r => r.id === roundId ? { ...r, ...updates, isEditing: false } : r));
    }
  };

  // ─── Remove seed ──────────────────────────────────────────────────────────

  const handleRemoveSeed = async (seedId: string, poolId: string) => {
    const { error } = await supabase.from('bracket_pool_seeds').delete().eq('id', seedId);
    if (error) { showToast('Erreur suppression', 'error'); }
    else {
      showToast('Athlète retiré', 'success');
      fetchPools();
    }
  };

  const selectedConfig = configs.find(c => c.id === selectedConfigId);
  const filteredConfigs = configs.filter(c => filterDiscipline === 'all' || c.discipline === filterDiscipline);

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shadow-sm">
              <GitBranch size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Configuration Brackets Tournoi
              </h1>
              <p className="text-sm text-slate-500">Algorithme de seeding, assignation des poules & structure des rounds — avant compétition</p>
            </div>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-6">
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Compétition</label>
              <select
                value={selectedCompetition}
                onChange={e => { setSelectedCompetition(e.target.value); setSelectedConfigId(''); }}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.city ? ` — ${c.city}` : ''}{c.date_start ? ` (${new Date(c.date_start).toLocaleDateString('fr-FR')})` : ''}
                  </option>
                ))}
              </select>
            </div>
            {selectedCompetition && (
              <div className="flex gap-2 flex-wrap">
                {(['all', 'kyorugi', 'poomsae', 'casse'] as const).map(d => (
                  <button
                    key={d}
                    onClick={() => setFilterDiscipline(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      filterDiscipline === d
                        ? 'bg-primary-600 text-white border-primary-600' :'bg-white text-slate-600 border-slate-200 hover:border-primary-300'
                    }`}
                  >
                    {d === 'all' ? 'Toutes' : DISCIPLINES.find(x => x.value === d)?.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {!selectedCompetition ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-16 text-center">
            <Trophy size={40} className="text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Sélectionnez une compétition pour configurer les brackets</p>
          </div>
        ) : (
          <>
            {/* ── Tabs ── */}
            <div className="flex gap-1 bg-slate-100 rounded-xl p-1 mb-6 w-fit">
              {([
                { key: 'configs', label: 'Configurations', icon: <Settings size={14} /> },
                { key: 'pools', label: 'Poules & Seeding', icon: <Layers size={14} /> },
                { key: 'rounds', label: 'Structure Rounds', icon: <Hash size={14} /> },
                { key: 'preview', label: 'Aperçu Bracket', icon: <Eye size={14} /> },
              ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                    activeTab === tab.key
                      ? 'bg-white text-primary-700 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {tab.icon}{tab.label}
                </button>
              ))}
            </div>

            {/* ══════════════════════════════════════════════════════════════
                TAB: CONFIGURATIONS
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'configs' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-slate-800">
                    Configurations Brackets
                    <span className="ml-2 text-xs font-normal text-slate-400">({filteredConfigs.length})</span>
                  </h2>
                  <button
                    onClick={() => setShowConfigModal(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold hover:bg-primary-700 transition-colors shadow-sm"
                  >
                    <Plus size={15} /> Nouvelle Configuration
                  </button>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 size={28} className="animate-spin text-primary-500" />
                  </div>
                ) : filteredConfigs.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                    <GitBranch size={36} className="text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500 font-medium mb-1">Aucune configuration bracket</p>
                    <p className="text-slate-400 text-sm">Créez une configuration pour définir le format, le seeding et les poules</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredConfigs.map(config => {
                      const disc = DISCIPLINES.find(d => d.value === config.discipline);
                      const statusCfg = STATUS_CONFIG[config.config_status];
                      return (
                        <div key={config.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${selectedConfigId === config.id ? 'border-primary-300 ring-1 ring-primary-200' : 'border-slate-200'}`}>
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 flex-1 min-w-0">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${disc?.bg} ${disc?.border} border`}>
                                  <span className={disc?.color}>{disc?.icon}</span>
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-slate-900 text-sm">{config.category_name}</span>
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${disc?.bg} ${disc?.color} border ${disc?.border}`}>
                                      {disc?.label}
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusCfg.bg} ${statusCfg.color} border ${statusCfg.border}`}>
                                      {statusCfg.label}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                                    <span className="text-xs text-slate-500 flex items-center gap-1">
                                      <GitBranch size={11} /> {BRACKET_FORMATS.find(f => f.value === config.bracket_format)?.label}
                                    </span>
                                    <span className="text-xs text-slate-500 flex items-center gap-1">
                                      <Shuffle size={11} /> {SEEDING_ALGORITHMS.find(a => a.value === config.seeding_algorithm)?.label}
                                    </span>
                                    <span className="text-xs text-slate-500 flex items-center gap-1">
                                      <Layers size={11} /> {config.total_pools} poule{config.total_pools > 1 ? 's' : ''} × {config.athletes_per_pool} athlètes
                                    </span>
                                    <span className="text-xs text-slate-500 flex items-center gap-1">
                                      <Hash size={11} /> {config.total_rounds} rounds
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 flex-shrink-0">
                                {/* Status actions */}
                                {config.config_status === 'draft' && (
                                  <button onClick={() => handleUpdateStatus(config.id, 'ready')} className="px-2.5 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center gap-1">
                                    <CheckCircle2 size={12} /> Prêt
                                  </button>
                                )}
                                {config.config_status === 'ready' && (
                                  <button onClick={() => handleUpdateStatus(config.id, 'locked')} className="px-2.5 py-1.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-xs font-semibold hover:bg-amber-100 transition-colors flex items-center gap-1">
                                    <Lock size={12} /> Verrouiller
                                  </button>
                                )}
                                {config.config_status === 'locked' && (
                                  <button onClick={() => handleUpdateStatus(config.id, 'ready')} className="px-2.5 py-1.5 bg-slate-50 text-slate-600 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-100 transition-colors flex items-center gap-1">
                                    <Unlock size={12} /> Déverrouiller
                                  </button>
                                )}
                                {(config.config_status === 'ready' || config.config_status === 'locked') && (
                                  <button
                                    onClick={() => handleGenerateMatches(config)}
                                    disabled={generatingConfigId === config.id}
                                    className="px-2.5 py-1.5 bg-primary-600 text-white border border-primary-600 rounded-lg text-xs font-semibold hover:bg-primary-700 transition-colors flex items-center gap-1 disabled:opacity-60"
                                  >
                                    {generatingConfigId === config.id ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />} Générer les matchs
                                  </button>
                                )}
                                <button
                                  onClick={() => { setSelectedConfigId(config.id); setActiveTab('pools'); }}
                                  className="px-2.5 py-1.5 bg-primary-50 text-primary-700 border border-primary-200 rounded-lg text-xs font-semibold hover:bg-primary-100 transition-colors flex items-center gap-1"
                                >
                                  <Users size={12} /> Poules
                                </button>
                                <button
                                  onClick={() => { setSelectedConfigId(config.id); setActiveTab('preview'); }}
                                  className="px-2.5 py-1.5 bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-100 transition-colors flex items-center gap-1"
                                >
                                  <Eye size={12} /> Aperçu
                                </button>
                                <button
                                  onClick={() => { setSelectedConfigId(config.id); setActiveTab('rounds'); }}
                                  className="px-2.5 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold hover:bg-blue-100 transition-colors flex items-center gap-1"
                                >
                                  <Hash size={12} /> Rounds
                                </button>
                                {config.config_status === 'draft' && (
                                  <button onClick={() => handleDeleteConfig(config.id)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                            {config.notes && (
                              <p className="mt-2 text-xs text-slate-400 italic pl-12">{config.notes}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════
                TAB: POOLS & SEEDING
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'pools' && (
              <div>
                {/* Config selector */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-5">
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Configuration active</label>
                  <select
                    value={selectedConfigId}
                    onChange={e => setSelectedConfigId(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                  >
                    <option value="">— Sélectionner une configuration —</option>
                    {configs.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.category_name} — {DISCIPLINES.find(d => d.value === c.discipline)?.label} ({STATUS_CONFIG[c.config_status].label})
                      </option>
                    ))}
                  </select>
                </div>

                {!selectedConfigId ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                    <Layers size={36} className="text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500 font-medium">Sélectionnez une configuration pour gérer les poules</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h2 className="text-base font-bold text-slate-800">
                          Poules & Seeding
                          <span className="ml-2 text-xs font-normal text-slate-400">({pools.length} poule{pools.length !== 1 ? 's' : ''})</span>
                        </h2>
                        {selectedConfig && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            Algorithme: <span className="font-semibold text-primary-600">{SEEDING_ALGORITHMS.find(a => a.value === selectedConfig.seeding_algorithm)?.label}</span>
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button onClick={fetchPools} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                          <RefreshCw size={15} />
                        </button>
                        <button
                          onClick={() => setShowPoolModal(true)}
                          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold hover:bg-primary-700 transition-colors shadow-sm"
                        >
                          <Plus size={15} /> Ajouter Poule
                        </button>
                      </div>
                    </div>

                    {pools.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                        <Users size={36} className="text-slate-300 mx-auto mb-3" />
                        <p className="text-slate-500 font-medium">Aucune poule configurée</p>
                        <p className="text-slate-400 text-sm mt-1">Les poules sont générées automatiquement lors de la création de la configuration</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {pools.map(pool => {
                          const poolStatusCfg = POOL_STATUS_CONFIG[pool.pool_status];
                          return (
                            <div key={pool.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                              {/* Pool header */}
                              <div className="p-4 border-b border-slate-100">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                                      <span className="text-primary-700 font-bold text-sm">{pool.pool_label.slice(-1)}</span>
                                    </div>
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className="font-bold text-slate-900 text-sm">{pool.pool_label}</span>
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${poolStatusCfg.bg} ${poolStatusCfg.color}`}>
                                          {poolStatusCfg.label}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-500">
                                        {pool.weight_min && pool.weight_max && (
                                          <span>{pool.weight_min}–{pool.weight_max} kg</span>
                                        )}
                                        {pool.age_category && <span>{pool.age_category}</span>}
                                        {pool.gender && <span>{pool.gender === 'M' ? 'Hommes' : pool.gender === 'F' ? 'Femmes' : 'Mixte'}</span>}
                                        {pool.ring_number && <span>Ring {pool.ring_number}</span>}
                                        <span className="font-semibold text-slate-700">{pool.seeds.length} athlète{pool.seeds.length !== 1 ? 's' : ''}</span>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => handleAutoSeed(pool.id)}
                                      className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-50 text-violet-700 border border-violet-200 rounded-lg text-xs font-semibold hover:bg-violet-100 transition-colors"
                                    >
                                      <Shuffle size={12} /> Auto-Seed
                                    </button>
                                    <button
                                      onClick={() => { setShowSeedModal(pool.id); setSeedForm(DEFAULT_SEED_FORM); }}
                                      className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-50 text-primary-700 border border-primary-200 rounded-lg text-xs font-semibold hover:bg-primary-100 transition-colors"
                                    >
                                      <Plus size={12} /> Athlète
                                    </button>
                                    <button
                                      onClick={() => setPools(prev => prev.map(p => p.id === pool.id ? { ...p, isExpanded: !p.isExpanded } : p))}
                                      className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                                    >
                                      {pool.isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {/* Seeds table */}
                              {pool.isExpanded && (
                                <div className="p-4">
                                  {pool.seeds.length === 0 ? (
                                    <p className="text-center text-slate-400 text-sm py-4">Aucun athlète dans cette poule</p>
                                  ) : (
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-sm">
                                        <thead>
                                          <tr className="border-b border-slate-100">
                                            <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500 w-10">#</th>
                                            <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Athlète</th>
                                            <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Club</th>
                                            <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Ceinture</th>
                                            <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Poids</th>
                                            <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500">Points</th>
                                            <th className="text-left py-2 px-2 text-xs font-semibold text-slate-500 w-10"></th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {pool.seeds.map(seed => (
                                            <tr key={seed.id} className={`border-b border-slate-50 hover:bg-slate-50 transition-colors ${seed.is_withdrawn ? 'opacity-50' : ''}`}>
                                              <td className="py-2 px-2">
                                                <span className="w-6 h-6 rounded-full bg-primary-100 text-primary-700 text-xs font-bold flex items-center justify-center">
                                                  {seed.seed_number}
                                                </span>
                                              </td>
                                              <td className="py-2 px-2 font-semibold text-slate-800">{seed.athlete_name}</td>
                                              <td className="py-2 px-2 text-slate-500 text-xs">{seed.athlete_club}</td>
                                              <td className="py-2 px-2">
                                                <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs">{seed.belt_rank}</span>
                                              </td>
                                              <td className="py-2 px-2 text-slate-500 text-xs">{seed.weight_kg ? `${seed.weight_kg} kg` : '—'}</td>
                                              <td className="py-2 px-2">
                                                <span className="font-semibold text-primary-600 text-xs">{seed.ranking_points} pts</span>
                                              </td>
                                              <td className="py-2 px-2">
                                                <button onClick={() => handleRemoveSeed(seed.id, pool.id)} className="p-1 text-slate-300 hover:text-red-500 transition-colors rounded">
                                                  <X size={13} />
                                                </button>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════
                TAB: ROUND STRUCTURE
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'rounds' && (
              <div>
                {/* Config selector */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-5">
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Configuration active</label>
                  <select
                    value={selectedConfigId}
                    onChange={e => setSelectedConfigId(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                  >
                    <option value="">— Sélectionner une configuration —</option>
                    {configs.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.category_name} — {DISCIPLINES.find(d => d.value === c.discipline)?.label} ({STATUS_CONFIG[c.config_status].label})
                      </option>
                    ))}
                  </select>
                </div>

                {!selectedConfigId ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                    <Hash size={36} className="text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500 font-medium">Sélectionnez une configuration pour voir la structure des rounds</p>
                  </div>
                ) : rounds.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                    <Hash size={36} className="text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500 font-medium">Aucun round configuré</p>
                    <p className="text-slate-400 text-sm mt-1">Les rounds sont générés automatiquement lors de la création de la configuration</p>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-bold text-slate-800">
                        Structure des Rounds
                        <span className="ml-2 text-xs font-normal text-slate-400">({rounds.length} rounds)</span>
                      </h2>
                      <button onClick={fetchRounds} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                        <RefreshCw size={15} />
                      </button>
                    </div>

                    {/* Timeline */}
                    <div className="relative">
                      <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-slate-200" />
                      <div className="space-y-3">
                        {rounds.map((round, idx) => (
                          <div key={round.id} className="relative pl-14">
                            {/* Circle */}
                            <div className={`absolute left-3.5 top-4 w-5 h-5 rounded-full border-2 flex items-center justify-center text-xs font-bold z-10 ${
                              round.round_type === 'final' ? 'bg-amber-400 border-amber-500 text-white' :
                              round.round_type === 'semifinal' ? 'bg-primary-500 border-primary-600 text-white' :
                              round.round_type === 'bronze_final'? 'bg-orange-400 border-orange-500 text-white' : 'bg-white border-slate-300 text-slate-500'
                            }`}>
                              {round.round_number}
                            </div>

                            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                              {round.isEditing ? (
                                <div className="p-4 space-y-3">
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-xs font-semibold text-slate-500 mb-1">Label</label>
                                      <input
                                        value={round.round_label}
                                        onChange={e => setRounds(prev => prev.map(r => r.id === round.id ? { ...r, round_label: e.target.value } : r))}
                                        className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-xs font-semibold text-slate-500 mb-1">Type</label>
                                      <select
                                        value={round.round_type}
                                        onChange={e => setRounds(prev => prev.map(r => r.id === round.id ? { ...r, round_type: e.target.value as RoundType } : r))}
                                        className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                                      >
                                        {ROUND_TYPES.map(rt => <option key={rt.value} value={rt.value}>{rt.label}</option>)}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-xs font-semibold text-slate-500 mb-1">Durée (min)</label>
                                      <input
                                        type="number"
                                        value={round.duration_minutes}
                                        onChange={e => setRounds(prev => prev.map(r => r.id === round.id ? { ...r, duration_minutes: parseInt(e.target.value) || 30 } : r))}
                                        className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                                        min={5} max={480}
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-xs font-semibold text-slate-500 mb-1">Ring</label>
                                      <input
                                        type="number"
                                        value={round.ring_number || ''}
                                        onChange={e => setRounds(prev => prev.map(r => r.id === round.id ? { ...r, ring_number: parseInt(e.target.value) || null } : r))}
                                        className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                                        min={1}
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1">Notes</label>
                                    <input
                                      value={round.notes}
                                      onChange={e => setRounds(prev => prev.map(r => r.id === round.id ? { ...r, notes: e.target.value } : r))}
                                      className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                                    />
                                  </div>
                                  <div className="flex gap-2 justify-end">
                                    <button
                                      onClick={() => setRounds(prev => prev.map(r => r.id === round.id ? { ...r, isEditing: false } : r))}
                                      className="px-3 py-1.5 text-slate-600 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50"
                                    >
                                      Annuler
                                    </button>
                                    <button
                                      onClick={() => handleUpdateRound(round.id, round)}
                                      className="px-3 py-1.5 bg-primary-600 text-white rounded-lg text-xs font-semibold hover:bg-primary-700 flex items-center gap-1"
                                    >
                                      <Save size={12} /> Sauvegarder
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="p-4 flex items-center justify-between">
                                  <div className="flex items-center gap-4">
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className="font-bold text-slate-900 text-sm">{round.round_label}</span>
                                        <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs">
                                          {ROUND_TYPES.find(rt => rt.value === round.round_type)?.label}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-500">
                                        <span className="flex items-center gap-1"><Clock size={11} /> {round.duration_minutes} min</span>
                                        {round.ring_number && <span className="flex items-center gap-1"><Target size={11} /> Ring {round.ring_number}</span>}
                                        {round.scheduled_start && <span className="flex items-center gap-1"><Calendar size={11} /> {new Date(round.scheduled_start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    onClick={() => setRounds(prev => prev.map(r => r.id === round.id ? { ...r, isEditing: true } : r))}
                                    className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                                  >
                                    <Edit2 size={14} />
                                  </button>
                                </div>
                              )}
                            </div>

                            {idx < rounds.length - 1 && (
                              <div className="flex items-center gap-1 mt-1 mb-1 pl-2">
                                <ArrowRight size={12} className="text-slate-300" />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════
                TAB: BRACKET PREVIEW
            ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'preview' && (
              <div>
                <div className="bracket-no-print bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-5">
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Configuration à visualiser</label>
                  <select
                    value={selectedConfigId}
                    onChange={e => setSelectedConfigId(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                  >
                    <option value="">— Sélectionner une configuration —</option>
                    {filteredConfigs.map(c => (
                      <option key={c.id} value={c.id}>{c.category_name} ({DISCIPLINES.find(d => d.value === c.discipline)?.label})</option>
                    ))}
                  </select>
                </div>
                {selectedConfig ? (
                  <BracketPreview
                    key={selectedConfig.id}
                    config={selectedConfig}
                    competitionName={competitions.find(c => c.id === selectedCompetition)?.name || ''}
                    refreshKey={previewRefreshKey}
                  />
                ) : (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                    <Eye size={36} className="text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500 font-medium">Sélectionnez une configuration pour afficher le bracket</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL: New Config
      ══════════════════════════════════════════════════════════════════════ */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Nouvelle Configuration Bracket</h3>
              <button onClick={() => setShowConfigModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Discipline */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Discipline</label>
                <div className="flex gap-2">
                  {DISCIPLINES.map(d => (
                    <button
                      key={d.value}
                      onClick={() => setConfigForm(f => ({ ...f, discipline: d.value }))}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border text-sm font-semibold transition-all ${
                        configForm.discipline === d.value
                          ? `${d.bg} ${d.color} ${d.border} ring-1 ring-offset-1 ring-current`
                          : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {d.icon} {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Catégorie *</label>
                <input
                  value={configForm.category_name}
                  onChange={e => setConfigForm(f => ({ ...f, category_name: e.target.value }))}
                  placeholder="ex: -68kg Hommes Senior"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              {/* Format */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Format Bracket</label>
                <select
                  value={configForm.bracket_format}
                  onChange={e => setConfigForm(f => ({ ...f, bracket_format: e.target.value as BracketFormat }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {BRACKET_FORMATS.map(f => <option key={f.value} value={f.value}>{f.label} — {f.description}</option>)}
                </select>
              </div>

              {/* Seeding */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Algorithme de Seeding</label>
                <select
                  value={configForm.seeding_algorithm}
                  onChange={e => setConfigForm(f => ({ ...f, seeding_algorithm: e.target.value as SeedingAlgorithm }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {SEEDING_ALGORITHMS.map(a => <option key={a.value} value={a.value}>{a.label} — {a.description}</option>)}
                </select>
              </div>

              {/* Pools & Athletes */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Nb Poules</label>
                  <input
                    type="number"
                    value={configForm.total_pools}
                    onChange={e => setConfigForm(f => ({ ...f, total_pools: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    min={1} max={32}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Athlètes/Poule</label>
                  <input
                    type="number"
                    value={configForm.athletes_per_pool}
                    onChange={e => setConfigForm(f => ({ ...f, athletes_per_pool: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    min={2} max={64}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Nb Rounds</label>
                  <input
                    type="number"
                    value={configForm.total_rounds}
                    onChange={e => setConfigForm(f => ({ ...f, total_rounds: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    min={1} max={8}
                  />
                </div>
              </div>

              {/* Byes */}
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setConfigForm(f => ({ ...f, allow_byes: !f.allow_byes }))}
                  className={`w-10 h-5 rounded-full transition-colors relative ${configForm.allow_byes ? 'bg-primary-500' : 'bg-slate-200'}`}
                >
                  <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${configForm.allow_byes ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
                <span className="text-sm text-slate-700 font-medium">Autoriser les Byes (exemptions)</span>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Notes</label>
                <textarea
                  value={configForm.notes}
                  onChange={e => setConfigForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                  placeholder="Notes optionnelles..."
                />
              </div>

              {/* Info box */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex gap-2">
                <AlertCircle size={15} className="text-blue-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-blue-700">
                  Les poules et rounds seront générés automatiquement selon la configuration. Vous pourrez les personnaliser ensuite.
                </p>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-slate-100">
              <button onClick={() => setShowConfigModal(false)} className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors">
                Annuler
              </button>
              <button
                onClick={handleSaveConfig}
                disabled={savingConfig}
                className="flex-1 py-2.5 bg-primary-600 text-white rounded-xl text-sm font-semibold hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {savingConfig ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Créer Configuration
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL: New Pool
      ══════════════════════════════════════════════════════════════════════ */}
      {showPoolModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Ajouter une Poule</h3>
              <button onClick={() => setShowPoolModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Label Poule *</label>
                <input
                  value={poolForm.pool_label}
                  onChange={e => setPoolForm(f => ({ ...f, pool_label: e.target.value }))}
                  placeholder="ex: Poule A"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Poids min (kg)</label>
                  <input type="number" value={poolForm.weight_min} onChange={e => setPoolForm(f => ({ ...f, weight_min: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" step="0.1" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Poids max (kg)</label>
                  <input type="number" value={poolForm.weight_max} onChange={e => setPoolForm(f => ({ ...f, weight_max: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" step="0.1" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Catégorie d'âge</label>
                  <input value={poolForm.age_category} onChange={e => setPoolForm(f => ({ ...f, age_category: e.target.value }))} placeholder="ex: Senior" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Genre</label>
                  <select value={poolForm.gender} onChange={e => setPoolForm(f => ({ ...f, gender: e.target.value as 'M' | 'F' | 'Mixed' }))} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    <option value="M">Hommes</option>
                    <option value="F">Femmes</option>
                    <option value="Mixed">Mixte</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Ring N°</label>
                <input type="number" value={poolForm.ring_number} onChange={e => setPoolForm(f => ({ ...f, ring_number: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" min={1} />
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-slate-100">
              <button onClick={() => setShowPoolModal(false)} className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors">Annuler</button>
              <button onClick={handleSavePool} disabled={savingPool} className="flex-1 py-2.5 bg-primary-600 text-white rounded-xl text-sm font-semibold hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {savingPool ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Créer Poule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL: Add Seed
      ══════════════════════════════════════════════════════════════════════ */}
      {showSeedModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Ajouter un Athlète</h3>
              <button onClick={() => setShowSeedModal(null)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Nom Athlète *</label>
                <input value={seedForm.athlete_name} onChange={e => setSeedForm(f => ({ ...f, athlete_name: e.target.value }))} placeholder="Prénom Nom" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Club</label>
                <input value={seedForm.athlete_club} onChange={e => setSeedForm(f => ({ ...f, athlete_club: e.target.value }))} placeholder="Nom du club" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Grade Ceinture</label>
                  <select value={seedForm.belt_rank} onChange={e => setSeedForm(f => ({ ...f, belt_rank: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    {BELT_RANKS.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Poids (kg)</label>
                  <input type="number" value={seedForm.weight_kg} onChange={e => setSeedForm(f => ({ ...f, weight_kg: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" step="0.1" min={0} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Points de Classement</label>
                <input type="number" value={seedForm.ranking_points} onChange={e => setSeedForm(f => ({ ...f, ranking_points: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" min={0} />
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-slate-100">
              <button onClick={() => setShowSeedModal(null)} className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors">Annuler</button>
              <button onClick={() => handleSaveSeed(showSeedModal)} disabled={savingSeed} className="flex-1 py-2.5 bg-primary-600 text-white rounded-xl text-sm font-semibold hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {savingSeed ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Ajouter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
