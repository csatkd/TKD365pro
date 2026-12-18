'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { canWriteBracketData } from '@/lib/bracketPermissions';
import { createClient } from '@/lib/supabase/client';
import { GitBranch, Shuffle, Trophy, Users, Zap, Star, Swords, Plus, Trash2, CheckCircle2, Eye, Edit2, Shield, ChevronDown, ChevronUp, Activity, MapPin, Hash, ArrowRight, BarChart2, Loader2, X, Save, Play, RotateCcw, AlertTriangle, AlertCircle, ShieldCheck, Link2, Link2Off, Search, ListChecks, Clock } from 'lucide-react';
import { shuffleForDraw } from '@/lib/randomDraw';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type SeedingMethod = 'belt_and_category' | 'belt_rank' | 'weight_category' | 'random';
type BracketStatus = 'draft' | 'preview' | 'published' | 'archived';
type TatamiStatus = 'available' | 'active' | 'break' | 'closed';

interface DirectoryAthlete {
  id: string;
  name: string;
  club: string;
  belt: string;
  weight: string;
  category: string;
  status: string;
  license_no: string;
}

interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  seed_id: string | null;
}

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  comp_type: string | null;
}

interface AthleteSeed {
  id?: string;
  athlete_id?: string | null;
  athlete_name: string;
  athlete_club: string;
  belt_rank: string;
  belt_rank_order: number;
  weight_category: string;
  age_category: string;
  seed_number: number;
  matchup_slot: number;
  is_bye: boolean;
}

interface BracketSession {
  id?: string;
  competition_id: string;
  discipline: Discipline;
  category_name: string;
  seeding_method: SeedingMethod;
  status: BracketStatus;
  total_athletes: number;
  total_matchups: number;
  generation_notes: string;
  seeds: AthleteSeed[];
  isExpanded: boolean;
  isSaving: boolean;
  issues?: ValidationIssue[];
  isValidating?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  published_at?: string | null;
}

interface TatamiEntry {
  id?: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string;
  discipline: Discipline | null;
  category_name: string;
  status: TatamiStatus;
  current_match: string;
  assigned_athletes: number;
  notes: string;
  isEditing: boolean;
}

interface AthleteForm {
  athlete_id?: string | null;
  athlete_name: string;
  athlete_club: string;
  belt_rank: string;
  weight_category: string;
  age_category: string;
}

interface WeighedInCategory {
  key: string;
  label: string;
  athletes: AthleteForm[];
}

type ActiveTab = 'brackets' | 'tracker' | 'tatamis' | 'overview';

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

const STATUS_CONFIG: Record<BracketStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  draft:     { label: 'Brouillon',       color: 'text-slate-600',   bg: 'bg-slate-100',   border: 'border-slate-200',   icon: <Edit2 size={12} /> },
  preview:   { label: 'Prévisualisation',color: 'text-blue-700',    bg: 'bg-blue-50',     border: 'border-blue-200',    icon: <Eye size={12} /> },
  published: { label: 'Publié',          color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-200', icon: <CheckCircle2 size={12} /> },
  archived:  { label: 'Archivé',         color: 'text-slate-400',   bg: 'bg-slate-50',    border: 'border-slate-200',   icon: <Shield size={12} /> },
};

const TATAMI_STATUS_CONFIG: Record<TatamiStatus, { label: string; color: string; bg: string; dot: string }> = {
  available: { label: 'Disponible', color: 'text-emerald-700', bg: 'bg-emerald-50', dot: 'bg-emerald-500' },
  active:    { label: 'En cours',   color: 'text-blue-700',    bg: 'bg-blue-50',    dot: 'bg-blue-500' },
  break:     { label: 'Pause',      color: 'text-amber-700',   bg: 'bg-amber-50',   dot: 'bg-amber-500' },
  closed:    { label: 'Fermé',      color: 'text-slate-500',   bg: 'bg-slate-100',  dot: 'bg-slate-400' },
};

const EMPTY_ATHLETE: AthleteForm = {
  athlete_id: null, athlete_name: '', athlete_club: '', belt_rank: 'Ceinture Noire 1er Dan',
  weight_category: '', age_category: '',
};

const BELT_ID_TO_RANK: Record<string, string> = {
  blanche: 'Ceinture Blanche',
  jaune: 'Ceinture Jaune',
  orange: 'Ceinture Jaune',
  verte: 'Ceinture Verte',
  bleue: 'Ceinture Bleue',
  rouge: 'Ceinture Rouge',
  '1dan': 'Ceinture Noire 1er Dan',
  '2dan': 'Ceinture Noire 2e Dan',
  '3dan': 'Ceinture Noire 3e Dan',
  '4dan': 'Ceinture Noire 4e Dan',
  '5dan': 'Ceinture Noire 4e Dan',
  '6dan': 'Ceinture Noire 4e Dan',
};

const ISSUE_LABELS: Record<string, string> = {
  MIN_ATHLETES: 'Effectif insuffisant',
  UNLINKED: 'Slot non lié',
  DUPLICATE_ATHLETE: 'Athlète en double',
  DUPLICATE_SEED: 'Seed en double',
  SLOT_OVERFLOW: 'Slot surchargé',
  INACTIVE_ATHLETE: 'Athlète inactif',
  ALREADY_IN_OTHER_BRACKET: 'Déjà dans un autre bracket',
  ODD_COUNT: 'Nombre impair',
  LICENSE_INVALID: 'Licence',
  MEDICAL_INVALID: 'Certificat médical',
};

// ─── Auto-seeding logic ───────────────────────────────────────────────────────

function autoSeedAthletes(athletes: AthleteForm[], method: SeedingMethod): AthleteSeed[] {
  const withOrder = athletes.map((a) => ({
    ...a,
    belt_rank_order: BELT_RANKS.find(b => b.label === a.belt_rank)?.order ?? 99,
  }));

  let sorted: typeof withOrder;
  if (method === 'belt_rank') {
    sorted = [...withOrder].sort((a, b) => a.belt_rank_order - b.belt_rank_order);
  } else if (method === 'weight_category') {
    sorted = [...withOrder].sort((a, b) =>
      (a.age_category + a.weight_category).localeCompare(b.age_category + b.weight_category)
    );
  } else if (method === 'random') {
    sorted = shuffleForDraw(withOrder);
  } else {
    sorted = [...withOrder].sort((a, b) => {
      if (a.belt_rank_order !== b.belt_rank_order) return a.belt_rank_order - b.belt_rank_order;
      return (a.age_category + a.weight_category).localeCompare(b.age_category + b.weight_category);
    });
  }

  const n = sorted.length;
  return sorted.map((a, i) => {
    const slot = i < Math.ceil(n / 2) ? i + 1 : n - i;
    return {
      athlete_id: a.athlete_id ?? null,
      athlete_name: a.athlete_name,
      athlete_club: a.athlete_club,
      belt_rank: a.belt_rank,
      belt_rank_order: a.belt_rank_order,
      weight_category: a.weight_category,
      age_category: a.age_category,
      seed_number: i + 1,
      matchup_slot: slot,
      is_bye: false,
    };
  });
}

function groupMatchups(seeds: AthleteSeed[]): { slot: number; a: AthleteSeed; b: AthleteSeed | null }[] {
  const slots: Record<number, AthleteSeed[]> = {};
  seeds.forEach(s => {
    if (!slots[s.matchup_slot]) slots[s.matchup_slot] = [];
    slots[s.matchup_slot].push(s);
  });
  return Object.entries(slots).map(([slot, pair]) => ({
    slot: Number(slot),
    a: pair[0],
    b: pair[1] ?? null,
  })).sort((a, b) => a.slot - b.slot);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function TournamentBracketManagementPage() {
  const { user, profile, isSuperAdmin } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('brackets');
  const canWriteBrackets = canWriteBracketData(profile, isSuperAdmin);
  const visibleTab: ActiveTab =
    !canWriteBrackets && ['brackets', 'tracker'].includes(activeTab) ? 'tatamis' : activeTab;
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'disconnected'>('disconnected');

  // Bracket state
  const [sessions, setSessions] = useState<BracketSession[]>([]);
  const [showNewBracket, setShowNewBracket] = useState(false);
  const [newBracket, setNewBracket] = useState<Omit<BracketSession, 'seeds' | 'isExpanded' | 'isSaving' | 'total_athletes' | 'total_matchups'>>({
    competition_id: '',
    discipline: 'kyorugi',
    category_name: '',
    seeding_method: 'belt_and_category',
    status: 'draft',
    generation_notes: '',
  });
  const [athleteForms, setAthleteForms] = useState<AthleteForm[]>([{ ...EMPTY_ATHLETE }]);

  // Athlete directory (for linking slots to real athlete records)
  const [directory, setDirectory] = useState<DirectoryAthlete[]>([]);
  const [pickerRow, setPickerRow] = useState<number | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [weighedInCategories, setWeighedInCategories] = useState<WeighedInCategory[]>([]);
  const [selectedWeighedInCategory, setSelectedWeighedInCategory] = useState('');
  const [weighedInLoading, setWeighedInLoading] = useState(false);
  const [weighedInError, setWeighedInError] = useState('');
  const [weighedInSkippedCount, setWeighedInSkippedCount] = useState(0);

  // Seed editing (existing brackets)
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [seedPicker, setSeedPicker] = useState<{ sessionId: string; seedId: string } | null>(null);
  const [seedPickerQuery, setSeedPickerQuery] = useState('');

  // Tatami state
  const [tatamis, setTatamis] = useState<TatamiEntry[]>([]);
  const [showNewTatami, setShowNewTatami] = useState(false);
  const [newTatami, setNewTatami] = useState<Omit<TatamiEntry, 'id' | 'isEditing'>>({
    competition_id: '',
    tatami_number: 1,
    tatami_name: '',
    discipline: null,
    category_name: '',
    status: 'available',
    current_match: '',
    assigned_athletes: 0,
    notes: '',
  });

  // KPIs
  const [kpis, setKpis] = useState({ totalBrackets: 0, publishedBrackets: 0, totalTatamis: 0, activeTatamis: 0 });

  // Tracker (status / validation overview)
  const [trackerStatusFilter, setTrackerStatusFilter] = useState<'all' | BracketStatus>('all');
  const [trackerValidating, setTrackerValidating] = useState(false);
  const [trackerSearch, setTrackerSearch] = useState('');

  // ─── Auth guard ───────────────────────────────────────────────────────────
  const isAllowed =
    profile?.isActive === true &&
    (isSuperAdmin ||
      ['coach', 'federation', 'maitre', 'club', 'ligue', 'admin', 'staff'].includes(profile.role));

  // ─── Load competitions ────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, comp_type')
        .order('date_start', { ascending: false })
        .limit(50);
      if (error) { console.log('competitions error:', error.message); return; }
      setCompetitions(data || []);
      if (data && data.length > 0 && !selectedCompId) {
        setSelectedCompId(data[0].id);
        setNewBracket(p => ({ ...p, competition_id: data[0].id }));
        setNewTatami(p => ({ ...p, competition_id: data[0].id }));
      }
    } catch (e: any) { console.log('load competitions error:', e.message); }
  }, [supabase, selectedCompId]);

  // ─── Load athlete directory ───────────────────────────────────────────────

  const loadDirectory = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('athletes')
        .select('id, name, club, belt, weight, category, status, license_no')
        .order('name', { ascending: true })
        .limit(1000);
      if (error) { console.log('athletes directory error:', error.message); return; }
      setDirectory((data || []).map((a: any) => ({
        id: a.id,
        name: a.name ?? '',
        club: a.club ?? '',
        belt: a.belt ?? '',
        weight: a.weight ?? '',
        category: a.category ?? '',
        status: a.status ?? '',
        license_no: a.license_no ?? '',
      })));
    } catch (e: any) { console.log('load directory error:', e.message); }
  }, [supabase]);

  // ─── Load bracket sessions ────────────────────────────────────────────────

  const loadSessions = useCallback(async (compId: string) => {
    if (!compId) return;
    try {
      const { data: sessData, error: sessErr } = await supabase
        .from('bracket_generation_sessions')
        .select('*')
        .eq('competition_id', compId)
        .order('created_at', { ascending: false });
      if (sessErr) { console.log('sessions error:', sessErr.message); return; }

      const sessionList: BracketSession[] = [];
      for (const s of (sessData || [])) {
        const { data: seedData } = await supabase
          .from('bracket_athlete_seeds')
          .select('*')
          .eq('session_id', s.id)
          .order('seed_number', { ascending: true });

        sessionList.push({
          id: s.id,
          competition_id: s.competition_id,
          discipline: s.discipline ?? 'kyorugi',
          category_name: s.category_name ?? '',
          seeding_method: s.seeding_method ?? 'belt_and_category',
          status: s.status ?? 'draft',
          total_athletes: s.total_athletes ?? 0,
          total_matchups: s.total_matchups ?? 0,
          generation_notes: s.generation_notes ?? '',
          created_at: s.created_at ?? null,
          updated_at: s.updated_at ?? null,
          published_at: s.published_at ?? null,
          seeds: (seedData || []).map((sd: any) => ({
            id: sd.id,
            athlete_id: sd.athlete_id ?? null,
            athlete_name: sd.athlete_name ?? '',
            athlete_club: sd.athlete_club ?? '',
            belt_rank: sd.belt_rank ?? '',
            belt_rank_order: sd.belt_rank_order ?? 99,
            weight_category: sd.weight_category ?? '',
            age_category: sd.age_category ?? '',
            seed_number: sd.seed_number ?? 0,
            matchup_slot: sd.matchup_slot ?? 0,
            is_bye: sd.is_bye ?? false,
          })),
          isExpanded: false,
          isSaving: false,
        });
      }
      setSessions(prev => sessionList.map(ns => {
        const old = prev.find(p => p.id === ns.id);
        return old ? { ...ns, isExpanded: old.isExpanded, issues: old.issues } : ns;
      }));
    } catch (e: any) { console.log('load sessions error:', e.message); }
  }, [supabase]);

  // ─── Load tatamis ─────────────────────────────────────────────────────────

  const loadTatamis = useCallback(async (compId: string) => {
    if (!compId) return;
    try {
      const { data, error } = await supabase
        .from('tatami_sessions')
        .select('*')
        .eq('competition_id', compId)
        .order('tatami_number', { ascending: true });
      if (error) { console.log('tatamis error:', error.message); return; }
      setTatamis((data || []).map((t: any) => ({
        id: t.id,
        competition_id: t.competition_id,
        tatami_number: t.tatami_number ?? 1,
        tatami_name: t.tatami_name ?? `Tatami ${t.tatami_number}`,
        discipline: t.discipline ?? null,
        category_name: t.category_name ?? '',
        status: t.status ?? 'available',
        current_match: t.current_match ?? '',
        assigned_athletes: t.assigned_athletes ?? 0,
        notes: t.notes ?? '',
        isEditing: false,
      })));
    } catch (e: any) { console.log('load tatamis error:', e.message); }
  }, [supabase]);

  // ─── Initial load ─────────────────────────────────────────────────────────

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await loadCompetitions();
      await loadDirectory();
      setLoading(false);
    };
    init();
  }, [loadCompetitions, loadDirectory]);

  // Kyorugi brackets should start from approved registrations whose weigh-in
  // confirmed a category, not the athlete directory's stale profile weight.
  useEffect(() => {
    if (!showNewBracket || newBracket.discipline !== 'kyorugi' || !newBracket.competition_id) {
      setWeighedInCategories([]);
      setSelectedWeighedInCategory('');
      setWeighedInError('');
      setWeighedInSkippedCount(0);
      return;
    }

    let cancelled = false;
    const loadWeighedInEntries = async () => {
      setWeighedInLoading(true);
      setWeighedInError('');
      setWeighedInSkippedCount(0);
      try {
        const { data, error } = await supabase
          .from('athlete_competition_entries')
          .select(`
            id,
            athlete_id,
            entry_status,
            admin_approval_status,
            discipline,
            weigh_in_status,
            weigh_in_category_confirmed,
            category:competition_categories!athlete_competition_entries_category_id_fkey (
              age_group,
              gender
            ),
            athlete:athletes!athlete_competition_entries_athlete_id_fkey (
              name,
              club,
              belt,
              status,
              gender
            )
          `)
          .eq('competition_id', newBracket.competition_id)
          .eq('weigh_in_status', 'passed')
          .ilike('discipline', 'kyorugi')
          .limit(1000);

        if (error) throw error;

        const groups = new Map<string, WeighedInCategory>();
        let skipped = 0;
        for (const row of (data ?? []) as any[]) {
          const athlete = Array.isArray(row.athlete) ? row.athlete[0] : row.athlete;
          const category = Array.isArray(row.category) ? row.category[0] : row.category;
          const statuses = [row.entry_status, row.admin_approval_status]
            .map((status) => String(status ?? '').toLowerCase());
          const isApproved = statuses.some((status) => status === 'approved' || status === 'confirmed');
          const isRejected = statuses.includes('rejected');
          const weightCategory = String(row.weigh_in_category_confirmed ?? '').trim();
          const ageCategory = String(category?.age_group ?? '').trim();
          const gender = String(category?.gender ?? athlete?.gender ?? '').trim().toUpperCase();

          if (!athlete || athlete.status !== 'actif' || !isApproved || isRejected || !weightCategory || !ageCategory || !gender) {
            skipped += 1;
            continue;
          }

          const genderLabel = gender === 'H' ? 'Hommes' : gender === 'F' ? 'Femmes' : gender;
          const label = `${ageCategory} · ${genderLabel} · ${weightCategory}`;
          const key = JSON.stringify([ageCategory, gender, weightCategory]);
          const group = groups.get(key) ?? { key, label, athletes: [] };
          const athleteId = String(row.athlete_id);
          if (!group.athletes.some((candidate) => candidate.athlete_id === athleteId)) {
            group.athletes.push({
              athlete_id: athleteId,
              athlete_name: String(athlete.name ?? ''),
              athlete_club: String(athlete.club ?? ''),
              belt_rank: BELT_ID_TO_RANK[String(athlete.belt ?? '').toLowerCase()] ?? 'Ceinture Blanche',
              weight_category: weightCategory,
              age_category: ageCategory,
            });
          }
          groups.set(key, group);
        }

        if (!cancelled) {
          setWeighedInCategories([...groups.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr')));
          setWeighedInSkippedCount(skipped);
          setSelectedWeighedInCategory('');
        }
      } catch (e: any) {
        if (!cancelled) setWeighedInError(e?.message || 'Impossible de charger les pesées confirmées.');
      } finally {
        if (!cancelled) setWeighedInLoading(false);
      }
    };

    loadWeighedInEntries();
    return () => { cancelled = true; };
  }, [showNewBracket, newBracket.discipline, newBracket.competition_id, supabase]);

  useEffect(() => {
    if (!selectedCompId) return;
    loadSessions(selectedCompId);
    loadTatamis(selectedCompId);
  }, [selectedCompId, loadSessions, loadTatamis]);

  // ─── KPIs ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    setKpis({
      totalBrackets: sessions.length,
      publishedBrackets: sessions.filter(s => s.status === 'published').length,
      totalTatamis: tatamis.length,
      activeTatamis: tatamis.filter(t => t.status === 'active').length,
    });
  }, [sessions, tatamis]);

  // ─── Real-time subscription ───────────────────────────────────────────────

  useEffect(() => {
    if (!selectedCompId) return;
    const channel = supabase
      .channel(`bracket_mgmt_${selectedCompId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_generation_sessions', filter: `competition_id=eq.${selectedCompId}` }, () => {
        loadSessions(selectedCompId);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions', filter: `competition_id=eq.${selectedCompId}` }, () => {
        loadTatamis(selectedCompId);
      })
      .subscribe((status: string) => {
        setRealtimeStatus(status === 'SUBSCRIBED' ? 'connected' : 'disconnected');
      });
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase, loadSessions, loadTatamis]);

  // ─── Create bracket ───────────────────────────────────────────────────────

  const handleCreateBracket = async () => {
    if (!newBracket.category_name.trim()) { showToast('Nom de catégorie requis', 'error'); return; }
    if (!newBracket.competition_id) { showToast('Sélectionnez une compétition', 'error'); return; }
    if (newBracket.discipline === 'kyorugi' && weighedInLoading) {
      showToast('Attendez la fin du chargement des inscriptions pesées.', 'error');
      return;
    }
    let validAthletes = athleteForms.filter(a => a.athlete_name.trim());
    if (validAthletes.length < 2) { showToast('Minimum 2 athlètes requis', 'error'); return; }
    if (validAthletes.some(a => !a.athlete_id)) { showToast('Chaque athlète doit être lié à un enregistrement de l\'annuaire', 'error'); return; }
    const linkedIds = validAthletes.map(a => a.athlete_id as string);
    if (new Set(linkedIds).size !== linkedIds.length) { showToast('Un athlète apparaît plusieurs fois dans la liste', 'error'); return; }

    if (newBracket.discipline === 'kyorugi' && weighedInCategories.length > 0) {
      const category = weighedInCategories.find(item => item.key === selectedWeighedInCategory);
      if (!category) {
        showToast('Choisissez une catégorie issue des pesées confirmées.', 'error');
        return;
      }
      const officialEntries = new Map(category.athletes.map(athlete => [athlete.athlete_id, athlete]));
      if (validAthletes.some(athlete => !athlete.athlete_id || !officialEntries.has(athlete.athlete_id))) {
        showToast('Chaque athlète Kyorugi doit avoir une inscription approuvée et une pesée validée dans cette catégorie.', 'error');
        return;
      }
      validAthletes = validAthletes.map(athlete => {
        const officialEntry = officialEntries.get(athlete.athlete_id as string)!;
        return {
          ...athlete,
          weight_category: officialEntry.weight_category,
          age_category: officialEntry.age_category,
        };
      });
    }

    const seeds = autoSeedAthletes(validAthletes, newBracket.seeding_method);
    const matchupCount = Math.ceil(seeds.length / 2);
    const requestedStatus = newBracket.status;
    const initialStatus: BracketStatus = requestedStatus === 'published' ? 'preview' : requestedStatus;

    try {
      const { data: sess, error: sessErr } = await supabase
        .from('bracket_generation_sessions')
        .insert({
          competition_id: newBracket.competition_id,
          discipline: newBracket.discipline,
          category_name: newBracket.category_name,
          seeding_method: newBracket.seeding_method,
          status: initialStatus,
          total_athletes: validAthletes.length,
          total_matchups: matchupCount,
          generation_notes: newBracket.generation_notes,
          created_by: user?.id,
        })
        .select()
        .single();
      if (sessErr) { console.log('create session error:', sessErr.message); showToast('Erreur création bracket', 'error'); return; }

      const seedRows = seeds.map(s => ({
        session_id: sess.id,
        competition_id: newBracket.competition_id,
        discipline: newBracket.discipline,
        category_name: newBracket.category_name,
        athlete_id: s.athlete_id ?? null,
        athlete_name: s.athlete_name,
        athlete_club: s.athlete_club,
        belt_rank: s.belt_rank,
        belt_rank_order: s.belt_rank_order,
        weight_category: s.weight_category,
        age_category: s.age_category,
        seed_number: s.seed_number,
        matchup_slot: s.matchup_slot,
        is_bye: s.is_bye,
      }));

      const { error: seedErr } = await supabase.from('bracket_athlete_seeds').insert(seedRows);
      if (seedErr) {
        console.log('create seeds error:', seedErr.message);
        await supabase.from('bracket_generation_sessions').delete().eq('id', sess.id);
        showToast(`Erreur création des seeds : ${seedErr.message}`, 'error');
        return;
      }

      showToast(
        requestedStatus === 'published'
          ? `Bracket créé en prévisualisation — validez puis publiez (${validAthletes.length} athlètes)`
          : `Bracket créé — ${validAthletes.length} athlètes auto-seedés`,
        'success'
      );
      setShowNewBracket(false);
      setSelectedWeighedInCategory('');
      setAthleteForms([{ ...EMPTY_ATHLETE }]);
      setNewBracket(p => ({ ...p, category_name: '', generation_notes: '' }));
      await loadSessions(newBracket.competition_id);
    } catch (e: any) { console.log('create bracket error:', e.message); showToast('Erreur création bracket', 'error'); }
  };

  // ─── Update bracket status ────────────────────────────────────────────────

  const handleUpdateStatus = async (sessionId: string, newStatus: BracketStatus) => {
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: true } : s));
    try {
      if (newStatus === 'published') {
        const issues = await runValidation(sessionId);
        const blocking = issues.filter(i => i.severity === 'error');
        if (blocking.length > 0) {
          setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: false, isExpanded: true } : s));
          showToast(`Publication bloquée : ${blocking.length} erreur(s) à corriger`, 'error');
          return;
        }
      }
      const { error } = await supabase
        .from('bracket_generation_sessions')
        .update({ status: newStatus })
        .eq('id', sessionId);
      if (error) {
        console.log('update status error:', error.message);
        setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: false } : s));
        showToast(`Erreur mise à jour statut : ${error.message}`, 'error');
        return;
      }
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, status: newStatus, isSaving: false } : s));
      showToast(`Statut mis à jour : ${STATUS_CONFIG[newStatus].label}`, 'success');
    } catch (e: any) { console.log('update status error:', e.message); setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: false } : s)); }
  };

  // ─── Validation ───────────────────────────────────────────────────────────

  const runValidation = async (sessionId: string): Promise<ValidationIssue[]> => {
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isValidating: true } : s));
    try {
      const { data, error } = await supabase.rpc('validate_bracket_session', { p_session_id: sessionId });
      if (error) {
        console.log('validate bracket error:', error.message);
        showToast(`Erreur de validation : ${error.message}`, 'error');
        setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isValidating: false } : s));
        return [{ severity: 'error', code: 'VALIDATION_FAILED', message: error.message, seed_id: null }];
      }
      const issues: ValidationIssue[] = (data || []).map((r: any) => ({
        severity: r.severity === 'error' ? 'error' : 'warning',
        code: r.code ?? '',
        message: r.message ?? '',
        seed_id: r.seed_id ?? null,
      }));
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, issues, isValidating: false } : s));
      return issues;
    } catch (e: any) {
      console.log('validate bracket error:', e.message);
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isValidating: false } : s));
      return [{ severity: 'error', code: 'VALIDATION_FAILED', message: e.message, seed_id: null }];
    }
  };

  const handleValidateClick = async (sessionId: string) => {
    const issues = await runValidation(sessionId);
    const errs = issues.filter(i => i.severity === 'error').length;
    const warns = issues.filter(i => i.severity === 'warning').length;
    if (errs === 0 && warns === 0) showToast('Bracket valide — prêt à publier', 'success');
    else if (errs === 0) showToast(`Bracket valide avec ${warns} avertissement(s)`, 'success');
    else showToast(`${errs} erreur(s) bloquante(s) détectée(s)`, 'error');
  };

  const validateAllForTracker = useCallback(async () => {
    const targets = sessions.filter(s => s.id && s.status !== 'archived');
    if (targets.length === 0) return;
    setTrackerValidating(true);
    try {
      const results = await Promise.all(targets.map(async (s) => {
        const { data, error } = await supabase.rpc('validate_bracket_session', { p_session_id: s.id });
        if (error) {
          console.log('tracker validate error:', error.message);
          return { id: s.id as string, issues: [{ severity: 'error', code: 'VALIDATION_FAILED', message: error.message, seed_id: null }] as ValidationIssue[] };
        }
        const issues: ValidationIssue[] = (data || []).map((r: any) => ({
          severity: r.severity === 'error' ? 'error' : 'warning',
          code: r.code ?? '',
          message: r.message ?? '',
          seed_id: r.seed_id ?? null,
        }));
        return { id: s.id as string, issues };
      }));
      setSessions(prev => prev.map(s => {
        const r = results.find(x => x.id === s.id);
        return r ? { ...s, issues: r.issues } : s;
      }));
    } catch (e: any) {
      console.log('tracker validate all error:', e.message);
    } finally {
      setTrackerValidating(false);
    }
  }, [sessions, supabase]);

  const formatDateTime = (iso?: string | null): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  };

  // ─── Seed editing ─────────────────────────────────────────────────────────

  const refreshSession = async (sessionId: string) => {
    if (selectedCompId) await loadSessions(selectedCompId);
    await runValidation(sessionId);
  };

  const syncSessionCounts = async (sessionId: string) => {
    const { data } = await supabase
      .from('bracket_athlete_seeds')
      .select('id, is_bye, matchup_slot')
      .eq('session_id', sessionId);
    const rows = data || [];
    const real = rows.filter((r: any) => !r.is_bye).length;
    const slots = new Set(rows.map((r: any) => r.matchup_slot)).size;
    await supabase.from('bracket_generation_sessions').update({ total_athletes: real, total_matchups: slots }).eq('id', sessionId);
  };

  const unpublishIfNeeded = async (sess: BracketSession) => {
    if (sess.status === 'published' && sess.id) {
      await supabase.from('bracket_generation_sessions').update({ status: 'preview' }).eq('id', sess.id);
    }
  };

  const handleLinkSeed = async (sess: BracketSession, seedId: string, athlete: DirectoryAthlete) => {
    if (!sess.id) return;
    if (sess.seeds.some(s => s.athlete_id === athlete.id && s.id !== seedId)) {
      showToast('Cet athlète est déjà placé dans ce bracket', 'error');
      return;
    }
    const rankLabel = BELT_ID_TO_RANK[athlete.belt] ?? 'Ceinture Blanche';
    const rankOrder = BELT_RANKS.find(b => b.label === rankLabel)?.order ?? 99;
    await unpublishIfNeeded(sess);
    const { error } = await supabase.from('bracket_athlete_seeds').update({
      athlete_id: athlete.id,
      athlete_name: athlete.name,
      athlete_club: athlete.club,
      belt_rank: rankLabel,
      belt_rank_order: rankOrder,
      weight_category: athlete.weight,
      age_category: athlete.category,
      is_bye: false,
    }).eq('id', seedId);
    if (error) { console.log('link seed error:', error.message); showToast(`Erreur liaison : ${error.message}`, 'error'); return; }
    setSeedPicker(null);
    setSeedPickerQuery('');
    await syncSessionCounts(sess.id);
    await refreshSession(sess.id);
    showToast('Athlète lié au slot', 'success');
  };

  const handleToggleBye = async (sess: BracketSession, seed: AthleteSeed) => {
    if (!sess.id || !seed.id) return;
    await unpublishIfNeeded(sess);
    const makeBye = !seed.is_bye;
    const { error } = await supabase.from('bracket_athlete_seeds').update(
      makeBye
        ? { is_bye: true, athlete_id: null, athlete_name: 'BYE', athlete_club: '', belt_rank: '', belt_rank_order: 99 }
        : { is_bye: false, athlete_name: '' }
    ).eq('id', seed.id);
    if (error) { console.log('toggle bye error:', error.message); showToast(`Erreur BYE : ${error.message}`, 'error'); return; }
    await syncSessionCounts(sess.id);
    await refreshSession(sess.id);
  };

  const handleUnlinkSeed = async (sess: BracketSession, seed: AthleteSeed) => {
    if (!sess.id || !seed.id) return;
    await unpublishIfNeeded(sess);
    const { error } = await supabase.from('bracket_athlete_seeds').update({ athlete_id: null }).eq('id', seed.id);
    if (error) { console.log('unlink seed error:', error.message); showToast(`Erreur : ${error.message}`, 'error'); return; }
    await refreshSession(sess.id);
  };

  const handleRemoveSeed = async (sess: BracketSession, seed: AthleteSeed) => {
    if (!sess.id || !seed.id) return;
    if (!confirm('Retirer cette entrée du bracket ?')) return;
    await unpublishIfNeeded(sess);
    const { error } = await supabase.from('bracket_athlete_seeds').delete().eq('id', seed.id);
    if (error) { console.log('remove seed error:', error.message); showToast(`Erreur suppression : ${error.message}`, 'error'); return; }
    await syncSessionCounts(sess.id);
    await refreshSession(sess.id);
    showToast('Entrée retirée', 'success');
  };

  const handleAddSeed = async (sess: BracketSession) => {
    if (!sess.id) return;
    await unpublishIfNeeded(sess);
    const nextSeed = sess.seeds.reduce((m, s) => Math.max(m, s.seed_number), 0) + 1;
    const slotCounts: Record<number, number> = {};
    sess.seeds.forEach(s => { slotCounts[s.matchup_slot] = (slotCounts[s.matchup_slot] ?? 0) + 1; });
    const openSlot = Object.entries(slotCounts).find(([, c]) => c < 2)?.[0];
    const maxSlot = sess.seeds.reduce((m, s) => Math.max(m, s.matchup_slot), 0);
    const { error } = await supabase.from('bracket_athlete_seeds').insert({
      session_id: sess.id,
      competition_id: sess.competition_id,
      discipline: sess.discipline,
      category_name: sess.category_name,
      athlete_name: '',
      seed_number: nextSeed,
      matchup_slot: openSlot ? Number(openSlot) : maxSlot + 1,
      is_bye: false,
    });
    if (error) { console.log('add seed error:', error.message); showToast(`Erreur ajout : ${error.message}`, 'error'); return; }
    await syncSessionCounts(sess.id);
    await refreshSession(sess.id);
  };

  const handleSwapSlots = async (sess: BracketSession, a: AthleteSeed, b: AthleteSeed) => {
    if (!sess.id || !a.id || !b.id) return;
    await unpublishIfNeeded(sess);
    const r1 = await supabase.from('bracket_athlete_seeds').update({ matchup_slot: b.matchup_slot, seed_number: b.seed_number }).eq('id', a.id);
    const r2 = await supabase.from('bracket_athlete_seeds').update({ matchup_slot: a.matchup_slot, seed_number: a.seed_number }).eq('id', b.id);
    if (r1.error || r2.error) {
      const msg = r1.error?.message ?? r2.error?.message ?? '';
      console.log('swap error:', msg);
      showToast(`Erreur échange : ${msg}`, 'error');
    }
    await refreshSession(sess.id);
  };

  // ─── Delete bracket ───────────────────────────────────────────────────────

  const handleDeleteBracket = async (sessionId: string) => {
    if (!confirm('Supprimer ce bracket et tous ses seeds ?')) return;
    try {
      await supabase.from('bracket_athlete_seeds').delete().eq('session_id', sessionId);
      const { error } = await supabase.from('bracket_generation_sessions').delete().eq('id', sessionId);
      if (error) { console.log('delete bracket error:', error.message); showToast('Erreur suppression', 'error'); return; }
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      showToast('Bracket supprimé', 'success');
    } catch (e: any) { console.log('delete bracket error:', e.message); }
  };

  // ─── Create tatami ────────────────────────────────────────────────────────

  const handleCreateTatami = async () => {
    if (!newTatami.tatami_name.trim()) { showToast('Nom du tatami requis', 'error'); return; }
    if (!newTatami.competition_id) { showToast('Sélectionnez une compétition', 'error'); return; }
    try {
      const { error } = await supabase.from('tatami_sessions').insert({
        competition_id: newTatami.competition_id,
        tatami_number: newTatami.tatami_number,
        tatami_name: newTatami.tatami_name,
        discipline: newTatami.discipline,
        category_name: newTatami.category_name,
        status: newTatami.status,
        current_match: newTatami.current_match,
        assigned_athletes: newTatami.assigned_athletes,
        notes: newTatami.notes,
      });
      if (error) { console.log('create tatami error:', error.message); showToast('Erreur création tatami', 'error'); return; }
      showToast('Tatami créé', 'success');
      setShowNewTatami(false);
      setNewTatami(p => ({ ...p, tatami_name: '', category_name: '', current_match: '', notes: '', tatami_number: tatamis.length + 2 }));
      await loadTatamis(newTatami.competition_id);
    } catch (e: any) { console.log('create tatami error:', e.message); }
  };

  // ─── Update tatami status ─────────────────────────────────────────────────

  const handleUpdateTatamiStatus = async (tatamiId: string, newStatus: TatamiStatus) => {
    try {
      const { error } = await supabase.from('tatami_sessions').update({ status: newStatus }).eq('id', tatamiId);
      if (error) { console.log('update tatami status error:', error.message); showToast('Erreur mise à jour tatami', 'error'); return; }
      setTatamis(prev => prev.map(t => t.id === tatamiId ? { ...t, status: newStatus } : t));
      showToast(`Tatami : ${TATAMI_STATUS_CONFIG[newStatus].label}`, 'success');
    } catch (e: any) { console.log('update tatami status error:', e.message); }
  };

  // ─── Delete tatami ────────────────────────────────────────────────────────

  const handleDeleteTatami = async (tatamiId: string) => {
    if (!confirm('Supprimer ce tatami ?')) return;
    try {
      const { error } = await supabase.from('tatami_sessions').delete().eq('id', tatamiId);
      if (error) { console.log('delete tatami error:', error.message); showToast('Erreur suppression tatami', 'error'); return; }
      setTatamis(prev => prev.filter(t => t.id !== tatamiId));
      showToast('Tatami supprimé', 'success');
    } catch (e: any) { console.log('delete tatami error:', e.message); }
  };

  // ─── Helpers ──────────────────────────────────────────────────────────────

  const handleCompChange = (compId: string) => {
    setSelectedCompId(compId);
    setNewBracket(p => ({ ...p, competition_id: compId, category_name: '' }));
    setNewTatami(p => ({ ...p, competition_id: compId }));
    setSelectedWeighedInCategory('');
    setAthleteForms([{ ...EMPTY_ATHLETE }]);
  };

  const closeNewBracketForm = () => {
    setShowNewBracket(false);
    setSelectedWeighedInCategory('');
    setAthleteForms([{ ...EMPTY_ATHLETE }]);
    setNewBracket(p => ({ ...p, category_name: '', generation_notes: '' }));
  };

  const toggleExpand = (idx: number) => {
    setSessions(prev => prev.map((s, i) => i === idx ? { ...s, isExpanded: !s.isExpanded } : s));
  };

  const addAthleteRow = () => setAthleteForms(prev => [...prev, { ...EMPTY_ATHLETE }]);
  const removeAthleteRow = (idx: number) => setAthleteForms(prev => prev.filter((_, i) => i !== idx));
  const updateAthleteRow = (idx: number, field: keyof AthleteForm, value: string) => {
    setAthleteForms(prev => prev.map((a, i) => i === idx ? { ...a, [field]: value } : a));
  };

  const getDisciplineConfig = (d: Discipline) => DISCIPLINES.find(x => x.value === d) ?? DISCIPLINES[0];

  // ─── Render ───────────────────────────────────────────────────────────────

  if (!isAllowed && !loading) {
    return (
      <>
        <TopBar />
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="text-center p-8">
            <Shield size={48} className="text-slate-300 mx-auto mb-4" />
            <p className="text-slate-500 font-500">Accès réservé aux admins, coachs et staff fédéral.</p>
          </div>
        </div>
      </>
    );
  }

  const selectedComp = competitions.find(c => c.id === selectedCompId);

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
                <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shrink-0">
                  <GitBranch size={20} className="text-white" />
                </div>
                <div>
                  <h1 className="text-lg font-700 text-navy-900">Gestion Brackets Tournoi</h1>
                  <p className="text-xs text-slate-500">Création brackets, auto-seeding, tatamis & statuts temps réel</p>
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
            <div className="mt-4">
              <select
                value={selectedCompId}
                onChange={e => handleCompChange(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-navy-800 font-500 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* ── KPI bento grid ── */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Brackets créés',   value: kpis.totalBrackets,     icon: <GitBranch size={16} />, color: 'text-primary-600', bg: 'bg-primary-50' },
              { label: 'Brackets publiés', value: kpis.publishedBrackets, icon: <CheckCircle2 size={16} />, color: 'text-emerald-600', bg: 'bg-emerald-50' },
              { label: 'Tatamis total',    value: kpis.totalTatamis,      icon: <MapPin size={16} />, color: 'text-blue-600', bg: 'bg-blue-50' },
              { label: 'Tatamis actifs',   value: kpis.activeTatamis,     icon: <Activity size={16} />, color: 'text-amber-600', bg: 'bg-amber-50' },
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

        {/* ── Tabs ── */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
            {([
              { key: 'brackets', label: 'Brackets', icon: <GitBranch size={14} /> },
              { key: 'tracker',  label: 'Suivi statuts', icon: <ListChecks size={14} /> },
              { key: 'tatamis',  label: 'Tatamis',  icon: <MapPin size={14} /> },
              { key: 'overview', label: 'Vue d\'ensemble', icon: <BarChart2 size={14} /> },
            ] as { key: ActiveTab; label: string; icon: React.ReactNode }[])
              .filter((tab) => canWriteBrackets || !['brackets', 'tracker'].includes(tab.key))
              .map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-600 transition-all ${visibleTab === tab.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-700'}`}
              >
                {tab.icon}{tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-4">

          {/* ══════════════════════════════════════════════════════════════
              TAB: BRACKETS
          ══════════════════════════════════════════════════════════════ */}
          {visibleTab === 'brackets' && canWriteBrackets && (
            <div className="space-y-4">
              {/* Action bar */}
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{sessions.length} bracket{sessions.length !== 1 ? 's' : ''} pour cette compétition</p>
                <button
                  onClick={() => setShowNewBracket(true)}
                  disabled={!selectedCompId}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Plus size={15} />Créer un bracket
                </button>
              </div>

              {/* New bracket form */}
              {showNewBracket && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Shuffle size={16} className="text-primary-600" />
                      <span className="font-700 text-navy-900 text-sm">Nouveau Bracket — Auto-Seeding</span>
                    </div>
                    <button onClick={closeNewBracketForm} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                      <X size={16} />
                    </button>
                  </div>
                  <div className="p-5 space-y-5">
                    {/* Bracket config */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Discipline</label>
                        <div className="flex gap-2 flex-wrap">
                          {DISCIPLINES.map(d => (
                            <button
                              key={d.value}
                              onClick={() => {
                                if (newBracket.discipline !== d.value) {
                                  setSelectedWeighedInCategory('');
                                  setAthleteForms([{ ...EMPTY_ATHLETE }]);
                                }
                                setNewBracket(p => ({ ...p, discipline: d.value, category_name: '' }));
                              }}
                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${newBracket.discipline === d.value ? `${d.bg} ${d.color} ${d.border}` : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}
                            >
                              {d.icon}{d.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Catégorie *</label>
                        {newBracket.discipline === 'kyorugi' && weighedInCategories.length > 0 ? (
                          <>
                            <select
                              value={selectedWeighedInCategory}
                              onChange={e => {
                                const group = weighedInCategories.find(category => category.key === e.target.value);
                                setSelectedWeighedInCategory(e.target.value);
                                setNewBracket(p => ({ ...p, category_name: group?.label ?? '' }));
                                setAthleteForms(group?.athletes.map(athlete => ({ ...athlete })) ?? [{ ...EMPTY_ATHLETE }]);
                              }}
                              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                            >
                              <option value="">Choisir une catégorie pesée…</option>
                              {weighedInCategories.map(category => (
                                <option key={category.key} value={category.key}>
                                  {category.label} ({category.athletes.length})
                                </option>
                              ))}
                            </select>
                            <p className="text-xs text-emerald-700 mt-1.5">
                              Catégories issues des inscriptions approuvées avec pesée validée.
                            </p>
                          </>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={newBracket.category_name}
                              onChange={e => setNewBracket(p => ({ ...p, category_name: e.target.value }))}
                              placeholder="ex: -68kg Seniors H"
                              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                            />
                            {newBracket.discipline === 'kyorugi' && (
                              <p className={`text-xs mt-1.5 ${weighedInError ? 'text-red-600' : 'text-amber-700'}`}>
                                {weighedInLoading
                                  ? 'Chargement des inscriptions pesées…'
                                  : weighedInError
                                    ? `Chargement des pesées impossible : ${weighedInError}`
                                    : 'Aucune inscription approuvée avec catégorie de pesée confirmée. Saisie manuelle disponible.'}
                              </p>
                            )}
                          </>
                        )}
                        {newBracket.discipline === 'kyorugi' && weighedInSkippedCount > 0 && (
                          <p className="text-xs text-amber-700 mt-1">
                            {weighedInSkippedCount} inscription(s) ignorée(s) : approbation, profil actif ou catégorie complète manquants.
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Méthode de seeding</label>
                        <select
                          value={newBracket.seeding_method}
                          onChange={e => setNewBracket(p => ({ ...p, seeding_method: e.target.value as SeedingMethod }))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          {SEEDING_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Statut initial</label>
                        <select
                          value={newBracket.status}
                          onChange={e => setNewBracket(p => ({ ...p, status: e.target.value as BracketStatus }))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          {(Object.keys(STATUS_CONFIG) as BracketStatus[]).filter(s => s !== 'published').map(s => (
                            <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Athletes table */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-600 text-slate-600">Athlètes ({athleteForms.filter(a => a.athlete_name.trim()).length} sélectionnés · {athleteForms.filter(a => a.athlete_id).length} liés)</label>
                        {!(newBracket.discipline === 'kyorugi' && selectedWeighedInCategory) && (
                          <button onClick={addAthleteRow} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors">
                            <Plus size={12} />Ajouter
                          </button>
                        )}
                      </div>
                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200">
                              <tr>
                                {['Nom Athlète', 'Club', 'Grade Ceinture', 'Catégorie Poids', 'Catégorie Âge', ''].map(h => (
                                  <th key={h} className="px-3 py-2 text-left font-600 text-slate-500">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {athleteForms.map((a, idx) => (
                                <tr key={idx} className="hover:bg-slate-50">
                                  <td className="px-3 py-2">
                                    <div className="relative">
                                      <button
                                        type="button"
                                        disabled={newBracket.discipline === 'kyorugi' && Boolean(selectedWeighedInCategory)}
                                        onClick={() => { setPickerRow(pickerRow === idx ? null : idx); setPickerQuery(''); }}
                                        className={`w-full flex items-center gap-1.5 px-2 py-1 rounded border text-xs text-left focus:outline-none focus:ring-1 focus:ring-primary-300 disabled:cursor-not-allowed ${a.athlete_id ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-400'}`}
                                        title={selectedWeighedInCategory ? 'Athlète lié à une inscription pesée confirmée' : undefined}
                                      >
                                        {a.athlete_id ? <Link2 size={11} className="shrink-0" /> : <Search size={11} className="shrink-0" />}
                                        <span className="truncate">{a.athlete_name || 'Choisir un athlète…'}</span>
                                      </button>
                                      {pickerRow === idx && (
                                        <div className="absolute z-20 mt-1 w-72 bg-white border border-slate-200 rounded-lg shadow-lg">
                                          <input
                                            autoFocus
                                            type="text"
                                            value={pickerQuery}
                                            onChange={e => setPickerQuery(e.target.value)}
                                            placeholder="Nom, club ou licence…"
                                            className="w-full px-3 py-2 text-xs border-b border-slate-100 focus:outline-none"
                                          />
                                          <div className="max-h-56 overflow-y-auto">
                                            {directory
                                              .filter(d => d.status === 'actif')
                                              .filter(d => !athleteForms.some((f, i) => i !== idx && f.athlete_id === d.id))
                                              .filter(d => {
                                                const q = pickerQuery.trim().toLowerCase();
                                                return !q || d.name.toLowerCase().includes(q) || d.club.toLowerCase().includes(q) || d.license_no.toLowerCase().includes(q);
                                              })
                                              .slice(0, 50)
                                              .map(d => (
                                                <button
                                                  key={d.id}
                                                  type="button"
                                                  onClick={() => {
                                                    const rank = BELT_ID_TO_RANK[d.belt] ?? 'Ceinture Blanche';
                                                    setAthleteForms(prev => prev.map((f, i) => i === idx ? {
                                                      ...f,
                                                      athlete_id: d.id,
                                                      athlete_name: d.name,
                                                      athlete_club: d.club,
                                                      belt_rank: rank,
                                                      weight_category: d.weight || f.weight_category,
                                                      age_category: d.category || f.age_category,
                                                    } : f));
                                                    setPickerRow(null);
                                                  }}
                                                  className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-50 last:border-0"
                                                >
                                                  <p className="text-xs font-600 text-navy-800 truncate">{d.name}</p>
                                                  <p className="text-xs text-slate-400 truncate">{d.club || '—'} · {d.license_no}</p>
                                                </button>
                                              ))}
                                            {directory.filter(d => d.status === 'actif').length === 0 && (
                                              <p className="px-3 py-3 text-xs text-slate-400">Aucun athlète actif dans l&apos;annuaire</p>
                                            )}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.athlete_club} onChange={e => updateAthleteRow(idx, 'athlete_club', e.target.value)} placeholder="Club" className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <select value={a.belt_rank} onChange={e => updateAthleteRow(idx, 'belt_rank', e.target.value)} className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300">
                                      {BELT_RANKS.map(b => <option key={b.label} value={b.label}>{b.label}</option>)}
                                    </select>
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.weight_category} onChange={e => updateAthleteRow(idx, 'weight_category', e.target.value)} placeholder="-68kg" disabled={newBracket.discipline === 'kyorugi' && Boolean(selectedWeighedInCategory)} className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300 disabled:bg-slate-100 disabled:text-slate-500" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.age_category} onChange={e => updateAthleteRow(idx, 'age_category', e.target.value)} placeholder="Senior" disabled={newBracket.discipline === 'kyorugi' && Boolean(selectedWeighedInCategory)} className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300 disabled:bg-slate-100 disabled:text-slate-500" />
                                  </td>
                                  <td className="px-3 py-2">
                                    {athleteForms.length > 1 && (
                                      <button onClick={() => removeAthleteRow(idx)} className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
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

                    {/* Notes */}
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Notes de génération</label>
                      <textarea
                        value={newBracket.generation_notes}
                        onChange={e => setNewBracket(p => ({ ...p, generation_notes: e.target.value }))}
                        rows={2}
                        placeholder="Notes optionnelles..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                      />
                    </div>

                    {/* Seeding preview */}
                    {athleteForms.filter(a => a.athlete_name.trim()).length >= 2 && (
                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                        <p className="text-xs font-700 text-slate-600 mb-3 flex items-center gap-1.5">
                          <Shuffle size={12} />Aperçu auto-seeding ({newBracket.seeding_method})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {groupMatchups(autoSeedAthletes(athleteForms.filter(a => a.athlete_name.trim()), newBracket.seeding_method)).map(m => (
                            <div key={m.slot} className="flex items-center gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2">
                              <span className="text-xs font-700 text-slate-400 w-5">#{m.slot}</span>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-600 text-navy-800 truncate">{m.a.athlete_name}</p>
                                <p className="text-xs text-slate-400 truncate">{m.a.belt_rank}</p>
                              </div>
                              <ArrowRight size={12} className="text-slate-300 shrink-0" />
                              <div className="flex-1 min-w-0 text-right">
                                {m.b ? (
                                  <>
                                    <p className="text-xs font-600 text-navy-800 truncate">{m.b.athlete_name}</p>
                                    <p className="text-xs text-slate-400 truncate">{m.b.belt_rank}</p>
                                  </>
                                ) : (
                                  <span className="text-xs text-slate-400 italic">BYE</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <button onClick={closeNewBracketForm} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-50 transition-colors">Annuler</button>
                      <button onClick={handleCreateBracket} disabled={newBracket.discipline === 'kyorugi' && weighedInLoading} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                        <Shuffle size={14} />Générer le bracket
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Sessions list */}
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : sessions.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <GitBranch size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">Aucun bracket pour cette compétition</p>
                  <p className="text-slate-400 text-xs mt-1">Créez votre premier bracket avec auto-seeding</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sessions.map((sess, idx) => {
                    const disc = getDisciplineConfig(sess.discipline);
                    const statusCfg = STATUS_CONFIG[sess.status];
                    return (
                      <div key={sess.id ?? idx} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        {/* Session header */}
                        <div className="flex items-center gap-3 px-5 py-4">
                          <div className={`w-8 h-8 rounded-lg ${disc.bg} flex items-center justify-center shrink-0`}>
                            <span className={disc.color}>{disc.icon}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-700 text-navy-900 text-sm">{sess.category_name}</span>
                              <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>
                                {statusCfg.icon}{statusCfg.label}
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${disc.bg} ${disc.color} border ${disc.border}`}>{disc.label}</span>
                            </div>
                            <div className="flex items-center gap-3 mt-0.5">
                              <span className="text-xs text-slate-500 flex items-center gap-1"><Users size={11} />{sess.total_athletes} athlètes</span>
                              <span className="text-xs text-slate-500 flex items-center gap-1"><Hash size={11} />{sess.total_matchups} matchups</span>
                              <span className="text-xs text-slate-400">{SEEDING_METHODS.find(m => m.value === sess.seeding_method)?.label}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {sess.status !== 'archived' && (
                              <button onClick={() => sess.id && handleValidateClick(sess.id)} disabled={sess.isValidating} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-600 hover:bg-amber-100 transition-colors disabled:opacity-50">
                                {sess.isValidating ? <Loader2 size={11} className="animate-spin" /> : <ShieldCheck size={11} />}Valider
                              </button>
                            )}
                            {/* Status transitions */}
                            {sess.status === 'draft' && (
                              <button onClick={() => sess.id && handleUpdateStatus(sess.id, 'preview')} disabled={sess.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors disabled:opacity-50">
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Eye size={11} />}Prévisualiser
                              </button>
                            )}
                            {sess.status === 'preview' && (
                              <button
                                onClick={() => sess.id && handleUpdateStatus(sess.id, 'published')}
                                disabled={sess.isSaving || (sess.issues ?? []).some(i => i.severity === 'error')}
                                title={(sess.issues ?? []).some(i => i.severity === 'error') ? 'Corrigez les erreurs de validation avant de publier' : 'Valider et publier'}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}Publier
                              </button>
                            )}
                            {sess.status === 'published' && (
                              <button onClick={() => sess.id && handleUpdateStatus(sess.id, 'archived')} disabled={sess.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors disabled:opacity-50">
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Shield size={11} />}Archiver
                              </button>
                            )}
                            {sess.status === 'archived' && (
                              <button onClick={() => sess.id && handleUpdateStatus(sess.id, 'draft')} disabled={sess.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors disabled:opacity-50">
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />}Réactiver
                              </button>
                            )}
                            <button onClick={() => toggleExpand(idx)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                              {sess.isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                            <button onClick={() => sess.id && handleDeleteBracket(sess.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Validation results */}
                        {sess.isExpanded && sess.issues && (
                          <div className="border-t border-slate-100 px-5 py-4 space-y-1.5">
                            <p className="text-xs font-700 text-slate-500 mb-2 flex items-center gap-1.5">
                              <ShieldCheck size={12} />Validation avant publication
                            </p>
                            {sess.issues.length === 0 ? (
                              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-600 text-emerald-700">
                                <CheckCircle2 size={13} />Aucun problème détecté — le bracket peut être publié
                              </div>
                            ) : (
                              sess.issues.map((iss, i) => (
                                <div key={`${iss.code}-${i}`} className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-xs ${iss.severity === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                                  {iss.severity === 'error' ? <AlertCircle size={13} className="shrink-0 mt-0.5" /> : <AlertTriangle size={13} className="shrink-0 mt-0.5" />}
                                  <span><span className="font-700">{ISSUE_LABELS[iss.code] ?? iss.code} : </span>{iss.message}</span>
                                </div>
                              ))
                            )}
                          </div>
                        )}

                        {/* Expanded seeds */}
                        {sess.isExpanded && (
                          <div className="border-t border-slate-100 px-5 py-4">
                            <div className="flex items-center justify-between mb-3">
                              <p className="text-xs font-700 text-slate-500 flex items-center gap-1.5">
                                <Shuffle size={12} />Appariements
                              </p>
                              {sess.status !== 'archived' && (
                                <button
                                  onClick={() => setEditingSessionId(editingSessionId === sess.id ? null : sess.id ?? null)}
                                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 transition-colors ${editingSessionId === sess.id ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                                >
                                  <Edit2 size={11} />{editingSessionId === sess.id ? 'Terminer l\'édition' : 'Éditer les slots'}
                                </button>
                              )}
                            </div>

                            {editingSessionId === sess.id ? (
                              <div className="space-y-2">
                                {sess.status === 'published' && (
                                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                    Toute modification repasse ce bracket en « Prévisualisation » : il faudra le valider et le republier.
                                  </p>
                                )}
                                {[...sess.seeds].sort((a, b) => a.matchup_slot - b.matchup_slot || a.seed_number - b.seed_number).map((sd, sIdx, arr) => {
                                  const seedIssues = (sess.issues ?? []).filter(i => i.seed_id && i.seed_id === sd.id);
                                  const isPickerOpen = seedPicker?.seedId === sd.id;
                                  return (
                                    <div key={sd.id ?? sIdx} className={`rounded-lg border px-3 py-2 ${seedIssues.some(i => i.severity === 'error') ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50'}`}>
                                      <div className="flex items-center gap-2">
                                        <span className="text-xs font-700 text-slate-400 w-14 shrink-0">Slot {sd.matchup_slot}</span>
                                        <span className="text-xs text-slate-400 w-10 shrink-0">S{sd.seed_number}</span>
                                        <div className="flex-1 min-w-0">
                                          {sd.is_bye ? (
                                            <span className="text-xs italic text-slate-400">BYE</span>
                                          ) : (
                                            <div className="flex items-center gap-1.5 min-w-0">
                                              {sd.athlete_id ? <Link2 size={12} className="text-emerald-600 shrink-0" /> : <Link2Off size={12} className="text-red-500 shrink-0" />}
                                              <span className="text-xs font-600 text-navy-800 truncate">{sd.athlete_name || 'Slot vide'}</span>
                                              {sd.athlete_club && <span className="text-xs text-slate-400 truncate hidden sm:inline">· {sd.athlete_club}</span>}
                                            </div>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          {!sd.is_bye && (
                                            <button
                                              onClick={() => { setSeedPicker(isPickerOpen ? null : { sessionId: sess.id ?? '', seedId: sd.id ?? '' }); setSeedPickerQuery(''); }}
                                              className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors"
                                            >
                                              {sd.athlete_id ? 'Changer' : 'Lier'}
                                            </button>
                                          )}
                                          {!sd.is_bye && sd.athlete_id && (
                                            <button onClick={() => handleUnlinkSeed(sess, sd)} title="Délier" className="p-1 rounded-lg hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors">
                                              <Link2Off size={12} />
                                            </button>
                                          )}
                                          <button onClick={() => handleToggleBye(sess, sd)} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors">
                                            {sd.is_bye ? 'Retirer BYE' : 'BYE'}
                                          </button>
                                          {sIdx < arr.length - 1 && (
                                            <button onClick={() => handleSwapSlots(sess, sd, arr[sIdx + 1])} title="Échanger avec l'entrée suivante" className="p-1 rounded-lg hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors">
                                              <ChevronDown size={14} />
                                            </button>
                                          )}
                                          <button onClick={() => handleRemoveSeed(sess, sd)} className="p-1 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                                            <Trash2 size={12} />
                                          </button>
                                        </div>
                                      </div>
                                      {isPickerOpen && (
                                        <div className="mt-2 bg-white border border-slate-200 rounded-lg">
                                          <input
                                            autoFocus
                                            type="text"
                                            value={seedPickerQuery}
                                            onChange={e => setSeedPickerQuery(e.target.value)}
                                            placeholder="Rechercher par nom, club ou licence…"
                                            className="w-full px-3 py-2 text-xs border-b border-slate-100 focus:outline-none"
                                          />
                                          <div className="max-h-48 overflow-y-auto">
                                            {directory
                                              .filter(d => d.status === 'actif')
                                              .filter(d => !sess.seeds.some(x => x.athlete_id === d.id && x.id !== sd.id))
                                              .filter(d => {
                                                const q = seedPickerQuery.trim().toLowerCase();
                                                return !q || d.name.toLowerCase().includes(q) || d.club.toLowerCase().includes(q) || d.license_no.toLowerCase().includes(q);
                                              })
                                              .slice(0, 50)
                                              .map(d => (
                                                <button key={d.id} onClick={() => handleLinkSeed(sess, sd.id ?? '', d)} className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-50 last:border-0">
                                                  <p className="text-xs font-600 text-navy-800 truncate">{d.name}</p>
                                                  <p className="text-xs text-slate-400 truncate">{d.club || '—'} · {d.license_no}</p>
                                                </button>
                                              ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                                <button onClick={() => handleAddSeed(sess)} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors">
                                  <Plus size={12} />Ajouter une entrée
                                </button>
                              </div>
                            ) : sess.seeds.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {groupMatchups(sess.seeds).map(m => (
                                  <div key={m.slot} className="flex items-center gap-2 bg-slate-50 rounded-lg border border-slate-200 px-3 py-2.5">
                                    <span className="text-xs font-700 text-slate-400 w-6 shrink-0">#{m.slot}</span>
                                    <div className="flex-1 min-w-0">
                                      <p className="text-xs font-600 text-navy-800 truncate">{m.a.is_bye ? 'BYE' : (m.a.athlete_name || 'Slot vide')}</p>
                                      <p className="text-xs text-slate-400 truncate">{m.a.belt_rank}</p>
                                    </div>
                                    <span className="text-slate-300 text-xs font-700 shrink-0">vs</span>
                                    <div className="flex-1 min-w-0 text-right">
                                      {m.b ? (
                                        <>
                                          <p className="text-xs font-600 text-navy-800 truncate">{m.b.is_bye ? 'BYE' : (m.b.athlete_name || 'Slot vide')}</p>
                                          <p className="text-xs text-slate-400 truncate">{m.b.belt_rank}</p>
                                        </>
                                      ) : (
                                        <span className="text-xs text-slate-400 italic">BYE</span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-400">Aucune entrée dans ce bracket</p>
                            )}
                            {sess.generation_notes && (
                              <p className="mt-3 text-xs text-slate-500 italic">{sess.generation_notes}</p>
                            )}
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
              TAB: TRACKER (status, validation state, publication timeline)
          ══════════════════════════════════════════════════════════════ */}
          {visibleTab === 'tracker' && canWriteBrackets && (() => {
            const trackedStatuses: BracketStatus[] = ['draft', 'preview', 'published'];
            const q = trackerSearch.trim().toLowerCase();
            const visible = sessions.filter(s =>
              (trackerStatusFilter === 'all' ? true : s.status === trackerStatusFilter) &&
              (q === '' || s.category_name.toLowerCase().includes(q))
            );
            const validationOf = (s: BracketSession): 'unknown' | 'error' | 'warning' | 'ok' => {
              if (!s.issues) return 'unknown';
              if (s.issues.some(i => i.severity === 'error')) return 'error';
              if (s.issues.some(i => i.severity === 'warning')) return 'warning';
              return 'ok';
            };
            const countBy = (st: BracketStatus) => sessions.filter(s => s.status === st).length;
            const blocked = sessions.filter(s => s.status !== 'published' && s.status !== 'archived' && validationOf(s) === 'error').length;
            const ready = sessions.filter(s => s.status !== 'published' && s.status !== 'archived' && (validationOf(s) === 'ok' || validationOf(s) === 'warning')).length;
            const timeline = [...sessions]
              .filter(s => s.status === 'published' && s.published_at)
              .sort((a, b) => new Date(b.published_at as string).getTime() - new Date(a.published_at as string).getTime());

            return (
              <div className="space-y-4">
                {/* Status summary */}
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  {trackedStatuses.map(st => {
                    const cfg = STATUS_CONFIG[st];
                    return (
                      <button
                        key={st}
                        onClick={() => setTrackerStatusFilter(trackerStatusFilter === st ? 'all' : st)}
                        className={`text-left rounded-xl border p-4 transition-all ${cfg.bg} ${cfg.border} ${trackerStatusFilter === st ? 'ring-2 ring-primary-400' : ''}`}
                      >
                        <span className={`flex items-center gap-1.5 text-xs font-600 ${cfg.color}`}>{cfg.icon}{cfg.label}</span>
                        <p className="text-2xl font-700 text-navy-900 mt-2">{countBy(st)}</p>
                        <p className="text-xs text-slate-500">bracket{countBy(st) !== 1 ? 's' : ''}</p>
                      </button>
                    );
                  })}
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                    <span className="flex items-center gap-1.5 text-xs font-600 text-red-700"><AlertCircle size={12} />Bloqués</span>
                    <p className="text-2xl font-700 text-navy-900 mt-2">{blocked}</p>
                    <p className="text-xs text-slate-500">erreur(s) de validation</p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                    <span className="flex items-center gap-1.5 text-xs font-600 text-emerald-700"><ShieldCheck size={12} />Prêts</span>
                    <p className="text-2xl font-700 text-navy-900 mt-2">{ready}</p>
                    <p className="text-xs text-slate-500">à publier</p>
                  </div>
                </div>

                {/* Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        value={trackerSearch}
                        onChange={e => setTrackerSearch(e.target.value)}
                        placeholder="Rechercher une catégorie…"
                        className="pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 w-full sm:w-64"
                      />
                    </div>
                    <select
                      value={trackerStatusFilter}
                      onChange={e => setTrackerStatusFilter(e.target.value as 'all' | BracketStatus)}
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-navy-800 font-500 focus:outline-none focus:ring-2 focus:ring-primary-300"
                    >
                      <option value="all">Tous les statuts</option>
                      {trackedStatuses.map(st => <option key={st} value={st}>{STATUS_CONFIG[st].label}</option>)}
                      <option value="archived">{STATUS_CONFIG.archived.label}</option>
                    </select>
                  </div>
                  <button
                    onClick={validateAllForTracker}
                    disabled={trackerValidating || sessions.length === 0}
                    className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-all"
                  >
                    {trackerValidating ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                    Valider tous les brackets
                  </button>
                </div>

                {/* Bracket table */}
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-left">
                          <th className="px-4 py-3 text-xs font-600 text-slate-500">Bracket</th>
                          <th className="px-4 py-3 text-xs font-600 text-slate-500">Statut</th>
                          <th className="px-4 py-3 text-xs font-600 text-slate-500">Validation</th>
                          <th className="px-4 py-3 text-xs font-600 text-slate-500">Athlètes</th>
                          <th className="px-4 py-3 text-xs font-600 text-slate-500">Créé</th>
                          <th className="px-4 py-3 text-xs font-600 text-slate-500">Modifié</th>
                          <th className="px-4 py-3 text-xs font-600 text-slate-500">Publié</th>
                          <th className="px-4 py-3 text-xs font-600 text-slate-500 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map(s => {
                          const disc = getDisciplineConfig(s.discipline);
                          const stCfg = STATUS_CONFIG[s.status];
                          const v = validationOf(s);
                          const errs = s.issues?.filter(i => i.severity === 'error').length ?? 0;
                          const warns = s.issues?.filter(i => i.severity === 'warning').length ?? 0;
                          return (
                            <tr key={s.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60 align-top">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <span className={`w-7 h-7 rounded-lg ${disc.bg} flex items-center justify-center shrink-0`}><span className={disc.color}>{disc.icon}</span></span>
                                  <div className="min-w-0">
                                    <p className="font-700 text-navy-800 truncate max-w-[220px]">{s.category_name || 'Sans nom'}</p>
                                    <p className="text-xs text-slate-400">{disc.label}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${stCfg.bg} ${stCfg.color} ${stCfg.border}`}>{stCfg.icon}{stCfg.label}</span>
                              </td>
                              <td className="px-4 py-3">
                                {s.isValidating ? (
                                  <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Loader2 size={12} className="animate-spin" />Validation…</span>
                                ) : v === 'unknown' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-slate-100 text-slate-500 border border-slate-200">Non vérifié</span>
                                ) : v === 'error' ? (
                                  <div>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-red-50 text-red-700 border border-red-200"><AlertCircle size={12} />{errs} erreur{errs !== 1 ? 's' : ''}</span>
                                    {warns > 0 && <span className="ml-1 text-xs text-amber-600">+{warns} avert.</span>}
                                    <ul className="mt-1 space-y-0.5">
                                      {s.issues?.filter(i => i.severity === 'error').slice(0, 2).map((i, idx) => (
                                        <li key={idx} className="text-xs text-red-600 max-w-[240px] truncate" title={i.message}>{ISSUE_LABELS[i.code] ?? i.code}</li>
                                      ))}
                                    </ul>
                                  </div>
                                ) : v === 'warning' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-amber-50 text-amber-700 border border-amber-200"><AlertTriangle size={12} />{warns} avertissement{warns !== 1 ? 's' : ''}</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-emerald-50 text-emerald-700 border border-emerald-200"><ShieldCheck size={12} />Valide</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-navy-700">{s.total_athletes}</td>
                              <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(s.created_at)}</td>
                              <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(s.updated_at)}</td>
                              <td className="px-4 py-3 text-xs whitespace-nowrap">
                                {s.status === 'published'
                                  ? <span className="text-emerald-700 font-600">{formatDateTime(s.published_at)}</span>
                                  : <span className="text-slate-400">Non publié</span>}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  onClick={() => { if (s.id) handleValidateClick(s.id); }}
                                  disabled={s.isValidating || !s.id}
                                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-600 text-navy-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  Valider
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {visible.length === 0 && (
                          <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">Aucun bracket pour ce filtre</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Publication timeline */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><Clock size={15} className="text-primary-600" />Chronologie de publication</h3>
                  {timeline.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">Aucun bracket publié pour le moment</p>
                  ) : (
                    <ol className="relative border-l-2 border-emerald-200 ml-2 space-y-4">
                      {timeline.map(s => {
                        const disc = getDisciplineConfig(s.discipline);
                        return (
                          <li key={s.id} className="ml-4">
                            <span className="absolute -left-[7px] mt-1 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
                            <p className="text-xs text-slate-400">{formatDateTime(s.published_at)}</p>
                            <p className="text-sm font-700 text-navy-800">{s.category_name || 'Sans nom'}</p>
                            <p className="text-xs text-slate-500"><span className={disc.color}>{disc.label}</span> · {s.total_athletes} athlètes · {s.total_matchups} matchups</p>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ══════════════════════════════════════════════════════════════
              TAB: TATAMIS
          ══════════════════════════════════════════════════════════════ */}
          {visibleTab === 'tatamis' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{tatamis.length} tatami{tatamis.length !== 1 ? 's' : ''} configuré{tatamis.length !== 1 ? 's' : ''}</p>
                <button
                  onClick={() => setShowNewTatami(true)}
                  disabled={!selectedCompId}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Plus size={15} />Ajouter un tatami
                </button>
              </div>

              {/* New tatami form */}
              {showNewTatami && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <MapPin size={16} className="text-primary-600" />
                      <span className="font-700 text-navy-900 text-sm">Nouveau Tatami</span>
                    </div>
                    <button onClick={() => setShowNewTatami(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                      <X size={16} />
                    </button>
                  </div>
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Numéro</label>
                      <input type="number" min={1} value={newTatami.tatami_number} onChange={e => setNewTatami(p => ({ ...p, tatami_number: Number(e.target.value) }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Nom *</label>
                      <input type="text" value={newTatami.tatami_name} onChange={e => setNewTatami(p => ({ ...p, tatami_name: e.target.value }))} placeholder="ex: Tatami A" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Discipline</label>
                      <select value={newTatami.discipline ?? ''} onChange={e => setNewTatami(p => ({ ...p, discipline: (e.target.value || null) as Discipline | null }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                        <option value="">— Toutes —</option>
                        {DISCIPLINES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Catégorie</label>
                      <input type="text" value={newTatami.category_name} onChange={e => setNewTatami(p => ({ ...p, category_name: e.target.value }))} placeholder="ex: -68kg Seniors" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Statut initial</label>
                      <select value={newTatami.status} onChange={e => setNewTatami(p => ({ ...p, status: e.target.value as TatamiStatus }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                        {(Object.keys(TATAMI_STATUS_CONFIG) as TatamiStatus[]).map(s => (
                          <option key={s} value={s}>{TATAMI_STATUS_CONFIG[s].label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Notes</label>
                      <input type="text" value={newTatami.notes} onChange={e => setNewTatami(p => ({ ...p, notes: e.target.value }))} placeholder="Notes optionnelles" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
                      <button onClick={() => setShowNewTatami(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-50 transition-colors">Annuler</button>
                      <button onClick={handleCreateTatami} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors">
                        <Save size={14} />Créer le tatami
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tatami grid */}
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : tatamis.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <MapPin size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">Aucun tatami configuré</p>
                  <p className="text-slate-400 text-xs mt-1">Ajoutez des tatamis pour gérer les espaces de compétition</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {tatamis.map((t) => {
                    const stCfg = TATAMI_STATUS_CONFIG[t.status];
                    const discCfg = t.discipline ? getDisciplineConfig(t.discipline) : null;
                    return (
                      <div key={t.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center">
                              <span className="text-sm font-700 text-slate-600">T{t.tatami_number}</span>
                            </div>
                            <div>
                              <p className="font-700 text-navy-900 text-sm">{t.tatami_name}</p>
                              {discCfg && <span className={`text-xs font-600 ${discCfg.color}`}>{discCfg.label}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${stCfg.bg} ${stCfg.color}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${stCfg.dot}`} />
                              {stCfg.label}
                            </span>
                          </div>
                        </div>
                        <div className="px-4 py-3 space-y-2">
                          {t.category_name && (
                            <p className="text-xs text-slate-500 flex items-center gap-1.5"><Trophy size={11} />{t.category_name}</p>
                          )}
                          {t.current_match && (
                            <p className="text-xs text-slate-500 flex items-center gap-1.5"><Activity size={11} />{t.current_match}</p>
                          )}
                          {t.assigned_athletes > 0 && (
                            <p className="text-xs text-slate-500 flex items-center gap-1.5"><Users size={11} />{t.assigned_athletes} athlètes assignés</p>
                          )}
                          {t.notes && (
                            <p className="text-xs text-slate-400 italic">{t.notes}</p>
                          )}
                        </div>
                        {/* Status actions */}
                        <div className="px-4 py-3 border-t border-slate-100 flex items-center gap-1.5 flex-wrap">
                          {(Object.keys(TATAMI_STATUS_CONFIG) as TatamiStatus[]).filter(s => s !== t.status).map(s => (
                            <button
                              key={s}
                              onClick={() => t.id && handleUpdateTatamiStatus(t.id, s)}
                              className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 transition-colors ${TATAMI_STATUS_CONFIG[s].bg} ${TATAMI_STATUS_CONFIG[s].color} hover:opacity-80`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${TATAMI_STATUS_CONFIG[s].dot}`} />
                              {TATAMI_STATUS_CONFIG[s].label}
                            </button>
                          ))}
                          <button onClick={() => t.id && handleDeleteTatami(t.id)} className="ml-auto p-1 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              TAB: OVERVIEW
          ══════════════════════════════════════════════════════════════ */}
          {visibleTab === 'overview' && (
            <div className="space-y-4">
              {/* Competition info */}
              {selectedComp && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="font-700 text-navy-900 text-sm mb-3 flex items-center gap-2"><Trophy size={15} className="text-primary-600" />Compétition sélectionnée</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div><p className="text-xs text-slate-400">Nom</p><p className="text-sm font-600 text-navy-800">{selectedComp.name}</p></div>
                    <div><p className="text-xs text-slate-400">Ville</p><p className="text-sm font-600 text-navy-800">{selectedComp.city ?? '—'}</p></div>
                    <div><p className="text-xs text-slate-400">Date</p><p className="text-sm font-600 text-navy-800">{selectedComp.date_start ? new Date(selectedComp.date_start).toLocaleDateString('fr-FR') : '—'}</p></div>
                    <div><p className="text-xs text-slate-400">Type</p><p className="text-sm font-600 text-navy-800">{selectedComp.comp_type ?? '—'}</p></div>
                  </div>
                </div>
              )}

              {/* Brackets by discipline */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><GitBranch size={15} className="text-primary-600" />Brackets par discipline</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {DISCIPLINES.map(d => {
                    const discSessions = sessions.filter(s => s.discipline === d.value);
                    return (
                      <div key={d.value} className={`rounded-xl border p-4 ${d.bg} ${d.border}`}>
                        <div className="flex items-center gap-2 mb-3">
                          <span className={d.color}>{d.icon}</span>
                          <span className={`font-700 text-sm ${d.color}`}>{d.label}</span>
                        </div>
                        <p className="text-2xl font-700 text-navy-900">{discSessions.length}</p>
                        <p className="text-xs text-slate-500 mt-1">bracket{discSessions.length !== 1 ? 's' : ''}</p>
                        <div className="mt-3 space-y-1">
                          {(Object.keys(STATUS_CONFIG) as BracketStatus[]).map(st => {
                            const count = discSessions.filter(s => s.status === st).length;
                            if (count === 0) return null;
                            return (
                              <div key={st} className="flex items-center justify-between">
                                <span className={`text-xs font-600 ${STATUS_CONFIG[st].color}`}>{STATUS_CONFIG[st].label}</span>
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

              {/* Tatami overview */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><MapPin size={15} className="text-primary-600" />État des tatamis</h3>
                {tatamis.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-4">Aucun tatami configuré</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(Object.keys(TATAMI_STATUS_CONFIG) as TatamiStatus[]).map(st => {
                      const count = tatamis.filter(t => t.status === st).length;
                      const cfg = TATAMI_STATUS_CONFIG[st];
                      return (
                        <div key={st} className={`rounded-xl border p-4 ${cfg.bg}`}>
                          <div className="flex items-center gap-2 mb-2">
                            <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                            <span className={`text-xs font-600 ${cfg.color}`}>{cfg.label}</span>
                          </div>
                          <p className="text-2xl font-700 text-navy-900">{count}</p>
                          <p className="text-xs text-slate-500">tatami{count !== 1 ? 's' : ''}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Athletes seeded */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><Users size={15} className="text-primary-600" />Athlètes seedés</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {sessions.map(s => {
                    const disc = getDisciplineConfig(s.discipline);
                    const stCfg = STATUS_CONFIG[s.status];
                    return (
                      <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
                        <div className={`w-8 h-8 rounded-lg ${disc.bg} flex items-center justify-center shrink-0`}>
                          <span className={disc.color}>{disc.icon}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-700 text-navy-800 truncate">{s.category_name}</p>
                          <p className="text-xs text-slate-500">{s.total_athletes} athlètes · {s.total_matchups} matchups</p>
                        </div>
                        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${stCfg.bg} ${stCfg.color} ${stCfg.border}`}>
                          {stCfg.icon}
                        </span>
                      </div>
                    );
                  })}
                  {sessions.length === 0 && <p className="text-sm text-slate-400 col-span-3 text-center py-4">Aucun bracket créé</p>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
