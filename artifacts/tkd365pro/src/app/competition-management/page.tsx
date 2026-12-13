'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';

import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Plus, Edit2, Trash2, X, Save, Search, Calendar, MapPin, Users, Swords, Star, Layers, Settings, RefreshCw, CheckCircle2, Clock, Tag, LayoutGrid,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'brouillon' | 'publié' | 'archivé';
type ActiveTab = 'competitions' | 'categories' | 'tatamis';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  status: string;
  max_participants: number | null;
  registration_deadline: string | null;
  description: string | null;
  level: string | null;
  organizer: string | null;
  created_at: string;
}

interface Category {
  id: string;
  competition_id: string;
  name: string;
  gender: string | null;
  age_group: string | null;
  weight_min: number | null;
  weight_max: number | null;
  bracket_type: string | null;
  max_participants: number | null;
  is_active: boolean | null;
}

interface Tatami {
  id: string;
  competition_id: string;
  tatami_number: number;
  label: string | null;
  discipline: string | null;
  capacity: number | null;
  is_active: boolean;
  notes: string | null;
}

interface CompForm {
  name: string;
  comp_type: Discipline;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  location: string;
  city: string;
  level: string;
  organizer: string;
  max_participants: string;
  status: CompStatus;
  description: string;
}

interface CategoryForm {
  competition_id: string;
  name: string;
  gender: string;
  age_group: string;
  weight_min: string;
  weight_max: string;
  bracket_type: string;
  max_participants: string;
  is_active: boolean;
}

interface TatamiForm {
  competition_id: string;
  tatami_number: string;
  label: string;
  discipline: string;
  capacity: string;
  is_active: boolean;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];
const STATUSES: { value: CompStatus; label: string; color: string }[] = [
  { value: 'brouillon', label: 'Brouillon', color: 'bg-amber-100 text-amber-700' },
  { value: 'publié', label: 'Publié', color: 'bg-green-100 text-green-700' },
  { value: 'archivé', label: 'Archivé', color: 'bg-gray-100 text-gray-500' },
];
const LEVELS = ['National', 'Régional', 'Local', 'International', 'Interclubs'];
const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Tous âges'];
const GENDERS = ['Masculin', 'Féminin', 'Mixte'];
const BRACKET_TYPES = [
  { value: 'single_elimination', label: 'Élimination directe' },
  { value: 'double_elimination', label: 'Double élimination' },
  { value: 'round_robin', label: 'Round Robin' },
  { value: 'pool_play', label: 'Poules' },
  { value: 'repechage', label: 'Repêchage' },
];

const DISC_COLORS: Record<string, string> = {
  Kyorugi: 'bg-orange-50 text-orange-700 border-orange-200',
  Poomsae: 'bg-blue-50 text-blue-700 border-blue-200',
  Casse: 'bg-purple-50 text-purple-700 border-purple-200',
};
const DISC_ICONS: Record<string, React.ReactNode> = {
  Kyorugi: <Swords className="w-3.5 h-3.5" />,
  Poomsae: <Star className="w-3.5 h-3.5" />,
  Casse: <Layers className="w-3.5 h-3.5" />,
};

const defaultCompForm: CompForm = {
  name: '', comp_type: 'Kyorugi', date_start: '', date_end: '',
  registration_deadline: '', location: '', city: '', level: 'National',
  organizer: '', max_participants: '', status: 'brouillon', description: '',
};
const defaultCategoryForm: CategoryForm = {
  competition_id: '', name: '', gender: 'Masculin', age_group: 'Senior',
  weight_min: '', weight_max: '', bracket_type: 'single_elimination',
  max_participants: '', is_active: true,
};
const defaultTatamiForm: TatamiForm = {
  competition_id: '', tatami_number: '', label: '', discipline: 'Kyorugi',
  capacity: '', is_active: true, notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-500 transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;

function Field({ label, required, children, hint }: { label: string; required?: boolean; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-[hsl(var(--foreground))]">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && <p className="text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUSES.find(x => x.value === status) ?? STATUSES[0];
  return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${s.color}`}>{s.label}</span>;
}

function DisciplineBadge({ discipline }: { discipline: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${DISC_COLORS[discipline] ?? 'bg-gray-50 text-gray-600 border-gray-200'}`}>
      {DISC_ICONS[discipline]}
      {discipline}
    </span>
  );
}

// ─── Competition Modal ────────────────────────────────────────────────────────

function CompetitionModal({ comp, onClose, onSaved }: { comp: Competition | null; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient();
  const { addToast } = useToast();
  const [form, setForm] = useState<CompForm>(comp ? {
    name: comp.name,
    comp_type: (comp.comp_type as Discipline) ?? 'Kyorugi',
    date_start: comp.date_start?.slice(0, 10) ?? '',
    date_end: comp.date_end?.slice(0, 10) ?? '',
    registration_deadline: comp.registration_deadline?.slice(0, 10) ?? '',
    location: comp.location ?? '',
    city: comp.city ?? '',
    level: comp.level ?? 'National',
    organizer: comp.organizer ?? '',
    max_participants: comp.max_participants?.toString() ?? '',
    status: (comp.status as CompStatus) ?? 'brouillon',
    description: comp.description ?? '',
  } : defaultCompForm);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof CompForm, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim() || !form.date_start || !form.date_end) {
      addToast({ type: 'error', message: 'Nom, date de début et date de fin sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      comp_type: form.comp_type,
      date_start: form.date_start,
      date_end: form.date_end,
      registration_deadline: form.registration_deadline || null,
      location: form.location.trim() || null,
      city: form.city.trim() || null,
      level: form.level || null,
      organizer: form.organizer.trim() || null,
      max_participants: form.max_participants ? parseInt(form.max_participants) : null,
      status: form.status,
      description: form.description.trim() || null,
    };
    const { error } = comp
      ? await supabase.from('competitions').update(payload).eq('id', comp.id)
      : await supabase.from('competitions').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: comp ? 'Compétition mise à jour.' : 'Compétition créée.' });
    onSaved(); onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
          <h2 className="text-lg font-bold text-[hsl(var(--foreground))]">
            {comp ? 'Modifier la compétition' : 'Nouvelle compétition'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Discipline selector */}
          <div className="flex gap-2">
            {DISCIPLINES.map(d => (
              <button
                key={d}
                onClick={() => set('comp_type', d)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all ${form.comp_type === d ? `border-current ${DISC_COLORS[d]}` : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:border-gray-300'}`}
              >
                {DISC_ICONS[d]}{d}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Field label="Nom de la compétition" required>
                <input className={inputCls} value={form.name} onChange={e => set('name', e.target.value)} placeholder="Ex: Championnat National Kyorugi 2026" />
              </Field>
            </div>
            <Field label="Date de début" required>
              <input type="date" className={inputCls} value={form.date_start} onChange={e => set('date_start', e.target.value)} />
            </Field>
            <Field label="Date de fin" required>
              <input type="date" className={inputCls} value={form.date_end} onChange={e => set('date_end', e.target.value)} />
            </Field>
            <Field label="Clôture des inscriptions">
              <input type="date" className={inputCls} value={form.registration_deadline} onChange={e => set('registration_deadline', e.target.value)} />
            </Field>
            <Field label="Niveau">
              <select className={selectCls} value={form.level} onChange={e => set('level', e.target.value)}>
                {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </Field>
            <Field label="Lieu / Salle">
              <input className={inputCls} value={form.location} onChange={e => set('location', e.target.value)} placeholder="Ex: Palais des Sports" />
            </Field>
            <Field label="Ville">
              <input className={inputCls} value={form.city} onChange={e => set('city', e.target.value)} placeholder="Ex: Paris" />
            </Field>
            <Field label="Organisateur">
              <input className={inputCls} value={form.organizer} onChange={e => set('organizer', e.target.value)} placeholder="Ex: Fédération Française de Taekwondo" />
            </Field>
            <Field label="Participants max" hint="Limite globale de participants">
              <input type="number" min="1" className={inputCls} value={form.max_participants} onChange={e => set('max_participants', e.target.value)} placeholder="Ex: 500" />
            </Field>
            <Field label="Statut">
              <select className={selectCls} value={form.status} onChange={e => set('status', e.target.value as CompStatus)}>
                {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description">
                <textarea rows={3} className={inputCls} value={form.description} onChange={e => set('description', e.target.value)} placeholder="Informations complémentaires sur la compétition..." />
              </Field>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[hsl(var(--border))]">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--muted-foreground))] hover:bg-gray-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {comp ? 'Enregistrer' : 'Créer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Category Modal ───────────────────────────────────────────────────────────

function CategoryModal({ cat, competitions, onClose, onSaved }: {
  cat: Category | null;
  competitions: Competition[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = createClient();
  const { addToast } = useToast();
  const [form, setForm] = useState<CategoryForm>(cat ? {
    competition_id: cat.competition_id,
    name: cat.name,
    gender: cat.gender ?? 'Masculin',
    age_group: cat.age_group ?? 'Senior',
    weight_min: cat.weight_min?.toString() ?? '',
    weight_max: cat.weight_max?.toString() ?? '',
    bracket_type: cat.bracket_type ?? 'single_elimination',
    max_participants: cat.max_participants?.toString() ?? '',
    is_active: cat.is_active ?? true,
  } : defaultCategoryForm);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof CategoryForm, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.competition_id || !form.name.trim()) {
      addToast({ type: 'error', message: 'Compétition et nom de catégorie sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      competition_id: form.competition_id,
      name: form.name.trim(),
      gender: form.gender || null,
      age_group: form.age_group || null,
      weight_min: form.weight_min ? parseFloat(form.weight_min) : null,
      weight_max: form.weight_max ? parseFloat(form.weight_max) : null,
      bracket_type: form.bracket_type || null,
      max_participants: form.max_participants ? parseInt(form.max_participants) : null,
      is_active: form.is_active,
    };
    const { error } = cat
      ? await supabase.from('competition_categories').update(payload).eq('id', cat.id)
      : await supabase.from('competition_categories').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: cat ? 'Catégorie mise à jour.' : 'Catégorie créée.' });
    onSaved(); onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
          <h2 className="text-lg font-bold text-[hsl(var(--foreground))]">{cat ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <Field label="Compétition" required>
            <select className={selectCls} value={form.competition_id} onChange={e => set('competition_id', e.target.value)}>
              <option value="">— Sélectionner —</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Nom de la catégorie" required>
            <input className={inputCls} value={form.name} onChange={e => set('name', e.target.value)} placeholder="Ex: -58kg Senior Masculin" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Genre">
              <select className={selectCls} value={form.gender} onChange={e => set('gender', e.target.value)}>
                {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </Field>
            <Field label="Groupe d'âge">
              <select className={selectCls} value={form.age_group} onChange={e => set('age_group', e.target.value)}>
                {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </Field>
            <Field label="Poids min (kg)">
              <input type="number" step="0.1" className={inputCls} value={form.weight_min} onChange={e => set('weight_min', e.target.value)} placeholder="Ex: 54" />
            </Field>
            <Field label="Poids max (kg)">
              <input type="number" step="0.1" className={inputCls} value={form.weight_max} onChange={e => set('weight_max', e.target.value)} placeholder="Ex: 58" />
            </Field>
            <Field label="Format de tableau">
              <select className={selectCls} value={form.bracket_type} onChange={e => set('bracket_type', e.target.value)}>
                {BRACKET_TYPES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
              </select>
            </Field>
            <Field label="Participants max">
              <input type="number" min="1" className={inputCls} value={form.max_participants} onChange={e => set('max_participants', e.target.value)} placeholder="Ex: 32" />
            </Field>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 border border-[hsl(var(--border))]">
            <input type="checkbox" id="cat-active" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} className="w-4 h-4 accent-primary-500" />
            <label htmlFor="cat-active" className="text-sm font-semibold text-[hsl(var(--foreground))] cursor-pointer">Catégorie active</label>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[hsl(var(--border))]">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--muted-foreground))] hover:bg-gray-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {cat ? 'Enregistrer' : 'Créer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Tatami Modal ─────────────────────────────────────────────────────────────

function TatamiModal({ tatami, competitions, onClose, onSaved }: {
  tatami: Tatami | null;
  competitions: Competition[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = createClient();
  const { addToast } = useToast();
  const [form, setForm] = useState<TatamiForm>(tatami ? {
    competition_id: tatami.competition_id,
    tatami_number: tatami.tatami_number.toString(),
    label: tatami.label ?? '',
    discipline: tatami.discipline ?? 'Kyorugi',
    capacity: tatami.capacity?.toString() ?? '',
    is_active: tatami.is_active,
    notes: tatami.notes ?? '',
  } : defaultTatamiForm);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof TatamiForm, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.competition_id || !form.tatami_number) {
      addToast({ type: 'error', message: 'Compétition et numéro de tatami sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      competition_id: form.competition_id,
      tatami_number: parseInt(form.tatami_number),
      label: form.label.trim() || null,
      discipline: form.discipline || null,
      capacity: form.capacity ? parseInt(form.capacity) : null,
      is_active: form.is_active,
      notes: form.notes.trim() || null,
    };
    const { error } = tatami
      ? await supabase.from('competition_tatamis').update(payload).eq('id', tatami.id)
      : await supabase.from('competition_tatamis').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: tatami ? 'Tatami mis à jour.' : 'Tatami créé.' });
    onSaved(); onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
          <h2 className="text-lg font-bold text-[hsl(var(--foreground))]">{tatami ? 'Modifier le tatami' : 'Nouveau tatami'}</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <Field label="Compétition" required>
            <select className={selectCls} value={form.competition_id} onChange={e => set('competition_id', e.target.value)}>
              <option value="">— Sélectionner —</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Numéro de tatami" required>
              <input type="number" min="1" className={inputCls} value={form.tatami_number} onChange={e => set('tatami_number', e.target.value)} placeholder="Ex: 1" />
            </Field>
            <Field label="Libellé">
              <input className={inputCls} value={form.label} onChange={e => set('label', e.target.value)} placeholder="Ex: Tatami A" />
            </Field>
            <Field label="Discipline">
              <select className={selectCls} value={form.discipline} onChange={e => set('discipline', e.target.value)}>
                {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
            <Field label="Capacité (spectateurs)">
              <input type="number" min="0" className={inputCls} value={form.capacity} onChange={e => set('capacity', e.target.value)} placeholder="Ex: 200" />
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={2} className={inputCls} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Informations supplémentaires..." />
          </Field>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 border border-[hsl(var(--border))]">
            <input type="checkbox" id="tatami-active" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} className="w-4 h-4 accent-primary-500" />
            <label htmlFor="tatami-active" className="text-sm font-semibold text-[hsl(var(--foreground))] cursor-pointer">Tatami actif</label>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[hsl(var(--border))]">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--muted-foreground))] hover:bg-gray-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {tatami ? 'Enregistrer' : 'Créer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionManagementPage() {
  const supabase = createClient();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('competitions');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tatamis, setTatamis] = useState<Tatami[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterDisc, setFilterDisc] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterComp, setFilterComp] = useState<string>('');

  // Modals
  const [compModal, setCompModal] = useState<{ open: boolean; comp: Competition | null }>({ open: false, comp: null });
  const [catModal, setCatModal] = useState<{ open: boolean; cat: Category | null }>({ open: false, cat: null });
  const [tatamiModal, setTatamiModal] = useState<{ open: boolean; tatami: Tatami | null }>({ open: false, tatami: null });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [compRes, catRes, tatRes] = await Promise.all([
      supabase.from('competitions').select('*').order('date_start', { ascending: false }),
      supabase.from('competition_categories').select('*').order('name'),
      supabase.from('competition_tatamis').select('*').order('tatami_number'),
    ]);
    if (compRes.data) setCompetitions(compRes.data as Competition[]);
    if (catRes.data) setCategories(catRes.data as Category[]);
    if (tatRes.data) setTatamis(tatRes.data as Tatami[]);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const deleteComp = async (id: string) => {
    if (!confirm('Supprimer cette compétition ? Cette action est irréversible.')) return;
    const { error } = await supabase.from('competitions').delete().eq('id', id);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Compétition supprimée.' });
    fetchAll();
  };

  const deleteCat = async (id: string) => {
    if (!confirm('Supprimer cette catégorie ?')) return;
    const { error } = await supabase.from('competition_categories').delete().eq('id', id);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Catégorie supprimée.' });
    fetchAll();
  };

  const deleteTatami = async (id: string) => {
    if (!confirm('Supprimer ce tatami ?')) return;
    const { error } = await supabase.from('competition_tatamis').delete().eq('id', id);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Tatami supprimé.' });
    fetchAll();
  };

  // Filtered data
  const filteredComps = competitions.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.city ?? '').toLowerCase().includes(search.toLowerCase());
    const matchDisc = !filterDisc || c.comp_type === filterDisc;
    const matchStatus = !filterStatus || c.status === filterStatus;
    return matchSearch && matchDisc && matchStatus;
  });

  const filteredCats = categories.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase());
    const matchComp = !filterComp || c.competition_id === filterComp;
    return matchSearch && matchComp;
  });

  const filteredTatamis = tatamis.filter(t => {
    const matchSearch = !search || (t.label ?? '').toLowerCase().includes(search.toLowerCase()) || t.tatami_number.toString().includes(search);
    const matchComp = !filterComp || t.competition_id === filterComp;
    const matchDisc = !filterDisc || t.discipline === filterDisc;
    return matchSearch && matchComp && matchDisc;
  });

  // Stats
  const totalActive = competitions.filter(c => c.status === 'publié').length;
  const totalCats = categories.length;
  const totalTatamis = tatamis.filter(t => t.is_active).length;

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; count: number }[] = [
    { key: 'competitions', label: 'Compétitions', icon: <Trophy className="w-4 h-4" />, count: competitions.length },
    { key: 'categories', label: 'Catégories', icon: <Tag className="w-4 h-4" />, count: categories.length },
    { key: 'tatamis', label: 'Tatamis', icon: <LayoutGrid className="w-4 h-4" />, count: tatamis.length },
  ];

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
              <Settings className="w-6 h-6 text-primary-500" />
              Gestion des Compétitions
            </h1>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
              Configurez et gérez vos compétitions Kyorugi, Poomsae et Casse
            </p>
          </div>
          <button
            onClick={() => {
              if (activeTab === 'competitions') setCompModal({ open: true, comp: null });
              else if (activeTab === 'categories') setCatModal({ open: true, cat: null });
              else setTatamiModal({ open: true, tatami: null });
            }}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-sm font-semibold transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            {activeTab === 'competitions' ? 'Nouvelle compétition' : activeTab === 'categories' ? 'Nouvelle catégorie' : 'Nouveau tatami'}
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total compétitions', value: competitions.length, icon: <Trophy className="w-5 h-5 text-primary-500" />, bg: 'bg-primary-50' },
            { label: 'Publiées', value: totalActive, icon: <CheckCircle2 className="w-5 h-5 text-green-500" />, bg: 'bg-green-50' },
            { label: 'Catégories', value: totalCats, icon: <Tag className="w-5 h-5 text-blue-500" />, bg: 'bg-blue-50' },
            { label: 'Tatamis actifs', value: totalTatamis, icon: <LayoutGrid className="w-5 h-5 text-purple-500" />, bg: 'bg-purple-50' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-[hsl(var(--border))] p-4 flex items-center gap-3">
              <div className={`p-2.5 rounded-xl ${kpi.bg}`}>{kpi.icon}</div>
              <div>
                <p className="text-2xl font-bold text-[hsl(var(--foreground))]">{kpi.value}</p>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-gray-100 rounded-xl mb-6 w-fit">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => { setActiveTab(tab.key); setSearch(''); setFilterDisc(''); setFilterStatus(''); setFilterComp(''); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === tab.key ? 'bg-white text-[hsl(var(--foreground))] shadow-sm' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'}`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-gray-200 text-xs font-bold text-gray-600">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 mb-6">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
            <input
              className={`${inputCls} pl-9`}
              placeholder="Rechercher..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          {(activeTab === 'competitions' || activeTab === 'tatamis') && (
            <select className={`${selectCls} w-auto min-w-[140px]`} value={filterDisc} onChange={e => setFilterDisc(e.target.value)}>
              <option value="">Toutes disciplines</option>
              {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
          {activeTab === 'competitions' && (
            <select className={`${selectCls} w-auto min-w-[140px]`} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">Tous statuts</option>
              {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          )}
          {(activeTab === 'categories' || activeTab === 'tatamis') && (
            <select className={`${selectCls} w-auto min-w-[180px]`} value={filterComp} onChange={e => setFilterComp(e.target.value)}>
              <option value="">Toutes compétitions</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <button onClick={fetchAll} className="p-2.5 rounded-xl border border-[hsl(var(--border))] hover:bg-gray-50 transition-colors" title="Actualiser">
            <RefreshCw className={`w-4 h-4 text-[hsl(var(--muted-foreground))] ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* ── Competitions Tab ── */}
        {activeTab === 'competitions' && (
          <div className="space-y-3">
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <RefreshCw className="w-6 h-6 animate-spin text-primary-500" />
              </div>
            ) : filteredComps.length === 0 ? (
              <div className="text-center py-20 text-[hsl(var(--muted-foreground))]">
                <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="font-semibold">Aucune compétition trouvée</p>
                <p className="text-sm mt-1">Créez votre première compétition en cliquant sur &quot;Nouvelle compétition&quot;</p>
              </div>
            ) : filteredComps.map(comp => (
              <div key={comp.id} className="bg-white rounded-2xl border border-[hsl(var(--border))] p-5 hover:shadow-md transition-shadow">
                <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <h3 className="text-base font-bold text-[hsl(var(--foreground))] truncate">{comp.name}</h3>
                      <DisciplineBadge discipline={comp.comp_type} />
                      <StatusBadge status={comp.status} />
                      {comp.level && <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-xs font-semibold">{comp.level}</span>}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[hsl(var(--muted-foreground))]">
                      {(comp.date_start || comp.date_end) && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {comp.date_start ? new Date(comp.date_start).toLocaleDateString('fr-FR') : '—'}
                          {comp.date_end && ` → ${new Date(comp.date_end).toLocaleDateString('fr-FR')}`}
                        </span>
                      )}
                      {(comp.location || comp.city) && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {[comp.location, comp.city].filter(Boolean).join(', ')}
                        </span>
                      )}
                      {comp.max_participants && (
                        <span className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {comp.max_participants} participants max
                        </span>
                      )}
                      {comp.registration_deadline && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Clôture: {new Date(comp.registration_deadline).toLocaleDateString('fr-FR')}
                        </span>
                      )}
                    </div>
                    {comp.description && (
                      <p className="text-sm text-[hsl(var(--muted-foreground))] mt-2 line-clamp-2">{comp.description}</p>
                    )}
                    {/* Category & Tatami counts */}
                    <div className="flex gap-3 mt-3">
                      <span className="text-xs text-[hsl(var(--muted-foreground))] flex items-center gap-1">
                        <Tag className="w-3 h-3" />
                        {categories.filter(c => c.competition_id === comp.id).length} catégorie(s)
                      </span>
                      <span className="text-xs text-[hsl(var(--muted-foreground))] flex items-center gap-1">
                        <LayoutGrid className="w-3 h-3" />
                        {tatamis.filter(t => t.competition_id === comp.id).length} tatami(s)
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => setCompModal({ open: true, comp })}
                      className="p-2 rounded-lg hover:bg-primary-50 hover:text-primary-600 text-[hsl(var(--muted-foreground))] transition-colors"
                      title="Modifier"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteComp(comp.id)}
                      className="p-2 rounded-lg hover:bg-red-50 hover:text-red-600 text-[hsl(var(--muted-foreground))] transition-colors"
                      title="Supprimer"
                    >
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
          <div className="space-y-3">
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <RefreshCw className="w-6 h-6 animate-spin text-primary-500" />
              </div>
            ) : filteredCats.length === 0 ? (
              <div className="text-center py-20 text-[hsl(var(--muted-foreground))]">
                <Tag className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="font-semibold">Aucune catégorie trouvée</p>
                <p className="text-sm mt-1">Ajoutez des catégories à vos compétitions</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-[hsl(var(--border))] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))] bg-gray-50">
                        <th className="text-left px-4 py-3 font-semibold text-[hsl(var(--muted-foreground))]">Catégorie</th>
                        <th className="text-left px-4 py-3 font-semibold text-[hsl(var(--muted-foreground))] hidden sm:table-cell">Compétition</th>
                        <th className="text-left px-4 py-3 font-semibold text-[hsl(var(--muted-foreground))] hidden md:table-cell">Genre / Âge</th>
                        <th className="text-left px-4 py-3 font-semibold text-[hsl(var(--muted-foreground))] hidden lg:table-cell">Poids</th>
                        <th className="text-left px-4 py-3 font-semibold text-[hsl(var(--muted-foreground))] hidden md:table-cell">Format</th>
                        <th className="text-left px-4 py-3 font-semibold text-[hsl(var(--muted-foreground))]">Max</th>
                        <th className="text-left px-4 py-3 font-semibold text-[hsl(var(--muted-foreground))]">Statut</th>
                        <th className="px-4 py-3"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border))]">
                      {filteredCats.map(cat => {
                        const comp = competitions.find(c => c.id === cat.competition_id);
                        const bracketLabel = BRACKET_TYPES.find(b => b.value === cat.bracket_type)?.label ?? cat.bracket_type;
                        return (
                          <tr key={cat.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3 font-semibold text-[hsl(var(--foreground))]">{cat.name}</td>
                            <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] hidden sm:table-cell">
                              {comp ? <span className="truncate max-w-[160px] block">{comp.name}</span> : <span className="text-gray-400">—</span>}
                            </td>
                            <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] hidden md:table-cell">
                              {[cat.gender, cat.age_group].filter(Boolean).join(' · ')}
                            </td>
                            <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] hidden lg:table-cell">
                              {cat.weight_min || cat.weight_max ? `${cat.weight_min ?? '—'} – ${cat.weight_max ?? '—'} kg` : '—'}
                            </td>
                            <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] hidden md:table-cell">{bracketLabel ?? '—'}</td>
                            <td className="px-4 py-3 text-[hsl(var(--muted-foreground))]">{cat.max_participants ?? '—'}</td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${cat.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                {cat.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1">
                                <button onClick={() => setCatModal({ open: true, cat })} className="p-1.5 rounded-lg hover:bg-primary-50 hover:text-primary-600 text-[hsl(var(--muted-foreground))] transition-colors"><Edit2 className="w-3.5 h-3.5" /></button>
                                <button onClick={() => deleteCat(cat.id)} className="p-1.5 rounded-lg hover:bg-red-50 hover:text-red-600 text-[hsl(var(--muted-foreground))] transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tatamis Tab ── */}
        {activeTab === 'tatamis' && (
          <div className="space-y-3">
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <RefreshCw className="w-6 h-6 animate-spin text-primary-500" />
              </div>
            ) : filteredTatamis.length === 0 ? (
              <div className="text-center py-20 text-[hsl(var(--muted-foreground))]">
                <LayoutGrid className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="font-semibold">Aucun tatami trouvé</p>
                <p className="text-sm mt-1">Configurez les tatamis pour vos compétitions</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTatamis.map(tatami => {
                  const comp = competitions.find(c => c.id === tatami.competition_id);
                  return (
                    <div key={tatami.id} className="bg-white rounded-2xl border border-[hsl(var(--border))] p-5 hover:shadow-md transition-shadow">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center">
                            <span className="text-lg font-bold text-primary-600">#{tatami.tatami_number}</span>
                          </div>
                          <div>
                            <p className="font-bold text-[hsl(var(--foreground))]">{tatami.label ?? `Tatami ${tatami.tatami_number}`}</p>
                            {tatami.discipline && <DisciplineBadge discipline={tatami.discipline} />}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => setTatamiModal({ open: true, tatami })} className="p-1.5 rounded-lg hover:bg-primary-50 hover:text-primary-600 text-[hsl(var(--muted-foreground))] transition-colors"><Edit2 className="w-3.5 h-3.5" /></button>
                          <button onClick={() => deleteTatami(tatami.id)} className="p-1.5 rounded-lg hover:bg-red-50 hover:text-red-600 text-[hsl(var(--muted-foreground))] transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </div>
                      <div className="space-y-1.5 text-sm text-[hsl(var(--muted-foreground))]">
                        {comp && (
                          <p className="flex items-center gap-1.5 truncate">
                            <Trophy className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{comp.name}</span>
                          </p>
                        )}
                        {tatami.capacity && (
                          <p className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5" />
                            {tatami.capacity} places
                          </p>
                        )}
                        {tatami.notes && <p className="text-xs italic line-clamp-2">{tatami.notes}</p>}
                      </div>
                      <div className="mt-3 pt-3 border-t border-[hsl(var(--border))]">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${tatami.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                          {tatami.is_active ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      {compModal.open && (
        <CompetitionModal
          comp={compModal.comp}
          onClose={() => setCompModal({ open: false, comp: null })}
          onSaved={fetchAll}
        />
      )}
      {catModal.open && (
        <CategoryModal
          cat={catModal.cat}
          competitions={competitions}
          onClose={() => setCatModal({ open: false, cat: null })}
          onSaved={fetchAll}
        />
      )}
      {tatamiModal.open && (
        <TatamiModal
          tatami={tatamiModal.tatami}
          competitions={competitions}
          onClose={() => setTatamiModal({ open: false, tatami: null })}
          onSaved={fetchAll}
        />
      )}
    </div>
  );
}
