'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  Scale, Plus, Pencil, Trash2, Save, X, RefreshCw, Filter,
  ChevronDown, ChevronUp, Users, Shield, CheckCircle2, AlertCircle, Copy,
  Swords, Star, Zap,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type FilterGender = 'all' | 'H' | 'F' | 'Mixte';

interface BaseTemplate {
  id: string;
  name: string;
  age_group: string;
  gender: 'H' | 'F' | 'Mixte';
  weight_min: number;
  weight_max: number;
  age_min: number | null;
  age_max: number | null;
  description: string;
  is_official: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

interface KyorugiTemplate extends BaseTemplate {}

interface PoomsaeTemplate extends BaseTemplate {
  category_type: 'individual' | 'pair' | 'team' | 'freestyle';
}

interface CasseTemplate extends BaseTemplate {
  break_type: 'power' | 'speed' | 'technical' | 'freestyle';
}

type AnyTemplate = KyorugiTemplate | PoomsaeTemplate | CasseTemplate;

const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];

const GENDER_LABELS: Record<string, { label: string; color: string }> = {
  H: { label: 'Homme', color: 'bg-blue-100 text-blue-700' },
  F: { label: 'Femme', color: 'bg-pink-100 text-pink-700' },
  Mixte: { label: 'Mixte', color: 'bg-purple-100 text-purple-700' },
};

const POOMSAE_TYPES = [
  { value: 'individual', label: 'Individuel' },
  { value: 'pair', label: 'Paire' },
  { value: 'team', label: 'Équipe' },
  { value: 'freestyle', label: 'Freestyle' },
];

const CASSE_TYPES = [
  { value: 'power', label: 'Puissance' },
  { value: 'speed', label: 'Vitesse' },
  { value: 'technical', label: 'Technique' },
  { value: 'freestyle', label: 'Freestyle' },
];

const TABLE_MAP: Record<Discipline, string> = {
  kyorugi: 'kyorugi_age_weight_templates',
  poomsae: 'poomsae_age_weight_templates',
  casse: 'casse_age_weight_templates',
};

const emptyBase = (): Partial<AnyTemplate> => ({
  name: '',
  age_group: 'Senior',
  gender: 'H',
  weight_min: 0,
  weight_max: 999,
  age_min: null,
  age_max: null,
  description: '',
  is_official: false,
  is_active: true,
  sort_order: 0,
});

// ─── Component ────────────────────────────────────────────────────────────────

export default function AgeWeightCategoriesPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [discipline, setDiscipline] = useState<Discipline>('kyorugi');
  const [templates, setTemplates] = useState<AnyTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [filterGender, setFilterGender] = useState<FilterGender>('all');
  const [filterAgeGroup, setFilterAgeGroup] = useState('all');
  const [filterActive, setFilterActive] = useState<'all' | 'active' | 'inactive'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [editing, setEditing] = useState<Partial<AnyTemplate> | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from(TABLE_MAP[discipline])
      .select('*')
      .order('sort_order', { ascending: true })
      .order('age_group', { ascending: true })
      .order('weight_min', { ascending: true });
    if (error) addToast({ type: 'error', message: error.message });
    else setTemplates((data as AnyTemplate[]) || []);
    setLoading(false);
  }, [discipline]);

  useEffect(() => {
    fetchTemplates();
    setEditing(null);
    setExpandedGroups({});
  }, [fetchTemplates]);

  // ── Filtered & grouped ─────────────────────────────────────────────────────

  const filtered = templates.filter((t) => {
    if (filterGender !== 'all' && t.gender !== filterGender) return false;
    if (filterAgeGroup !== 'all' && t.age_group !== filterAgeGroup) return false;
    if (filterActive === 'active' && !t.is_active) return false;
    if (filterActive === 'inactive' && t.is_active) return false;
    if (searchQuery && !t.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !t.age_group.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  const grouped = AGE_GROUPS.reduce<Record<string, AnyTemplate[]>>((acc, group) => {
    const items = filtered.filter((t) => t.age_group === group);
    if (items.length > 0) acc[group] = items;
    return acc;
  }, {});

  const customGroups = filtered
    .filter((t) => !AGE_GROUPS.includes(t.age_group))
    .reduce<Record<string, AnyTemplate[]>>((acc, t) => {
      if (!acc[t.age_group]) acc[t.age_group] = [];
      acc[t.age_group].push(t);
      return acc;
    }, {});

  const allGroups = { ...grouped, ...customGroups };

  const toggleGroup = (group: string) =>
    setExpandedGroups((prev) => ({ ...prev, [group]: !prev[group] }));

  // ── CRUD ───────────────────────────────────────────────────────────────────

  const saveTemplate = async () => {
    if (!editing) return;
    if (!editing.name?.trim()) {
      addToast({ type: 'error', message: 'Le nom est obligatoire' });
      return;
    }
    setSaving(true);

    const payload: Record<string, unknown> = {
      name: editing.name.trim(),
      age_group: editing.age_group || 'Senior',
      gender: editing.gender || 'H',
      weight_min: editing.weight_min ?? 0,
      weight_max: editing.weight_max ?? 999,
      age_min: editing.age_min ?? null,
      age_max: editing.age_max ?? null,
      description: editing.description || '',
      is_official: editing.is_official ?? false,
      is_active: editing.is_active ?? true,
      sort_order: editing.sort_order ?? 0,
      created_by: user?.id || null,
    };

    if (discipline === 'poomsae') {
      payload.category_type = (editing as Partial<PoomsaeTemplate>).category_type || 'individual';
    }
    if (discipline === 'casse') {
      payload.break_type = (editing as Partial<CasseTemplate>).break_type || 'power';
    }

    let err;
    if ((editing as AnyTemplate).id) {
      const { error } = await supabase
        .from(TABLE_MAP[discipline])
        .update(payload)
        .eq('id', (editing as AnyTemplate).id);
      err = error;
    } else {
      const { error } = await supabase
        .from(TABLE_MAP[discipline])
        .insert(payload);
      err = error;
    }

    setSaving(false);
    if (err) {
      addToast({ type: 'error', message: err.message });
    } else {
      addToast({ type: 'success', message: (editing as AnyTemplate).id ? 'Catégorie mise à jour' : 'Catégorie créée' });
      setEditing(null);
      fetchTemplates();
    }
  };

  const deleteTemplate = async (id: string) => {
    const { error } = await supabase.from(TABLE_MAP[discipline]).delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Catégorie supprimée' }); fetchTemplates(); }
  };

  const duplicateTemplate = async (t: AnyTemplate) => {
    const payload: Record<string, unknown> = {
      name: `${t.name} (copie)`,
      age_group: t.age_group,
      gender: t.gender,
      weight_min: t.weight_min,
      weight_max: t.weight_max,
      age_min: t.age_min,
      age_max: t.age_max,
      description: t.description,
      is_official: false,
      is_active: t.is_active,
      sort_order: t.sort_order + 1,
      created_by: user?.id || null,
    };
    if (discipline === 'poomsae') payload.category_type = (t as PoomsaeTemplate).category_type;
    if (discipline === 'casse') payload.break_type = (t as CasseTemplate).break_type;

    const { error } = await supabase.from(TABLE_MAP[discipline]).insert(payload);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Catégorie dupliquée' }); fetchTemplates(); }
  };

  const toggleActive = async (t: AnyTemplate) => {
    const { error } = await supabase
      .from(TABLE_MAP[discipline])
      .update({ is_active: !t.is_active })
      .eq('id', t.id);
    if (error) addToast({ type: 'error', message: error.message });
    else fetchTemplates();
  };

  // ── KPIs ───────────────────────────────────────────────────────────────────

  const totalActive = templates.filter((t) => t.is_active).length;
  const totalOfficial = templates.filter((t) => t.is_official).length;
  const totalMale = templates.filter((t) => t.gender === 'H' && t.is_active).length;
  const totalFemale = templates.filter((t) => t.gender === 'F' && t.is_active).length;

  const weightLabel = (min: number, max: number) =>
    max >= 999 ? `+${min}kg` : min === 0 ? `-${max}kg` : `${min}–${max}kg`;

  // ── Discipline tabs config ─────────────────────────────────────────────────

  const TABS: { key: Discipline; label: string; icon: React.ElementType; color: string; badge: string }[] = [
    { key: 'kyorugi', label: 'Kyorugi', icon: Swords, color: 'text-red-600', badge: 'bg-red-100 text-red-700' },
    { key: 'poomsae', label: 'Poomsae', icon: Star, color: 'text-amber-600', badge: 'bg-amber-100 text-amber-700' },
    { key: 'casse', label: 'Cassé', icon: Zap, color: 'text-purple-600', badge: 'bg-purple-100 text-purple-700' },
  ];

  // ── Guard ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  const activeTab = TABS.find((t) => t.key === discipline)!;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Scale size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">
                  Catégories d'Âges & Poids
                </h1>
              </div>
              <p className="text-navy-300 text-sm">
                Référentiel officiel des catégories — Kyorugi · Poomsae · Cassé
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowFilters((v) => !v)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-600 transition-all ${showFilters ? 'bg-white/20 border-white/30 text-white' : 'bg-white/10 border-white/20 text-white hover:bg-white/20'}`}
              >
                <Filter size={14} />Filtres
              </button>
              <button
                onClick={fetchTemplates}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
              <button
                onClick={() => {
                  const base = emptyBase();
                  if (discipline === 'poomsae') (base as Partial<PoomsaeTemplate>).category_type = 'individual';
                  if (discipline === 'casse') (base as Partial<CasseTemplate>).break_type = 'power';
                  setEditing(base);
                }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-700 hover:bg-primary-400 transition-all shadow-sm"
              >
                <Plus size={15} />Nouvelle catégorie
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-5">

        {/* Discipline Tabs */}
        <div className="flex items-center gap-2 bg-white rounded-2xl border border-navy-100 p-1.5 w-fit">
          {TABS.map((tab) => {
            const TabIcon = tab.icon;
            const isActive = discipline === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setDiscipline(tab.key)}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-700 transition-all ${
                  isActive
                    ? 'bg-navy-800 text-white shadow-sm'
                    : 'text-navy-500 hover:bg-navy-50 hover:text-navy-700'
                }`}
              >
                <TabIcon size={15} />
                {tab.label}
                <span className={`px-1.5 py-0.5 rounded-md text-xs font-700 ${isActive ? 'bg-white/20 text-white' : tab.badge}`}>
                  {templates.filter((t) => t.is_active).length > 0 && isActive
                    ? totalActive
                    : ''}
                </span>
              </button>
            );
          })}
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Catégories actives', value: totalActive, color: 'bg-green-50 text-green-700', icon: CheckCircle2 },
            { label: 'Officielles WT', value: totalOfficial, color: 'bg-primary-50 text-primary-700', icon: Shield },
            { label: 'Masculines', value: totalMale, color: 'bg-blue-50 text-blue-700', icon: Users },
            { label: 'Féminines', value: totalFemale, color: 'bg-pink-50 text-pink-700', icon: Users },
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

        {/* Filters */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-navy-100 p-5">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Recherche</label>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Nom, groupe d'âge..."
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Genre</label>
                <select value={filterGender} onChange={(e) => setFilterGender(e.target.value as FilterGender)} className={inputClass}>
                  <option value="all">Tous</option>
                  <option value="H">Homme</option>
                  <option value="F">Femme</option>
                  <option value="Mixte">Mixte</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Groupe d'âge</label>
                <select value={filterAgeGroup} onChange={(e) => setFilterAgeGroup(e.target.value)} className={inputClass}>
                  <option value="all">Tous</option>
                  {AGE_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                <select value={filterActive} onChange={(e) => setFilterActive(e.target.value as 'all' | 'active' | 'inactive')} className={inputClass}>
                  <option value="all">Tous</option>
                  <option value="active">Actives</option>
                  <option value="inactive">Inactives</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Edit / Create Form */}
        {editing && (
          <div className="bg-white rounded-2xl border border-primary-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {React.createElement(activeTab.icon, { size: 16, className: activeTab.color })}
                <h3 className="font-700 text-navy-800">
                  {(editing as AnyTemplate).id ? 'Modifier la catégorie' : `Nouvelle catégorie — ${activeTab.label}`}
                </h3>
              </div>
              <button onClick={() => setEditing(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400">
                <X size={16} />
              </button>
            </div>
            <div className="p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Name */}
                <div className="sm:col-span-2 lg:col-span-1">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom *</label>
                  <input
                    type="text"
                    value={editing.name || ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Ex: Senior H -68kg"
                    className={inputClass}
                  />
                </div>
                {/* Age group */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Groupe d'âge *</label>
                  <select
                    value={editing.age_group || 'Senior'}
                    onChange={(e) => setEditing({ ...editing, age_group: e.target.value })}
                    className={inputClass}
                  >
                    {AGE_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                {/* Gender */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Genre *</label>
                  <select
                    value={editing.gender || 'H'}
                    onChange={(e) => setEditing({ ...editing, gender: e.target.value as 'H' | 'F' | 'Mixte' })}
                    className={inputClass}
                  >
                    <option value="H">Homme</option>
                    <option value="F">Femme</option>
                    <option value="Mixte">Mixte</option>
                  </select>
                </div>

                {/* Discipline-specific field */}
                {discipline === 'poomsae' && (
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Type de catégorie</label>
                    <select
                      value={(editing as Partial<PoomsaeTemplate>).category_type || 'individual'}
                      onChange={(e) => setEditing({ ...editing, category_type: e.target.value } as Partial<PoomsaeTemplate>)}
                      className={inputClass}
                    >
                      {POOMSAE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                )}
                {discipline === 'casse' && (
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Type de cassé</label>
                    <select
                      value={(editing as Partial<CasseTemplate>).break_type || 'power'}
                      onChange={(e) => setEditing({ ...editing, break_type: e.target.value } as Partial<CasseTemplate>)}
                      className={inputClass}
                    >
                      {CASSE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                )}

                {/* Weight min */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Poids min (kg)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={editing.weight_min ?? 0}
                    onChange={(e) => setEditing({ ...editing, weight_min: parseFloat(e.target.value) || 0 })}
                    className={inputClass}
                  />
                </div>
                {/* Weight max */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Poids max (kg) — 999 = illimité</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={editing.weight_max ?? 999}
                    onChange={(e) => setEditing({ ...editing, weight_max: parseFloat(e.target.value) || 999 })}
                    className={inputClass}
                  />
                </div>
                {/* Age min */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge min (ans)</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.age_min ?? ''}
                    onChange={(e) => setEditing({ ...editing, age_min: e.target.value ? parseInt(e.target.value) : null })}
                    placeholder="—"
                    className={inputClass}
                  />
                </div>
                {/* Age max */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge max (ans)</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.age_max ?? ''}
                    onChange={(e) => setEditing({ ...editing, age_max: e.target.value ? parseInt(e.target.value) : null })}
                    placeholder="—"
                    className={inputClass}
                  />
                </div>
                {/* Sort order */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Ordre d'affichage</label>
                  <input
                    type="number"
                    value={editing.sort_order ?? 0}
                    onChange={(e) => setEditing({ ...editing, sort_order: parseInt(e.target.value) || 0 })}
                    className={inputClass}
                  />
                </div>
                {/* Description */}
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Description / Notes</label>
                  <input
                    type="text"
                    value={editing.description || ''}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    placeholder="Règlement particulier, notes..."
                    className={inputClass}
                  />
                </div>
                {/* Flags */}
                <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-6">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.is_official ?? false}
                      onChange={(e) => setEditing({ ...editing, is_official: e.target.checked })}
                      className="w-4 h-4 rounded accent-primary-600"
                    />
                    <span className="text-sm font-600 text-navy-700">Catégorie officielle WT</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.is_active ?? true}
                      onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })}
                      className="w-4 h-4 rounded accent-primary-600"
                    />
                    <span className="text-sm font-600 text-navy-700">Active</span>
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-navy-100">
                <button
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all"
                >
                  Annuler
                </button>
                <button
                  onClick={saveTemplate}
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 disabled:opacity-50 transition-all"
                >
                  <Save size={14} />
                  {saving ? 'Sauvegarde...' : (editing as AnyTemplate).id ? 'Mettre à jour' : 'Créer'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Category Groups */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : Object.keys(allGroups).length === 0 ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Scale size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Aucune catégorie trouvée</p>
            <p className="text-navy-400 text-sm mt-1">Modifiez les filtres ou créez une nouvelle catégorie</p>
          </div>
        ) : (
          <div className="space-y-4">
            {Object.entries(allGroups).map(([group, items]) => {
              const isExpanded = expandedGroups[group] !== false;
              const maleCount = items.filter((t) => t.gender === 'H').length;
              const femaleCount = items.filter((t) => t.gender === 'F').length;
              const mixteCount = items.filter((t) => t.gender === 'Mixte').length;

              return (
                <div key={group} className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <button
                    onClick={() => toggleGroup(group)}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50/50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-2 h-8 rounded-full bg-primary-500" />
                      <div className="text-left">
                        <p className="font-800 text-navy-800 text-base">{group}</p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          {maleCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-blue-100 text-blue-700">{maleCount} H</span>
                          )}
                          {femaleCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-pink-100 text-pink-700">{femaleCount} F</span>
                          )}
                          {mixteCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-purple-100 text-purple-700">{mixteCount} Mixte</span>
                          )}
                          <span className="text-xs text-navy-400">{items.length} catégorie{items.length > 1 ? 's' : ''}</span>
                        </div>
                      </div>
                    </div>
                    {isExpanded ? <ChevronUp size={18} className="text-navy-400 shrink-0" /> : <ChevronDown size={18} className="text-navy-400 shrink-0" />}
                  </button>

                  {isExpanded && (
                    <div className="border-t border-navy-100">
                      <div className="grid grid-cols-12 gap-2 px-5 py-2 bg-navy-50 text-xs font-700 text-navy-500 uppercase tracking-wide">
                        <div className="col-span-4">Nom</div>
                        <div className="col-span-1 text-center">Genre</div>
                        {discipline === 'kyorugi' && <><div className="col-span-2 text-center">Poids</div><div className="col-span-2 text-center">Âge</div></>}
                        {discipline === 'poomsae' && <><div className="col-span-2 text-center">Type</div><div className="col-span-2 text-center">Âge</div></>}
                        {discipline === 'casse' && <><div className="col-span-2 text-center">Cassé</div><div className="col-span-2 text-center">Âge</div></>}
                        <div className="col-span-1 text-center">Statut</div>
                        <div className="col-span-2 text-right">Actions</div>
                      </div>
                      <div className="divide-y divide-navy-50">
                        {items.map((t) => {
                          const genderCfg = GENDER_LABELS[t.gender] || GENDER_LABELS['H'];
                          return (
                            <div
                              key={t.id}
                              className={`grid grid-cols-12 gap-2 px-5 py-3 items-center hover:bg-navy-50/40 transition-colors ${!t.is_active ? 'opacity-50' : ''}`}
                            >
                              <div className="col-span-4 flex items-center gap-2">
                                <div>
                                  <p className="text-sm font-700 text-navy-800">{t.name}</p>
                                  {t.description && (
                                    <p className="text-xs text-navy-400 truncate max-w-[200px]">{t.description}</p>
                                  )}
                                </div>
                                {t.is_official && (
                                  <span className="shrink-0 px-1.5 py-0.5 rounded-md text-xs font-700 bg-primary-100 text-primary-700">WT</span>
                                )}
                              </div>
                              <div className="col-span-1 flex justify-center">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${genderCfg.color}`}>{t.gender}</span>
                              </div>
                              {/* Discipline-specific column */}
                              <div className="col-span-2 text-center">
                                {discipline === 'kyorugi' && (
                                  <span className="text-sm font-700 text-navy-700">{weightLabel(t.weight_min, t.weight_max)}</span>
                                )}
                                {discipline === 'poomsae' && (
                                  <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-amber-100 text-amber-700">
                                    {POOMSAE_TYPES.find((x) => x.value === (t as PoomsaeTemplate).category_type)?.label || '—'}
                                  </span>
                                )}
                                {discipline === 'casse' && (
                                  <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-purple-100 text-purple-700">
                                    {CASSE_TYPES.find((x) => x.value === (t as CasseTemplate).break_type)?.label || '—'}
                                  </span>
                                )}
                              </div>
                              <div className="col-span-2 text-center text-xs text-navy-500">
                                {t.age_min !== null && t.age_max !== null
                                  ? `${t.age_min}–${t.age_max} ans`
                                  : t.age_min !== null
                                  ? `≥${t.age_min} ans`
                                  : '—'}
                              </div>
                              <div className="col-span-1 flex justify-center">
                                <button
                                  onClick={() => toggleActive(t)}
                                  className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 transition-colors ${
                                    t.is_active
                                      ? 'bg-green-100 text-green-700 hover:bg-green-200' :'bg-gray-100 text-gray-500 hover:bg-gray-200'
                                  }`}
                                >
                                  {t.is_active ? <><CheckCircle2 size={10} />Active</> : <><AlertCircle size={10} />Inactive</>}
                                </button>
                              </div>
                              <div className="col-span-2 flex items-center justify-end gap-1">
                                <button
                                  onClick={() => setEditing({ ...t })}
                                  className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                                  title="Modifier"
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  onClick={() => duplicateTemplate(t)}
                                  className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-400 transition-colors"
                                  title="Dupliquer"
                                >
                                  <Copy size={13} />
                                </button>
                                {!t.is_official && (
                                  <button
                                    onClick={() => deleteTemplate(t.id)}
                                    className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors"
                                    title="Supprimer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
