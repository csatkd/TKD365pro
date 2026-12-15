'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Plus, Edit2, Trash2, EyeOff, Save, X, Search, Calendar, MapPin, Users, GitBranch, Tag, Swords, Star, Layers, CheckCircle2, AlertCircle, Clock, Globe, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useAuth } from '@/contexts/AuthContext';
import { canWriteBracketData } from '@/lib/bracketPermissions';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import AIMatchingPanel from '@/components/AIMatchingPanel';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'competitions' | 'categories' | 'brackets';
type PublicationStatus = 'brouillon' | 'publié' | 'archivé';
type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Mixte';
type BracketType = 'single_elimination' | 'double_elimination' | 'round_robin' | 'pool_play' | 'repechage';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string;
  location: string;
  status: string;
  max_participants: number | null;
  registration_deadline: string | null;
  description: string | null;
  created_at: string;
}

interface Category {
  id: string;
  competition_id: string;
  name: string;
  discipline: string;
  gender: string;
  age_group: string;
  weight_class: string | null;
  max_participants: number | null;
  entry_fee: number | null;
  bracket_format: string | null;
  is_active: boolean;
  created_at: string;
}

interface Bracket {
  id: string;
  competition_id: string;
  category_name: string;
  bracket_type: BracketType;
  participants_count: number;
  is_generated: boolean;
  generated_at: string | null;
  notes: string | null;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse', 'Mixte'];
const BRACKET_TYPES: { value: BracketType; label: string }[] = [
  { value: 'single_elimination', label: 'Élimination directe' },
  { value: 'double_elimination', label: 'Double élimination' },
  { value: 'round_robin', label: 'Round Robin' },
  { value: 'pool_play', label: 'Poules' },
  { value: 'repechage', label: 'Repêchage' },
];
const STATUS_OPTIONS: { value: PublicationStatus; label: string; color: string }[] = [
  { value: 'brouillon', label: 'Brouillon', color: 'bg-amber-100 text-amber-700' },
  { value: 'publié', label: 'Publié', color: 'bg-green-100 text-green-700' },
  { value: 'archivé', label: 'Archivé', color: 'bg-gray-100 text-gray-600' },
];
const DISCIPLINE_ICONS: Record<string, React.ReactNode> = {
  Kyorugi: <Swords className="w-3.5 h-3.5" />,
  Poomsae: <Star className="w-3.5 h-3.5" />,
  Casse: <Layers className="w-3.5 h-3.5" />,
  Mixte: <Trophy className="w-3.5 h-3.5" />,
};
const DISCIPLINE_COLORS: Record<string, string> = {
  Kyorugi: 'bg-orange-50 text-orange-700 border-orange-200',
  Poomsae: 'bg-blue-50 text-blue-700 border-blue-200',
  Casse: 'bg-purple-50 text-purple-700 border-purple-200',
  Mixte: 'bg-teal-50 text-teal-700 border-teal-200',
};
const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Tous âges'];
const LEVELS = ['National', 'Régional', 'Local', 'International', 'Interclubs'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;

function StatusBadge({ status }: { status: string }) {
  const opt = STATUS_OPTIONS.find(s => s.value === status) ?? STATUS_OPTIONS[0];
  return <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-600 ${opt.color}`}>{opt.label}</span>;
}

function DisciplineBadge({ discipline }: { discipline: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${DISCIPLINE_COLORS[discipline] ?? 'bg-gray-50 text-gray-600 border-gray-200'}`}>
      {DISCIPLINE_ICONS[discipline]}
      {discipline}
    </span>
  );
}

function Field({ label, required, children, hint }: { label: string; required?: boolean; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-600 text-[hsl(var(--foreground))]">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && <p className="text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>}
    </div>
  );
}

// ─── Competition Form Modal ───────────────────────────────────────────────────

interface CompFormData {
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string;
  location: string;
  status: string;
  max_participants: string;
  registration_deadline: string;
  description: string;
}

const defaultCompForm: CompFormData = {
  name: '', comp_type: 'Kyorugi', date_start: '', date_end: '',
  location: '', status: 'brouillon', max_participants: '',
  registration_deadline: '', description: '',
};

function CompetitionModal({ comp, onClose, onSaved }: {
  comp: Competition | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = createClient();
  const { addToast } = useToast();
  const [form, setForm] = useState<CompFormData>(comp ? {
    name: comp.name,
    comp_type: comp.comp_type,
    date_start: comp.date_start?.slice(0, 10) ?? '',
    date_end: comp.date_end?.slice(0, 10) ?? '',
    location: comp.location ?? '',
    status: comp.status ?? 'brouillon',
    max_participants: comp.max_participants?.toString() ?? '',
    registration_deadline: comp.registration_deadline?.slice(0, 10) ?? '',
    description: comp.description ?? '',
  } : defaultCompForm);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof CompFormData, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim() || !form.date_start || !form.date_end) {
      addToast({ type: 'error', message: 'Nom, dates de début et fin sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      comp_type: form.comp_type,
      date_start: form.date_start,
      date_end: form.date_end,
      location: form.location.trim(),
      status: form.status,
      max_participants: form.max_participants ? parseInt(form.max_participants) : null,
      registration_deadline: form.registration_deadline || null,
      description: form.description.trim() || null,
    };
    const { error } = comp
      ? await supabase.from('competitions').update(payload).eq('id', comp.id)
      : await supabase.from('competitions').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: comp ? 'Compétition mise à jour.' : 'Compétition créée.' });
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
          <h2 className="text-lg font-700 text-[hsl(var(--foreground))]">
            {comp ? 'Modifier la compétition' : 'Nouvelle compétition'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Field label="Nom de la compétition" required>
                <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="ex: Championnat National Senior 2026" className={inputCls} />
              </Field>
            </div>
            <Field label="Discipline" required>
              <select value={form.comp_type} onChange={e => set('comp_type', e.target.value)} className={selectCls}>
                {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
            <Field label="Niveau">
              <select value={form.location} onChange={e => set('location', e.target.value)} className={selectCls}>
                <option value="">— Sélectionner —</option>
                {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </Field>
            <Field label="Date de début" required>
              <input type="date" value={form.date_start} onChange={e => set('date_start', e.target.value)} className={inputCls} />
            </Field>
            <Field label="Date de fin" required>
              <input type="date" value={form.date_end} onChange={e => set('date_end', e.target.value)} className={inputCls} />
            </Field>
            <Field label="Clôture des inscriptions">
              <input type="date" value={form.registration_deadline} onChange={e => set('registration_deadline', e.target.value)} className={inputCls} />
            </Field>
            <Field label="Participants max">
              <input type="number" min="1" value={form.max_participants} onChange={e => set('max_participants', e.target.value)} placeholder="ex: 200" className={inputCls} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Statut de publication">
                <div className="flex gap-2 flex-wrap">
                  {STATUS_OPTIONS.map(s => (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => set('status', s.value)}
                      className={`px-4 py-2 rounded-xl text-sm font-600 border transition-all ${form.status === s.value ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))/10] text-[hsl(var(--primary))]' : 'border-[hsl(var(--border))] text-gray-500 hover:bg-gray-50'}`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Description">
                <textarea rows={3} value={form.description} onChange={e => set('description', e.target.value)} placeholder="Informations complémentaires sur la compétition…" className={`${inputCls} resize-none`} />
              </Field>
            </div>
          </div>
          <AIMatchingPanel
            context={{
              mode: 'competition',
              competitionName: form.name,
              discipline: form.comp_type,
            }}
          />
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[hsl(var(--border))]">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-600 text-gray-600 hover:bg-gray-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 flex items-center gap-2 disabled:opacity-60 transition-opacity">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Category Form Modal ──────────────────────────────────────────────────────

interface CatFormData {
  competition_id: string;
  name: string;
  discipline: string;
  gender: string;
  age_group: string;
  weight_class: string;
  max_participants: string;
  entry_fee: string;
  bracket_format: string;
  is_active: boolean;
}

const defaultCatForm: CatFormData = {
  competition_id: '', name: '', discipline: 'Kyorugi', gender: 'M',
  age_group: 'Senior', weight_class: '', max_participants: '',
  entry_fee: '', bracket_format: 'single_elimination', is_active: true,
};

function CategoryModal({ cat, competitions, onClose, onSaved }: {
  cat: Category | null;
  competitions: Competition[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = createClient();
  const { addToast } = useToast();
  const [form, setForm] = useState<CatFormData>(cat ? {
    competition_id: cat.competition_id,
    name: cat.name,
    discipline: cat.discipline ?? 'Kyorugi',
    gender: cat.gender ?? 'M',
    age_group: cat.age_group ?? 'Senior',
    weight_class: cat.weight_class ?? '',
    max_participants: cat.max_participants?.toString() ?? '',
    entry_fee: cat.entry_fee?.toString() ?? '',
    bracket_format: cat.bracket_format ?? 'single_elimination',
    is_active: cat.is_active ?? true,
  } : defaultCatForm);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof CatFormData, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.competition_id || !form.name.trim()) {
      addToast({ type: 'error', message: 'Compétition et nom de catégorie sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      competition_id: form.competition_id,
      name: form.name.trim(),
      discipline: form.discipline,
      gender: form.gender,
      age_group: form.age_group,
      weight_class: form.weight_class.trim() || null,
      max_participants: form.max_participants ? parseInt(form.max_participants) : null,
      entry_fee: form.entry_fee ? parseFloat(form.entry_fee) : null,
      bracket_format: form.bracket_format,
      is_active: form.is_active,
    };
    const { error } = cat
      ? await supabase.from('competition_categories').update(payload).eq('id', cat.id)
      : await supabase.from('competition_categories').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: cat ? 'Catégorie mise à jour.' : 'Catégorie créée.' });
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
          <h2 className="text-lg font-700 text-[hsl(var(--foreground))]">
            {cat ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <Field label="Compétition" required>
            <select value={form.competition_id} onChange={e => set('competition_id', e.target.value)} className={selectCls}>
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Field label="Nom de la catégorie" required>
                <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="ex: Senior -68kg Masculin" className={inputCls} />
              </Field>
            </div>
            <Field label="Discipline">
              <select value={form.discipline} onChange={e => set('discipline', e.target.value)} className={selectCls}>
                {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
            <Field label="Genre">
              <select value={form.gender} onChange={e => set('gender', e.target.value)} className={selectCls}>
                <option value="M">Masculin</option>
                <option value="F">Féminin</option>
                <option value="Mixte">Mixte</option>
              </select>
            </Field>
            <Field label="Groupe d'âge">
              <select value={form.age_group} onChange={e => set('age_group', e.target.value)} className={selectCls}>
                {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </Field>
            <Field label="Classe de poids">
              <input value={form.weight_class} onChange={e => set('weight_class', e.target.value)} placeholder="ex: -68kg" className={inputCls} />
            </Field>
            <Field label="Participants max">
              <input type="number" min="1" value={form.max_participants} onChange={e => set('max_participants', e.target.value)} placeholder="ex: 32" className={inputCls} />
            </Field>
            <Field label="Frais d'inscription (FCFA)">
              <input type="number" min="0" value={form.entry_fee} onChange={e => set('entry_fee', e.target.value)} placeholder="ex: 5000" className={inputCls} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Format de tableau">
                <select value={form.bracket_format} onChange={e => set('bracket_format', e.target.value)} className={selectCls}>
                  {BRACKET_TYPES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                </select>
              </Field>
            </div>
            <div className="sm:col-span-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => set('is_active', !form.is_active)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.is_active ? 'bg-[hsl(var(--primary))]' : 'bg-gray-300'}`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${form.is_active ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
              <span className="text-sm font-500 text-[hsl(var(--foreground))]">Catégorie active</span>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[hsl(var(--border))]">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-600 text-gray-600 hover:bg-gray-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 flex items-center gap-2 disabled:opacity-60 transition-opacity">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Bracket Form Modal ───────────────────────────────────────────────────────

interface BracketFormData {
  competition_id: string;
  category_name: string;
  bracket_type: BracketType;
  participants_count: string;
  notes: string;
}

const defaultBracketForm: BracketFormData = {
  competition_id: '', category_name: '', bracket_type: 'single_elimination',
  participants_count: '', notes: '',
};

function BracketModal({ bracket, competitions, categories, onClose, onSaved }: {
  bracket: Bracket | null;
  competitions: Competition[];
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = createClient();
  const { addToast } = useToast();
  const [form, setForm] = useState<BracketFormData>(bracket ? {
    competition_id: bracket.competition_id,
    category_name: bracket.category_name,
    bracket_type: bracket.bracket_type,
    participants_count: bracket.participants_count?.toString() ?? '',
    notes: bracket.notes ?? '',
  } : defaultBracketForm);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof BracketFormData, v: string) => setForm(f => ({ ...f, [k]: v }));

  const filteredCategories = categories.filter(c => c.competition_id === form.competition_id);

  const handleSave = async () => {
    if (!form.competition_id || !form.category_name.trim()) {
      addToast({ type: 'error', message: 'Compétition et catégorie sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      competition_id: form.competition_id,
      category_name: form.category_name.trim(),
      bracket_type: form.bracket_type,
      participants_count: form.participants_count ? parseInt(form.participants_count) : 0,
      notes: form.notes.trim() || null,
      is_generated: false,
    };
    const { error } = bracket
      ? await supabase.from('competition_brackets').update(payload).eq('id', bracket.id)
      : await supabase.from('competition_brackets').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: bracket ? 'Tableau mis à jour.' : 'Tableau créé.' });
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
          <h2 className="text-lg font-700 text-[hsl(var(--foreground))]">
            {bracket ? 'Modifier le tableau' : 'Nouveau tableau'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <Field label="Compétition" required>
            <select value={form.competition_id} onChange={e => set('competition_id', e.target.value)} className={selectCls}>
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Catégorie" required hint="Sélectionnez d'abord une compétition pour filtrer les catégories.">
            {filteredCategories.length > 0 ? (
              <select value={form.category_name} onChange={e => set('category_name', e.target.value)} className={selectCls}>
                <option value="">— Sélectionner une catégorie —</option>
                {filteredCategories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
            ) : (
              <input value={form.category_name} onChange={e => set('category_name', e.target.value)} placeholder="ex: Senior -68kg" className={inputCls} />
            )}
          </Field>
          <Field label="Type de tableau">
            <select value={form.bracket_type} onChange={e => set('bracket_type', e.target.value as BracketType)} className={selectCls}>
              {BRACKET_TYPES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          </Field>
          <Field label="Nombre de participants">
            <input type="number" min="2" value={form.participants_count} onChange={e => set('participants_count', e.target.value)} placeholder="ex: 16" className={inputCls} />
          </Field>
          <Field label="Notes">
            <textarea rows={3} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Remarques ou instructions spéciales…" className={`${inputCls} resize-none`} />
          </Field>
          <AIMatchingPanel
            context={{
              mode: 'bracket',
              competitionName: competitions.find(c => c.id === form.competition_id)?.name,
              discipline: competitions.find(c => c.id === form.competition_id)?.comp_type,
              categoryName: form.category_name,
              bracketType: form.bracket_type,
            }}
          />
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[hsl(var(--border))]">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-600 text-gray-600 hover:bg-gray-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 flex items-center gap-2 disabled:opacity-60 transition-opacity">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Delete Confirm ───────────────────────────────────────────────────────────

function DeleteConfirm({ label, onConfirm, onCancel }: { label: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h3 className="text-base font-700 text-[hsl(var(--foreground))]">Confirmer la suppression</h3>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mt-0.5">Supprimer <span className="font-600 text-[hsl(var(--foreground))]">{label}</span> ? Cette action est irréversible.</p>
          </div>
        </div>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-600 text-gray-600 hover:bg-gray-50 transition-colors">Annuler</button>
          <button onClick={onConfirm} className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-colors">Supprimer</button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionAdminPage() {
  const supabase = createClient();
  const { profile, isSuperAdmin } = useAuth();
  const canWriteBrackets = canWriteBracketData(profile, isSuperAdmin);
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<Tab>('competitions');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState('');

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brackets, setBrackets] = useState<Bracket[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [compModal, setCompModal] = useState<{ open: boolean; item: Competition | null }>({ open: false, item: null });
  const [catModal, setCatModal] = useState<{ open: boolean; item: Category | null }>({ open: false, item: null });
  const [bracketModal, setBracketModal] = useState<{ open: boolean; item: Bracket | null }>({ open: false, item: null });
  const [deleteTarget, setDeleteTarget] = useState<{ table: string; id: string; label: string } | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [compsRes, catsRes, bracketsRes] = await Promise.all([
      supabase.from('competitions').select('*').order('date_start', { ascending: false }),
      supabase.from('competition_categories').select('*').order('created_at', { ascending: false }),
      supabase.from('competition_brackets').select('*').order('created_at', { ascending: false }),
    ]);
    if (compsRes.data) setCompetitions(compsRes.data as Competition[]);
    if (catsRes.data) setCategories(catsRes.data as Category[]);
    if (bracketsRes.data) setBrackets(bracketsRes.data as Bracket[]);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from(deleteTarget.table as any).delete().eq('id', deleteTarget.id);
    if (error) { addToast({ type: 'error', message: error.message }); }
    else { addToast({ type: 'success', message: 'Supprimé avec succès.' }); fetchAll(); }
    setDeleteTarget(null);
  };

  const handlePublish = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === 'publié' ? 'brouillon' : 'publié';
    const { error } = await supabase.from('competitions').update({ status: newStatus }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: newStatus === 'publié' ? 'Compétition publiée.' : 'Compétition dépubliée.' }); fetchAll(); }
  };

  // Filtered data
  const filteredComps = competitions.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = !filterStatus || c.status === filterStatus;
    const matchDisc = !filterDiscipline || c.comp_type === filterDiscipline;
    return matchSearch && matchStatus && matchDisc;
  });

  const filteredCats = categories.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase());
    const matchDisc = !filterDiscipline || c.discipline === filterDiscipline;
    return matchSearch && matchDisc;
  });

  const filteredBrackets = brackets.filter(b => {
    const matchSearch = !search || b.category_name.toLowerCase().includes(search.toLowerCase());
    return matchSearch;
  });

  const getCompName = (id: string) => competitions.find(c => c.id === id)?.name ?? '—';

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count: number }[] = [
    { key: 'competitions', label: 'Compétitions', icon: <Trophy className="w-4 h-4" />, count: competitions.length },
    { key: 'categories', label: 'Catégories', icon: <Tag className="w-4 h-4" />, count: categories.length },
    { key: 'brackets', label: 'Tableaux', icon: <GitBranch className="w-4 h-4" />, count: brackets.length },
  ].filter((tab) => tab.key !== 'brackets' || canWriteBrackets);

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-[hsl(var(--background))]">
        <TopBar />
        <div className="flex items-center justify-center h-[60vh]">
          <RefreshCw className="w-8 h-8 animate-spin text-[hsl(var(--primary))]" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-white border-b border-[hsl(var(--border))]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-lg gradient-orange flex items-center justify-center shrink-0">
                  <Trophy className="w-4 h-4 text-white" />
                </div>
                <h1 className="text-lg sm:text-xl font-700 text-[hsl(var(--foreground))]">Panel Admin — Compétitions</h1>
              </div>
              <p className="text-xs sm:text-sm text-[hsl(var(--muted-foreground))]">Créez, modifiez et publiez compétitions, catégories et tableaux sans édition de code.</p>
            </div>
            <button
              onClick={() => {
                if (activeTab === 'competitions') setCompModal({ open: true, item: null });
                else if (activeTab === 'categories') setCatModal({ open: true, item: null });
                else setBracketModal({ open: true, item: null });
              }}
              className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 shadow-sm hover:opacity-90 transition-opacity shrink-0 w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span className="sm:hidden">{activeTab === 'competitions' ? 'Nouvelle compétition' : activeTab === 'categories' ? 'Nouvelle catégorie' : 'Nouveau tableau'}</span>
              <span className="hidden sm:inline">{activeTab === 'competitions' ? 'Nouvelle compétition' : activeTab === 'categories' ? 'Nouvelle catégorie' : 'Nouveau tableau'}</span>
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 mt-4 sm:mt-5">
            {[
              { label: 'Compétitions', value: competitions.length, sub: `${competitions.filter(c => c.status === 'publié').length} publiées`, color: 'text-[hsl(var(--primary))]', bg: 'bg-[hsl(var(--primary))/8]' },
              { label: 'Catégories', value: categories.length, sub: `${categories.filter(c => c.is_active).length} actives`, color: 'text-blue-600', bg: 'bg-blue-50' },
              { label: 'Tableaux', value: brackets.length, sub: `${brackets.filter(b => b.is_generated).length} générés`, color: 'text-purple-600', bg: 'bg-purple-50' },
            ].map(k => (
              <div key={k.label} className={`${k.bg} rounded-xl px-3 sm:px-4 py-2.5 sm:py-3`}>
                <p className={`text-xl sm:text-2xl font-700 ${k.color}`}>{k.value}</p>
                <p className="text-xs font-600 text-[hsl(var(--foreground))] mt-0.5">{k.label}</p>
                <p className="text-[10px] sm:text-xs text-[hsl(var(--muted-foreground))] hidden sm:block">{k.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 space-y-3 sm:space-y-4">
        <div className="flex flex-col gap-3">
          {/* Tabs — scrollable on mobile */}
          <div className="flex gap-1 bg-gray-100 rounded-xl p-1 overflow-x-auto shrink-0 no-scrollbar">
            {tabs.map(t => (
              <button
                key={t.key}
                onClick={() => { setActiveTab(t.key); setSearch(''); setFilterStatus(''); setFilterDiscipline(''); }}
                className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-600 transition-all whitespace-nowrap ${activeTab === t.key ? 'bg-white text-[hsl(var(--foreground))] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
              >
                {t.icon}
                {t.label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === t.key ? 'bg-[hsl(var(--primary))/15] text-[hsl(var(--primary))]' : 'bg-gray-200 text-gray-500'}`}>{t.count}</span>
              </button>
            ))}
          </div>

          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row gap-2 flex-wrap">
            <div className="relative flex-1 min-w-0 sm:min-w-[180px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher…"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              {activeTab === 'competitions' && (
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="flex-1 sm:flex-none px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all min-w-[120px]">
                  <option value="">Tous statuts</option>
                  {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              )}
              {activeTab !== 'brackets' && (
                <select value={filterDiscipline} onChange={e => setFilterDiscipline(e.target.value)} className="flex-1 sm:flex-none px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-gray-600 focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all min-w-[140px]">
                  <option value="">Toutes disciplines</option>
                  {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              )}
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw className="w-7 h-7 animate-spin text-[hsl(var(--primary))]" />
          </div>
        ) : (
          <>
            {/* ── Competitions Tab ── */}
            {activeTab === 'competitions' && (
              <div className="space-y-3">
                {filteredComps.length === 0 ? (
                  <div className="text-center py-16 bg-white rounded-2xl border border-[hsl(var(--border))]">
                    <Trophy className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                    <p className="text-sm font-600 text-gray-500">Aucune compétition trouvée</p>
                    <p className="text-xs text-gray-400 mt-1">Créez votre première compétition avec le bouton ci-dessus.</p>
                  </div>
                ) : filteredComps.map(comp => (
                  <div key={comp.id} className="bg-white rounded-2xl border border-[hsl(var(--border))] p-4 sm:p-5 hover:shadow-sm transition-shadow">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <h3 className="text-sm sm:text-base font-700 text-[hsl(var(--foreground))] truncate">{comp.name}</h3>
                          <StatusBadge status={comp.status ?? 'brouillon'} />
                          <DisciplineBadge discipline={comp.comp_type} />
                        </div>
                        <div className="flex flex-wrap gap-x-3 sm:gap-x-4 gap-y-1 text-xs text-[hsl(var(--muted-foreground))]">
                          <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{comp.date_start?.slice(0, 10)} → {comp.date_end?.slice(0, 10)}</span>
                          {comp.location && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{comp.location}</span>}
                          {comp.max_participants && <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" />{comp.max_participants} max</span>}
                          <span className="flex items-center gap-1"><Tag className="w-3.5 h-3.5" />{categories.filter(c => c.competition_id === comp.id).length} catégorie(s)</span>
                        </div>
                        {comp.description && <p className="text-xs text-gray-500 mt-2 line-clamp-2">{comp.description}</p>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                        <button
                          onClick={() => handlePublish(comp.id, comp.status ?? 'brouillon')}
                          title={comp.status === 'publié' ? 'Dépublier' : 'Publier'}
                          className={`p-2 rounded-lg transition-colors ${comp.status === 'publié' ? 'bg-green-50 text-green-600 hover:bg-green-100' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}
                        >
                          {comp.status === 'publié' ? <Globe className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                        <button onClick={() => setCompModal({ open: true, item: comp })} className="p-2 rounded-lg bg-gray-50 text-gray-500 hover:bg-blue-50 hover:text-blue-600 transition-colors">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => setDeleteTarget({ table: 'competitions', id: comp.id, label: comp.name })} className="p-2 rounded-lg bg-gray-50 text-gray-500 hover:bg-red-50 hover:text-red-600 transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── Categories Tab ── */}
            {activeTab === 'categories' && (
              <div className="bg-white rounded-2xl border border-[hsl(var(--border))] overflow-hidden">
                {filteredCats.length === 0 ? (
                  <div className="text-center py-16">
                    <Tag className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                    <p className="text-sm font-600 text-gray-500">Aucune catégorie trouvée</p>
                    <p className="text-xs text-gray-400 mt-1">Ajoutez des catégories à vos compétitions.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-0">
                    <table className="w-full text-sm min-w-[480px]">
                      <thead>
                        <tr className="border-b border-[hsl(var(--border))] bg-gray-50">
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide">Catégorie</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide hidden sm:table-cell">Compétition</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide hidden md:table-cell">Discipline</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide hidden lg:table-cell">Format</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide hidden md:table-cell">Frais</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide">Statut</th>
                          <th className="text-right px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[hsl(var(--border))]">
                        {filteredCats.map(cat => (
                          <tr key={cat.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-600 text-[hsl(var(--foreground))] text-sm">{cat.name}</div>
                              <div className="text-xs text-gray-400">{cat.gender} · {cat.age_group}{cat.weight_class ? ` · ${cat.weight_class}` : ''}</div>
                            </td>
                            <td className="px-4 py-3 hidden sm:table-cell">
                              <span className="text-xs text-gray-600 truncate max-w-[160px] block">{getCompName(cat.competition_id)}</span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              <DisciplineBadge discipline={cat.discipline ?? 'Kyorugi'} />
                            </td>
                            <td className="px-4 py-3 hidden lg:table-cell">
                              <span className="text-xs text-gray-500">{BRACKET_TYPES.find(b => b.value === cat.bracket_format)?.label ?? cat.bracket_format ?? '—'}</span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              <span className="text-xs text-gray-600">{cat.entry_fee ? `${cat.entry_fee.toLocaleString()} FCFA` : '—'}</span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${cat.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                {cat.is_active ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                                <span className="hidden sm:inline">{cat.is_active ? 'Active' : 'Inactive'}</span>
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <button onClick={() => setCatModal({ open: true, item: cat })} className="p-1.5 rounded-lg hover:bg-blue-50 text-gray-400 hover:text-blue-600 transition-colors">
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => setDeleteTarget({ table: 'competition_categories', id: cat.id, label: cat.name })} className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Brackets Tab ── */}
            {activeTab === 'brackets' && canWriteBrackets && (
              <div className="bg-white rounded-2xl border border-[hsl(var(--border))] overflow-hidden">
                {filteredBrackets.length === 0 ? (
                  <div className="text-center py-16">
                    <GitBranch className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                    <p className="text-sm font-600 text-gray-500">Aucun tableau trouvé</p>
                    <p className="text-xs text-gray-400 mt-1">Créez des tableaux pour vos catégories de compétition.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[420px]">
                      <thead>
                        <tr className="border-b border-[hsl(var(--border))] bg-gray-50">
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide">Catégorie</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide hidden sm:table-cell">Compétition</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide hidden md:table-cell">Type</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide hidden md:table-cell">Participants</th>
                          <th className="text-left px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide">Généré</th>
                          <th className="text-right px-4 py-3 text-xs font-700 text-gray-500 uppercase tracking-wide">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[hsl(var(--border))]">
                        {filteredBrackets.map(b => (
                          <tr key={b.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-600 text-[hsl(var(--foreground))] text-sm">{b.category_name}</div>
                              {b.notes && <div className="text-xs text-gray-400 truncate max-w-[140px] sm:max-w-[160px]">{b.notes}</div>}
                            </td>
                            <td className="px-4 py-3 hidden sm:table-cell">
                              <span className="text-xs text-gray-600 truncate max-w-[160px] block">{getCompName(b.competition_id)}</span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-600">
                                {BRACKET_TYPES.find(bt => bt.value === b.bracket_type)?.label ?? b.bracket_type}
                              </span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              <span className="text-xs text-gray-600 flex items-center gap-1"><Users className="w-3.5 h-3.5" />{b.participants_count}</span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${b.is_generated ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                {b.is_generated ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                                <span className="hidden sm:inline">{b.is_generated ? 'Oui' : 'Non'}</span>
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <button onClick={() => setBracketModal({ open: true, item: b })} className="p-1.5 rounded-lg hover:bg-blue-50 text-gray-400 hover:text-blue-600 transition-colors">
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => setDeleteTarget({ table: 'competition_brackets', id: b.id, label: b.category_name })} className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Modals */}
      {compModal.open && (
        <CompetitionModal comp={compModal.item} onClose={() => setCompModal({ open: false, item: null })} onSaved={fetchAll} />
      )}
      {catModal.open && (
        <CategoryModal cat={catModal.item} competitions={competitions} onClose={() => setCatModal({ open: false, item: null })} onSaved={fetchAll} />
      )}
      {bracketModal.open && (
        <BracketModal bracket={bracketModal.item} competitions={competitions} categories={categories} onClose={() => setBracketModal({ open: false, item: null })} onSaved={fetchAll} />
      )}
      {deleteTarget && (
        <DeleteConfirm label={deleteTarget.label} onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} />
      )}
    </div>
  );
}
