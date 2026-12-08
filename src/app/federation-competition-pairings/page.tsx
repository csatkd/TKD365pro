'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Trophy, Plus, Edit3, Trash2, RefreshCw, Save, X, Shuffle, LayoutGrid, Layers, Swords, Shield,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type Gender = 'H' | 'F' | 'Mixte';
type DistributionMode = 'balanced' | 'by_category';
type TabKey = 'competition' | 'categories' | 'pairings';
type SeedMethod = 'registration' | 'random' | 'alphabetical';
type ByePlacement = 'top_seeds' | 'spread';

interface SeedingRules {
  method: SeedMethod;
  separateClubs: boolean;
  byePlacement: ByePlacement;
}

interface CompetitionRow {
  id: string;
  name: string;
  compType: string;
  dateStart: string;
  dateEnd: string;
  city: string;
  venue: string;
  tatamiCount: number;
  status: string;
}

interface CompetitionForm {
  id: string | null;
  name: string;
  compType: Discipline;
  dateStart: string;
  dateEnd: string;
  city: string;
  venue: string;
  tatamiCount: number;
}

interface CategoryRow {
  id: string;
  name: string;
  gender: Gender;
  ageGroup: string;
  weightLabel: string;
  weightMin: number;
  weightMax: number;
  maxParticipants: number;
  bracketType: string;
  isActive: boolean;
  sortOrder: number;
}

interface CategoryForm {
  id: string | null;
  name: string;
  gender: Gender;
  ageGroup: string;
  weightLabel: string;
  weightMin: string;
  weightMax: string;
  maxParticipants: string;
}

interface RegistrationRow {
  id: string;
  athleteId: string | null;
  athleteName: string;
  athleteLicense: string | null;
  athleteClub: string;
  ageCategory: string;
  weightCategory: string;
  gender: Gender;
  discipline: string;
}

interface PairingRow {
  id: string;
  weightCategory: string;
  ageCategory: string;
  gender: Gender;
  roundNumber: number;
  matchNumber: number;
  athlete1Name: string;
  athlete1Club: string | null;
  athlete2Name: string | null;
  athlete2Club: string | null;
  isBye: boolean;
  tatami: string | null;
  status: string;
}

interface DraftPairing {
  weightCategory: string;
  ageCategory: string;
  gender: Gender;
  roundNumber: number;
  matchNumber: number;
  athlete1: RegistrationRow | null;
  athlete2: RegistrationRow | null;
  isBye: boolean;
  tatami: number;
}

interface Group {
  key: string;
  ageCategory: string;
  weightCategory: string;
  gender: Gender;
  athletes: RegistrationRow[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ALLOWED_STAFF_ROLES: ('federation' | 'ligue')[] = ['federation', 'ligue'];
const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];
const GENDERS: { value: Gender; label: string }[] = [
  { value: 'H', label: 'Hommes' },
  { value: 'F', label: 'Femmes' },
  { value: 'Mixte', label: 'Mixte' },
];

const EMPTY_COMPETITION: CompetitionForm = {
  id: null, name: '', compType: 'Kyorugi', dateStart: '', dateEnd: '', city: '', venue: '', tatamiCount: 4,
};

const DEFAULT_SEEDING_RULES: SeedingRules = {
  method: 'registration',
  separateClubs: true,
  byePlacement: 'top_seeds',
};

const SEED_METHODS: { value: SeedMethod; label: string; hint: string }[] = [
  { value: 'registration', label: 'Ordre d’inscription', hint: 'Les premiers inscrits sont les têtes de série.' },
  { value: 'random', label: 'Tirage au sort', hint: 'Ordre aléatoire des athlètes.' },
  { value: 'alphabetical', label: 'Ordre alphabétique', hint: 'Tri par nom d’athlète.' },
];

const BYE_PLACEMENTS: { value: ByePlacement; label: string; hint: string }[] = [
  { value: 'top_seeds', label: 'Exempts aux têtes de série', hint: 'Les byes vont aux meilleurs classés.' },
  { value: 'spread', label: 'Exempts répartis', hint: 'Les byes sont répartis dans le tableau.' },
];

const EMPTY_CATEGORY: CategoryForm = {
  id: null, name: '', gender: 'H', ageGroup: 'Senior', weightLabel: '', weightMin: '0', weightMax: '999', maxParticipants: '32',
};

// ─── Pairing algorithm ────────────────────────────────────────────────────────

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

// Standard bracket seed order so seeds 1 and 2 only meet in the final
function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const total = order.length * 2 + 1;
    const next: number[] = [];
    for (const s of order) {
      next.push(s);
      next.push(total - s);
    }
    order = next;
  }
  return order;
}

// Spread athletes of the same club apart before seeding
function separateClubs(athletes: RegistrationRow[]): RegistrationRow[] {
  const byClub = new Map<string, RegistrationRow[]>();
  athletes.forEach((a) => {
    const key = (a.athleteClub || 'sans-club').toLowerCase();
    byClub.set(key, [...(byClub.get(key) ?? []), a]);
  });
  const queues = Array.from(byClub.values()).sort((a, b) => b.length - a.length);
  const result: RegistrationRow[] = [];
  let remaining = athletes.length;
  while (remaining > 0) {
    for (const q of queues) {
      const item = q.shift();
      if (item) {
        result.push(item);
        remaining -= 1;
      }
    }
  }
  return result;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function applySeedMethod(athletes: RegistrationRow[], method: SeedMethod): RegistrationRow[] {
  if (method === 'random') return shuffle(athletes);
  if (method === 'alphabetical') return [...athletes].sort((a, b) => a.athleteName.localeCompare(b.athleteName));
  return [...athletes];
}

function buildGroupPairings(group: Group, rules: SeedingRules = DEFAULT_SEEDING_RULES): Omit<DraftPairing, 'tatami'>[] {
  const ordered = applySeedMethod(group.athletes, rules.method);
  const seeded = rules.separateClubs ? separateClubs(ordered) : ordered;
  const size = Math.max(2, nextPowerOfTwo(seeded.length));
  let order = seedOrder(size);
  if (rules.byePlacement === 'spread') {
    // Reverse the second half so empty seats (highest seeds) are spread across bracket halves
    const half = order.length / 2;
    order = [...order.slice(0, half), ...order.slice(half).reverse()];
  }
  const slots: (RegistrationRow | null)[] = order.map((seed) => seeded[seed - 1] ?? null);
  const rounds = Math.log2(size);
  const drafts: Omit<DraftPairing, 'tatami'>[] = [];
  let matchNumber = 1;

  for (let i = 0; i < slots.length; i += 2) {
    const a1 = slots[i];
    const a2 = slots[i + 1];
    if (!a1 && !a2) continue;
    const first = a1 ?? a2;
    const second = a1 && a2 ? a2 : null;
    drafts.push({
      weightCategory: group.weightCategory,
      ageCategory: group.ageCategory,
      gender: group.gender,
      roundNumber: 1,
      matchNumber: matchNumber++,
      athlete1: first,
      athlete2: second,
      isBye: !second,
    });
  }

  // Placeholder matches for subsequent rounds (winners advance)
  let matchesInRound = size / 4;
  for (let r = 2; r <= rounds; r++) {
    for (let m = 0; m < Math.max(1, matchesInRound); m++) {
      drafts.push({
        weightCategory: group.weightCategory,
        ageCategory: group.ageCategory,
        gender: group.gender,
        roundNumber: r,
        matchNumber: matchNumber++,
        athlete1: null,
        athlete2: null,
        isBye: false,
      });
    }
    matchesInRound = Math.floor(matchesInRound / 2);
  }
  return drafts;
}

function distributeToTatamis(
  perGroup: { group: Group; drafts: Omit<DraftPairing, 'tatami'>[] }[],
  tatamiCount: number,
  mode: DistributionMode,
  manualAssignments: Record<string, number> = {},
): DraftPairing[] {
  const count = Math.max(1, tatamiCount);
  const load: number[] = Array.from({ length: count }, () => 0);
  const result: DraftPairing[] = [];

  // Manually pinned categories first, so automatic distribution balances around them
  const pinned = perGroup.filter(({ group }) => manualAssignments[group.key] && manualAssignments[group.key] <= count);
  const auto = perGroup.filter(({ group }) => !(manualAssignments[group.key] && manualAssignments[group.key] <= count));
  pinned.forEach(({ group, drafts }) => {
    let target = manualAssignments[group.key] - 1;
    drafts.forEach((d) => result.push({ ...d, tatami: target + 1 }));
    load[target] += drafts.length;
  });

  const ordered = [...auto].sort((a, b) => b.drafts.length - a.drafts.length);

  ordered.forEach(({ drafts }) => {
    if (mode === 'by_category') {
      // Whole category goes to the least-loaded tatami
      let target = 0;
      for (let i = 1; i < count; i++) if (load[i] < load[target]) target = i;
      drafts.forEach((d) => result.push({ ...d, tatami: target + 1 }));
      load[target] += drafts.length;
    } else {
      // Every match goes to the least-loaded tatami
      drafts.forEach((d) => {
        let target = 0;
        for (let i = 1; i < count; i++) if (load[i] < load[target]) target = i;
        result.push({ ...d, tatami: target + 1 });
        load[target] += 1;
      });
    }
  });
  return result;
}

// ─── Small UI helpers ─────────────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>
      {children}
    </label>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon }: { label: string; value: number | string; icon: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">{icon}</div>
      <div>
        <div className="text-xl font-bold text-gray-900">{value}</div>
        <div className="text-xs text-gray-500">{label}</div>
      </div>
    </div>
  );
}

const inputCls = 'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-200';

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationCompetitionPairingsPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(ALLOWED_STAFF_ROLES);
  const { user, isSuperAdmin } = useAuth();
  const { toasts, removeToast, success, error: toastError, warning } = useToast();
  const supabase = useMemo(() => createClient(), []);

  const [tab, setTab] = useState<TabKey>('competition');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [competitions, setCompetitions] = useState<CompetitionRow[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [pairings, setPairings] = useState<PairingRow[]>([]);

  const [competitionForm, setCompetitionForm] = useState<CompetitionForm | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryForm | null>(null);
  const [mode, setMode] = useState<DistributionMode>('balanced');
  const [tatamiFilter, setTatamiFilter] = useState('');
  const [seedingRules, setSeedingRules] = useState<SeedingRules>(DEFAULT_SEEDING_RULES);
  const [manualAssignments, setManualAssignments] = useState<Record<string, number>>({});

  const selected = useMemo(() => competitions.find((c) => c.id === selectedId) ?? null, [competitions, selectedId]);

  // ── Loaders ──
  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, date_end, city, venue, tatami_count, status')
      .order('created_at', { ascending: false });
    if (error) {
      toastError(error.message);
      setLoading(false);
      return;
    }
    const rows: CompetitionRow[] = (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      compType: String(r.comp_type ?? 'Kyorugi'),
      dateStart: r.date_start ?? '',
      dateEnd: r.date_end ?? '',
      city: r.city ?? '',
      venue: r.venue ?? '',
      tatamiCount: r.tatami_count ?? 0,
      status: String(r.status ?? ''),
    }));
    setCompetitions(rows);
    setSelectedId((prev) => prev || rows[0]?.id || '');
    setLoading(false);
  }, [supabase, toastError]);

  const loadCompetitionDetails = useCallback(async (competitionId: string) => {
    if (!competitionId) {
      setCategories([]); setRegistrations([]); setPairings([]);
      return;
    }
    const [catRes, regRes, pairRes] = await Promise.all([
      supabase
        .from('competition_categories')
        .select('id, name, gender, age_group, weight_label, weight_min, weight_max, max_participants, bracket_type, is_active, sort_order')
        .eq('competition_id', competitionId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('competition_athlete_registrations')
        .select('id, athlete_id, athlete_name, athlete_license, athlete_club, age_category, weight_category, gender, discipline')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase
        .from('kyorugi_match_pairings')
        .select('id, weight_category, age_category, gender, round_number, match_number, athlete1_name, athlete1_club, athlete2_name, athlete2_club, is_bye, tatami, status')
        .eq('competition_id', competitionId)
        .order('tatami', { ascending: true })
        .order('round_number', { ascending: true })
        .order('match_number', { ascending: true }),
    ]);

    if (catRes.error) toastError(catRes.error.message);
    if (regRes.error) toastError(regRes.error.message);
    if (pairRes.error) toastError(pairRes.error.message);

    setCategories((catRes.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      gender: c.gender as Gender,
      ageGroup: c.age_group ?? '',
      weightLabel: c.weight_label ?? '',
      weightMin: Number(c.weight_min ?? 0),
      weightMax: Number(c.weight_max ?? 999),
      maxParticipants: c.max_participants ?? 32,
      bracketType: c.bracket_type ?? 'single_elimination',
      isActive: c.is_active ?? true,
      sortOrder: c.sort_order ?? 0,
    })));

    setRegistrations((regRes.data ?? []).map((r) => ({
      id: r.id,
      athleteId: r.athlete_id,
      athleteName: r.athlete_name,
      athleteLicense: r.athlete_license,
      athleteClub: r.athlete_club ?? '',
      ageCategory: r.age_category ?? '',
      weightCategory: r.weight_category ?? '',
      gender: (r.gender ?? 'H') as Gender,
      discipline: r.discipline ?? 'kyorugi',
    })));

    setPairings((pairRes.data ?? []).map((p) => ({
      id: p.id,
      weightCategory: p.weight_category,
      ageCategory: p.age_category,
      gender: p.gender as Gender,
      roundNumber: p.round_number,
      matchNumber: p.match_number,
      athlete1Name: p.athlete1_name,
      athlete1Club: p.athlete1_club,
      athlete2Name: p.athlete2_name,
      athlete2Club: p.athlete2_club,
      isBye: p.is_bye,
      tatami: p.tatami,
      status: p.status,
    })));
  }, [supabase, toastError]);

  useEffect(() => {
    if (isAuthorized) loadCompetitions();
  }, [isAuthorized, loadCompetitions]);

  useEffect(() => {
    if (isAuthorized) loadCompetitionDetails(selectedId);
  }, [isAuthorized, selectedId, loadCompetitionDetails]);

  // ── Competition CRUD ──
  const openCreateCompetition = () => setCompetitionForm({ ...EMPTY_COMPETITION });
  const openEditCompetition = () => {
    if (!selected) return;
    setCompetitionForm({
      id: selected.id,
      name: selected.name,
      compType: (DISCIPLINES.includes(selected.compType as Discipline) ? selected.compType : 'Kyorugi') as Discipline,
      dateStart: selected.dateStart,
      dateEnd: selected.dateEnd,
      city: selected.city,
      venue: selected.venue,
      tatamiCount: selected.tatamiCount || 1,
    });
  };

  const handleSaveCompetition = async () => {
    if (!competitionForm) return;
    if (!competitionForm.name.trim() || !competitionForm.dateStart) {
      toastError('Le nom et la date de début sont requis.');
      return;
    }
    if (competitionForm.tatamiCount < 1 || competitionForm.tatamiCount > 20) {
      toastError('Le nombre de tatamis doit être compris entre 1 et 20.');
      return;
    }
    setSaving(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) throw new Error('Non authentifié');

      const tatamiConfigs = Array.from({ length: competitionForm.tatamiCount }, (_, i) => ({
        id: `tatami-${i + 1}`,
        number: i + 1,
        label: `Tatami ${i + 1}`,
      }));

      const payload = {
        name: competitionForm.name.trim(),
        comp_type: competitionForm.compType,
        date_start: competitionForm.dateStart,
        date_end: competitionForm.dateEnd || competitionForm.dateStart,
        city: competitionForm.city.trim(),
        venue: competitionForm.venue.trim(),
        tatami_count: competitionForm.tatamiCount,
        tatami_configs: tatamiConfigs,
      };

      if (competitionForm.id) {
        const { error } = await supabase.from('competitions').update(payload).eq('id', competitionForm.id);
        if (error) throw error;
        success('Compétition mise à jour.');
      } else {
        const { data, error } = await supabase
          .from('competitions')
          .insert({ ...payload, status: 'à venir', staging_status: 'draft', created_by: authData.user.id })
          .select('id')
          .single();
        if (error) throw error;
        setSelectedId(data.id);
        success('Compétition créée.');
      }
      setCompetitionForm(null);
      await loadCompetitions();
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'Erreur lors de l’enregistrement de la compétition.');
    } finally {
      setSaving(false);
    }
  };

  // ── Category CRUD ──
  const openCreateCategory = () => setCategoryForm({ ...EMPTY_CATEGORY });
  const openEditCategory = (c: CategoryRow) =>
    setCategoryForm({
      id: c.id,
      name: c.name,
      gender: c.gender,
      ageGroup: c.ageGroup,
      weightLabel: c.weightLabel,
      weightMin: String(c.weightMin),
      weightMax: String(c.weightMax),
      maxParticipants: String(c.maxParticipants),
    });

  const handleSaveCategory = async () => {
    if (!categoryForm || !selectedId) return;
    const min = Number(categoryForm.weightMin);
    const max = Number(categoryForm.weightMax);
    const maxP = Number(categoryForm.maxParticipants);
    if (!categoryForm.name.trim()) { toastError('Le nom de la catégorie est requis.'); return; }
    if (Number.isNaN(min) || Number.isNaN(max) || min > max) { toastError('Fourchette de poids invalide.'); return; }
    if (Number.isNaN(maxP) || maxP < 2) { toastError('Le nombre maximum de participants doit être au moins 2.'); return; }

    setSaving(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) throw new Error('Non authentifié');

      const payload = {
        name: categoryForm.name.trim(),
        gender: categoryForm.gender,
        age_group: categoryForm.ageGroup.trim() || 'Senior',
        weight_label: categoryForm.weightLabel.trim(),
        weight_class: categoryForm.weightLabel.trim() || null,
        weight_min: min,
        weight_max: max,
        max_participants: maxP,
        comp_type: selected?.compType ?? 'Kyorugi',
        bracket_type: 'single_elimination',
        is_active: true,
      };

      if (categoryForm.id) {
        const { error } = await supabase.from('competition_categories').update(payload).eq('id', categoryForm.id);
        if (error) throw error;
        success('Catégorie mise à jour.');
      } else {
        const { error } = await supabase.from('competition_categories').insert({
          ...payload,
          competition_id: selectedId,
          sort_order: categories.length,
          created_by: authData.user.id,
        });
        if (error) throw error;
        success('Catégorie ajoutée.');
      }
      setCategoryForm(null);
      await loadCompetitionDetails(selectedId);
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'Erreur lors de l’enregistrement de la catégorie.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (c: CategoryRow) => {
    if (!window.confirm(`Supprimer la catégorie « ${c.name} » ?`)) return;
    const { error } = await supabase.from('competition_categories').delete().eq('id', c.id);
    if (error) { toastError(error.message); return; }
    success('Catégorie supprimée.');
    await loadCompetitionDetails(selectedId);
  };

  // ── Pairings groups preview ──
  const groups: Group[] = useMemo(() => {
    const map = new Map<string, Group>();
    registrations.forEach((r) => {
      const key = `${r.ageCategory}|${r.weightCategory}|${r.gender}`;
      const existing = map.get(key);
      if (existing) existing.athletes.push(r);
      else map.set(key, { key, ageCategory: r.ageCategory, weightCategory: r.weightCategory, gender: r.gender, athletes: [r] });
    });
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [registrations]);

  const startedCount = useMemo(() => pairings.filter((p) => p.status !== 'pending').length, [pairings]);

  const setupTatamiCount = selected && selected.tatamiCount > 0 ? selected.tatamiCount : 1;

  // Reset manual tatami assignments when switching competition
  useEffect(() => {
    setManualAssignments({});
  }, [selectedId]);

  // Visual tatami grid preview: matches per tatami based on current config
  const tatamiGrid = useMemo(() => {
    const eligible = groups.filter((g) => g.athletes.length >= 2);
    const perGroup = eligible.map((group) => ({
      group,
      drafts: buildGroupPairings(group, { ...seedingRules, method: 'registration' }),
    }));
    const distributed = distributeToTatamis(perGroup, setupTatamiCount, mode, manualAssignments);
    const cells = Array.from({ length: setupTatamiCount }, (_, i) => ({
      number: i + 1,
      matches: 0,
      athletes: 0,
      groups: [] as { key: string; label: string; matches: number }[],
    }));
    eligible.forEach((g) => {
      const label = `${g.ageCategory || 'Senior'} · ${g.weightCategory || 'Open'} · ${g.gender}`;
      const mine = distributed.filter(
        (d) => `${d.ageCategory}|${d.weightCategory}|${d.gender}` === g.key,
      );
      const counts = new Map<number, number>();
      mine.forEach((d) => counts.set(d.tatami, (counts.get(d.tatami) ?? 0) + 1));
      counts.forEach((n, tatami) => {
        const cell = cells[tatami - 1];
        if (!cell) return;
        cell.matches += n;
        cell.groups.push({ key: g.key, label, matches: n });
      });
      const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
      if (top && cells[top[0] - 1]) cells[top[0] - 1].athletes += g.athletes.length;
    });
    const maxMatches = Math.max(1, ...cells.map((c) => c.matches));
    return { cells, maxMatches, eligibleCount: eligible.length };
  }, [groups, seedingRules, mode, manualAssignments, setupTatamiCount]);

  const handleGenerate = async () => {
    if (!selected) return;
    if (groups.length === 0) { warning('Aucun athlète approuvé à apparier pour cette compétition.'); return; }
    const eligible = groups.filter((g) => g.athletes.length >= 2);
    if (eligible.length === 0) { warning('Chaque catégorie doit comporter au moins 2 athlètes approuvés.'); return; }
    const tatamiCount = selected.tatamiCount > 0 ? selected.tatamiCount : 1;
    if (pairings.length > 0 && !window.confirm(
      startedCount > 0
        ? `Remplacer ${pairings.length} appariements existants ? ${startedCount} combats déjà démarrés ou terminés seront conservés.`
        : `Remplacer les ${pairings.length} appariements existants ?`,
    )) return;

    setGenerating(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) throw new Error('Non authentifié');

      const perGroup = eligible.map((group) => ({ group, drafts: buildGroupPairings(group, seedingRules) }));
      const distributed = distributeToTatamis(perGroup, tatamiCount, mode, manualAssignments);

      // Remove only pending pairings so in-progress / completed bouts are preserved
      const { error: delError } = await supabase
        .from('kyorugi_match_pairings')
        .delete()
        .eq('competition_id', selected.id)
        .eq('status', 'pending');
      if (delError) throw delError;

      const rows = distributed.map((d) => ({
        competition_id: selected.id,
        weight_category: d.weightCategory || 'Open',
        age_category: d.ageCategory || 'Senior',
        gender: d.gender,
        format: 'knockout',
        round_number: d.roundNumber,
        match_number: d.matchNumber,
        athlete1_name: d.athlete1?.athleteName ?? 'À déterminer',
        athlete1_license: d.athlete1?.athleteLicense ?? null,
        athlete1_club: d.athlete1?.athleteClub ?? null,
        athlete1_id: d.athlete1?.athleteId ?? null,
        athlete2_name: d.athlete2?.athleteName ?? null,
        athlete2_license: d.athlete2?.athleteLicense ?? null,
        athlete2_club: d.athlete2?.athleteClub ?? null,
        athlete2_id: d.athlete2?.athleteId ?? null,
        is_bye: d.isBye,
        tatami: `Tatami ${d.tatami}`,
        status: 'pending',
        created_by: authData.user.id,
      }));

      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await supabase.from('kyorugi_match_pairings').insert(rows.slice(i, i + 200));
        if (error) throw error;
      }

      success(`${rows.length} appariements générés sur ${tatamiCount} tatami(s).`);
      if (groups.length !== eligible.length) {
        warning(`${groups.length - eligible.length} catégorie(s) ignorée(s) (moins de 2 athlètes).`);
      }
      await loadCompetitionDetails(selected.id);
      setTab('pairings');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'Erreur lors de la génération des appariements.');
    } finally {
      setGenerating(false);
    }
  };

  const tatamiOptions = useMemo(() => {
    const set = new Set<string>();
    pairings.forEach((p) => { if (p.tatami) set.add(p.tatami); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [pairings]);

  const filteredPairings = useMemo(
    () => pairings.filter((p) => !tatamiFilter || p.tatami === tatamiFilter),
    [pairings, tatamiFilter],
  );

  const tatamiLoad = useMemo(() => {
    let m = new Map<string, number>();
    pairings.forEach((p) => { if (p.tatami) m.set(p.tatami, (m.get(p.tatami) ?? 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [pairings]);

  if (guardLoading || !isAuthorized) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="p-10 flex justify-center"><RefreshCw className="animate-spin text-gray-400" size={22} /></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Swords size={26} className="text-purple-600" />
              Compétitions, Catégories & Appariements
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Créer une compétition, définir les catégories de combat et générer automatiquement les tableaux sur tous les tatamis.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadCompetitions}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white hover:bg-gray-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
            <button
              onClick={openCreateCompetition}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-purple-600 text-white hover:bg-purple-700"
            >
              <Plus size={14} /> Nouvelle compétition
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col md:flex-row md:items-center gap-3">
          <span className="text-sm font-medium text-gray-700 flex items-center gap-2"><Trophy size={16} className="text-purple-600" /> Compétition</span>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
          >
            {competitions.length === 0 && <option value="">Aucune compétition</option>}
            {competitions.map((c) => (
              <option key={c.id} value={c.id}>{c.name} — {c.compType}</option>
            ))}
          </select>
          <button
            onClick={openEditCompetition}
            disabled={!selected}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50"
          >
            <Edit3 size={14} /> Modifier
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard label="Tatamis" value={selected?.tatamiCount ?? 0} icon={<LayoutGrid size={18} />} />
          <StatCard label="Catégories" value={categories.length} icon={<Layers size={18} />} />
          <StatCard label="Athlètes approuvés" value={registrations.length} icon={<Trophy size={18} />} />
          <StatCard label="Combats générés" value={pairings.length} icon={<Swords size={18} />} />
        </div>

        <div className="bg-white rounded-xl border border-gray-200">
          <div className="p-4 border-b border-gray-100">
            <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
              {([
                ['competition', 'Compétition'],
                ['categories', 'Catégories'],
                ['pairings', 'Appariements'],
              ] as [TabKey, string][]).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`px-3 py-1.5 text-sm rounded-md transition-colors ${tab === k ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-10 flex justify-center"><RefreshCw className="animate-spin text-gray-400" size={22} /></div>
          ) : !selected ? (
            <div className="p-10 text-center text-sm text-gray-500">
              Aucune compétition. Créez-en une pour commencer.
            </div>
          ) : tab === 'competition' ? (
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <Info label="Nom" value={selected.name} />
              <Info label="Discipline" value={selected.compType} />
              <Info label="Dates" value={`${selected.dateStart || '—'} → ${selected.dateEnd || '—'}`} />
              <Info label="Lieu" value={[selected.venue, selected.city].filter(Boolean).join(', ') || '—'} />
              <Info label="Nombre de tatamis" value={String(selected.tatamiCount)} />
              <Info label="Statut" value={selected.status || '—'} />
            </div>
          ) : tab === 'categories' ? (
            <div>
              <div className="flex items-center justify-between p-4">
                <p className="text-sm text-gray-500">Catégories de combat (âge, poids, genre) de la compétition sélectionnée.</p>
                <button
                  onClick={openCreateCategory}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-purple-600 text-white hover:bg-purple-700"
                >
                  <Plus size={14} /> Ajouter une catégorie
                </button>
              </div>
              {categories.length === 0 ? (
                <div className="p-10 text-center text-sm text-gray-500">Aucune catégorie définie.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
                      <tr>
                        <th className="text-left px-4 py-2">Nom</th>
                        <th className="text-left px-4 py-2">Genre</th>
                        <th className="text-left px-4 py-2">Âge</th>
                        <th className="text-left px-4 py-2">Poids</th>
                        <th className="text-left px-4 py-2">Max</th>
                        <th className="px-4 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {categories.map((c) => (
                        <tr key={c.id} className="border-t border-gray-100">
                          <td className="px-4 py-2 font-medium text-gray-900">{c.name}</td>
                          <td className="px-4 py-2">{c.gender}</td>
                          <td className="px-4 py-2">{c.ageGroup}</td>
                          <td className="px-4 py-2">{c.weightLabel || `${c.weightMin}–${c.weightMax} kg`}</td>
                          <td className="px-4 py-2">{c.maxParticipants}</td>
                          <td className="px-4 py-2 text-right whitespace-nowrap">
                            <button onClick={() => openEditCategory(c)} className="p-1.5 text-gray-500 hover:text-purple-600" aria-label="Modifier"><Edit3 size={15} /></button>
                            <button onClick={() => handleDeleteCategory(c)} className="p-1.5 text-gray-500 hover:text-red-600" aria-label="Supprimer"><Trash2 size={15} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                      <LayoutGrid size={16} className="text-purple-600" /> Grille des tatamis
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Aperçu de la charge de combats par tatami avant la génération. Épinglez une catégorie sur un tatami pour forcer son affectation.
                    </p>
                  </div>
                  {Object.keys(manualAssignments).length > 0 && (
                    <button
                      onClick={() => setManualAssignments({})}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                    >
                      Réinitialiser les affectations
                    </button>
                  )}
                </div>

                {tatamiGrid.eligibleCount === 0 ? (
                  <div className="text-sm text-gray-500 bg-gray-50 rounded-lg p-4 text-center">
                    Aucune catégorie avec au moins 2 athlètes approuvés : la grille s’affichera dès que des inscriptions seront validées.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {tatamiGrid.cells.map((cell) => (
                      <div key={cell.number} className="rounded-lg border border-gray-200 bg-gray-50 p-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-gray-900">Tatami {cell.number}</span>
                          <span className="text-xs text-gray-500">{cell.matches} combat(s)</span>
                        </div>
                        <div className="h-2 rounded-full bg-gray-200 overflow-hidden">
                          <div
                            className="h-full bg-purple-500 transition-all"
                            style={{ width: `${Math.round((cell.matches / tatamiGrid.maxMatches) * 100)}%` }}
                          />
                        </div>
                        <div className="space-y-1 min-h-[2rem]">
                          {cell.groups.length === 0 ? (
                            <p className="text-xs text-gray-400">Aucune catégorie</p>
                          ) : (
                            cell.groups.map((g) => (
                              <div key={g.key} className="flex items-center justify-between gap-2 text-xs bg-white border border-gray-100 rounded px-2 py-1">
                                <span className="truncate text-gray-700">{g.label}</span>
                                <span className="text-gray-400 whitespace-nowrap">{g.matches}</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {tatamiGrid.eligibleCount > 0 && (
                  <div className="border-t border-gray-100 pt-3">
                    <div className="text-xs font-medium text-gray-600 mb-2">Affectation manuelle par catégorie</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {groups.filter((g) => g.athletes.length >= 2).map((g) => (
                        <div key={g.key} className="flex items-center justify-between gap-2 text-sm bg-gray-50 rounded-lg px-3 py-2">
                          <span className="truncate text-gray-700">
                            {g.ageCategory || 'Senior'} · {g.weightCategory || 'Open'} · {g.gender}
                            <span className="text-xs text-gray-400 ml-1">({g.athletes.length})</span>
                          </span>
                          <select
                            value={manualAssignments[g.key] && manualAssignments[g.key] <= setupTatamiCount ? manualAssignments[g.key] : 0}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              setManualAssignments((prev) => {
                                const next = { ...prev };
                                if (v === 0) delete next[g.key];
                                else next[g.key] = v;
                                return next;
                              });
                            }}
                            className="px-2 py-1 text-xs border border-gray-200 rounded-lg bg-white"
                            aria-label={`Tatami pour ${g.key}`}
                          >
                            <option value={0}>Auto</option>
                            {Array.from({ length: setupTatamiCount }, (_, i) => (
                              <option key={i + 1} value={i + 1}>Tatami {i + 1}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-4">
                <div className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                  <Shuffle size={16} className="text-purple-600" /> Règles de têtes de série
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div>
                    <div className="text-xs font-medium text-gray-600 mb-2">Méthode de classement</div>
                    <div className="space-y-2">
                      {SEED_METHODS.map((m) => (
                        <label
                          key={m.value}
                          className={`block cursor-pointer rounded-lg border px-3 py-2 text-sm ${seedingRules.method === m.value ? 'border-purple-500 bg-purple-50/60' : 'border-gray-200 bg-white'}`}
                        >
                          <input
                            type="radio"
                            name="seed-method"
                            className="mr-2"
                            checked={seedingRules.method === m.value}
                            onChange={() => setSeedingRules((r) => ({ ...r, method: m.value }))}
                          />
                          {m.label}
                          <span className="block text-xs text-gray-500 ml-5">{m.hint}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-600 mb-2">Placement des exempts (byes)</div>
                    <div className="space-y-2">
                      {BYE_PLACEMENTS.map((b) => (
                        <label
                          key={b.value}
                          className={`block cursor-pointer rounded-lg border px-3 py-2 text-sm ${seedingRules.byePlacement === b.value ? 'border-purple-500 bg-purple-50/60' : 'border-gray-200 bg-white'}`}
                        >
                          <input
                            type="radio"
                            name="bye-placement"
                            className="mr-2"
                            checked={seedingRules.byePlacement === b.value}
                            onChange={() => setSeedingRules((r) => ({ ...r, byePlacement: b.value }))}
                          />
                          {b.label}
                          <span className="block text-xs text-gray-500 ml-5">{b.hint}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-600 mb-2">Contraintes</div>
                    <label className="flex items-start gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={seedingRules.separateClubs}
                        onChange={(e) => setSeedingRules((r) => ({ ...r, separateClubs: e.target.checked }))}
                      />
                      <span>
                        Séparer les athlètes d’un même club
                        <span className="block text-xs text-gray-500">Évite les affrontements entre coéquipiers dès les premiers tours.</span>
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex flex-col lg:flex-row lg:items-end gap-4 bg-purple-50/60 border border-purple-100 rounded-lg p-4">
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-800 mb-2">Répartition sur les tatamis</div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-sm ${mode === 'balanced' ? 'border-purple-500 bg-white' : 'border-gray-200 bg-white/60'}`}>
                      <input type="radio" className="mr-2" checked={mode === 'balanced'} onChange={() => setMode('balanced')} />
                      Équilibrée par nombre de combats
                    </label>
                    <label className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-sm ${mode === 'by_category' ? 'border-purple-500 bg-white' : 'border-gray-200 bg-white/60'}`}>
                      <input type="radio" className="mr-2" checked={mode === 'by_category'} onChange={() => setMode('by_category')} />
                      Une catégorie par tatami
                    </label>
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    {groups.length} groupe(s) d’athlètes approuvés · {selected.tatamiCount || 1} tatami(s). Les combats déjà démarrés sont conservés.
                  </p>
                </div>
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm rounded-lg bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-60"
                >
                  {generating ? <RefreshCw size={14} className="animate-spin" /> : <Shuffle size={14} />}
                  Générer les appariements
                </button>
              </div>

              {tatamiLoad.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {tatamiLoad.map(([t, n]) => (
                    <span key={t} className="px-3 py-1 text-xs rounded-full bg-gray-100 text-gray-700">{t} · {n} combats</span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <select
                  value={tatamiFilter}
                  onChange={(e) => setTatamiFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                >
                  <option value="">Tous les tatamis</option>
                  {tatamiOptions.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>

              {filteredPairings.length === 0 ? (
                <div className="p-10 text-center text-sm text-gray-500">Aucun appariement. Lancez la génération automatique.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
                      <tr>
                        <th className="text-left px-4 py-2">Tatami</th>
                        <th className="text-left px-4 py-2">Catégorie</th>
                        <th className="text-left px-4 py-2">Tour</th>
                        <th className="text-left px-4 py-2">N°</th>
                        <th className="text-left px-4 py-2">Athlète 1</th>
                        <th className="text-left px-4 py-2">Athlète 2</th>
                        <th className="text-left px-4 py-2">Statut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPairings.map((p) => (
                        <tr key={p.id} className="border-t border-gray-100">
                          <td className="px-4 py-2 whitespace-nowrap">{p.tatami ?? '—'}</td>
                          <td className="px-4 py-2">{p.ageCategory} · {p.weightCategory} · {p.gender}</td>
                          <td className="px-4 py-2">{p.roundNumber}</td>
                          <td className="px-4 py-2">{p.matchNumber}</td>
                          <td className="px-4 py-2">
                            <div className="font-medium text-gray-900">{p.athlete1Name}</div>
                            <div className="text-xs text-gray-500">{p.athlete1Club}</div>
                          </td>
                          <td className="px-4 py-2">
                            {p.isBye ? (
                              <span className="text-xs px-2 py-0.5 rounded bg-amber-50 text-amber-700">Bye</span>
                            ) : (
                              <>
                                <div className="font-medium text-gray-900">{p.athlete2Name ?? 'À déterminer'}</div>
                                <div className="text-xs text-gray-500">{p.athlete2Club}</div>
                              </>
                            )}
                          </td>
                          <td className="px-4 py-2 text-xs text-gray-600">{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        <p className="text-xs text-gray-400 flex items-center gap-1">
          <Shield size={12} />
          {isSuperAdmin ? 'Accès Super Admin' : 'Accès administrateur fédéral'} — {user?.email ?? ''}
        </p>
      </main>

      {competitionForm && (
        <Modal title={competitionForm.id ? 'Modifier la compétition' : 'Nouvelle compétition'} onClose={() => setCompetitionForm(null)}>
          <div className="space-y-4">
            <Field label="Nom *">
              <input className={inputCls} value={competitionForm.name} onChange={(e) => setCompetitionForm({ ...competitionForm, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Discipline">
                <select className={inputCls} value={competitionForm.compType} onChange={(e) => setCompetitionForm({ ...competitionForm, compType: e.target.value as Discipline })}>
                  {DISCIPLINES.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Nombre de tatamis *">
                <input type="number" min={1} max={20} className={inputCls} value={competitionForm.tatamiCount} onChange={(e) => setCompetitionForm({ ...competitionForm, tatamiCount: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date de début *">
                <input type="date" className={inputCls} value={competitionForm.dateStart} onChange={(e) => setCompetitionForm({ ...competitionForm, dateStart: e.target.value })} />
              </Field>
              <Field label="Date de fin">
                <input type="date" className={inputCls} value={competitionForm.dateEnd} onChange={(e) => setCompetitionForm({ ...competitionForm, dateEnd: e.target.value })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Ville">
                <input className={inputCls} value={competitionForm.city} onChange={(e) => setCompetitionForm({ ...competitionForm, city: e.target.value })} />
              </Field>
              <Field label="Lieu">
                <input className={inputCls} value={competitionForm.venue} onChange={(e) => setCompetitionForm({ ...competitionForm, venue: e.target.value })} />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setCompetitionForm(null)} className="px-3 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50">Annuler</button>
              <button onClick={handleSaveCompetition} disabled={saving} className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-60">
                {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer
              </button>
            </div>
          </div>
        </Modal>
      )}

      {categoryForm && (
        <Modal title={categoryForm.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={() => setCategoryForm(null)}>
          <div className="space-y-4">
            <Field label="Nom *">
              <input className={inputCls} value={categoryForm.name} placeholder="Ex. Senior H -68 kg" onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Genre">
                <select className={inputCls} value={categoryForm.gender} onChange={(e) => setCategoryForm({ ...categoryForm, gender: e.target.value as Gender })}>
                  {GENDERS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                </select>
              </Field>
              <Field label="Catégorie d’âge">
                <input className={inputCls} value={categoryForm.ageGroup} onChange={(e) => setCategoryForm({ ...categoryForm, ageGroup: e.target.value })} />
              </Field>
            </div>
            <Field label="Libellé de poids">
              <input className={inputCls} value={categoryForm.weightLabel} placeholder="Ex. -68 kg" onChange={(e) => setCategoryForm({ ...categoryForm, weightLabel: e.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Poids min (kg)">
                <input type="number" className={inputCls} value={categoryForm.weightMin} onChange={(e) => setCategoryForm({ ...categoryForm, weightMin: e.target.value })} />
              </Field>
              <Field label="Poids max (kg)">
                <input type="number" className={inputCls} value={categoryForm.weightMax} onChange={(e) => setCategoryForm({ ...categoryForm, weightMax: e.target.value })} />
              </Field>
              <Field label="Participants max">
                <input type="number" min={2} className={inputCls} value={categoryForm.maxParticipants} onChange={(e) => setCategoryForm({ ...categoryForm, maxParticipants: e.target.value })} />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setCategoryForm(null)} className="px-3 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50">Annuler</button>
              <button onClick={handleSaveCategory} disabled={saving} className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-60">
                {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-gray-500">{label}</div>
      <div className="font-medium text-gray-900">{value}</div>
    </div>
  );
}
