'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Calendar, MapPin, Users, DollarSign, GitBranch, Plus, Save, Globe, Eye, EyeOff, ChevronDown, ChevronUp, CheckCircle2, AlertCircle, Swords, Star, Layers, Tag, Trash2, GripVertical, ArrowLeft, Send, Info, Shield } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';

import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type BracketFormat = 'Élimination directe' | 'Double élimination' | 'Round Robin' | 'Poules + Élimination' | 'Individuel classé';
type PublicationStatus = 'brouillon' | 'publié';

interface CategoryEntry {
  id: string;
  name: string;
  gender: 'M' | 'F' | 'Mixte';
  ageGroup: string;
  weightClass: string;
  entryFee: string;
  maxParticipants: string;
  bracketFormat: BracketFormat;
}

interface CompetitionForm {
  name: string;
  discipline: Discipline;
  level: string;
  dateStart: string;
  dateEnd: string;
  registrationDeadline: string;
  venue: string;
  city: string;
  address: string;
  organizer: string;
  description: string;
  maxParticipants: string;
  categories: CategoryEntry[];
  status: PublicationStatus;
  allowLateRegistration: boolean;
  requireMedicalCert: boolean;
  requireLicence: boolean;
  requireFederalInsurance: boolean;
  contactEmail: string;
  contactPhone: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];

const DISCIPLINE_ICONS: Record<Discipline, React.ReactNode> = {
  Kyorugi: <Swords className="w-4 h-4" />,
  Poomsae: <Star className="w-4 h-4" />,
  Casse: <Layers className="w-4 h-4" />,
};

const DISCIPLINE_COLORS: Record<Discipline, string> = {
  Kyorugi: 'bg-orange-50 border-orange-200 text-orange-700',
  Poomsae: 'bg-blue-50 border-blue-200 text-blue-700',
  Casse: 'bg-purple-50 border-purple-200 text-purple-700',
};

const DISCIPLINE_ACTIVE: Record<Discipline, string> = {
  Kyorugi: 'gradient-orange text-white border-transparent shadow-md',
  Poomsae: 'bg-blue-600 text-white border-transparent shadow-md',
  Casse: 'bg-purple-600 text-white border-transparent shadow-md',
};

const BRACKET_FORMATS: Record<Discipline, BracketFormat[]> = {
  Kyorugi: ['Élimination directe', 'Double élimination', 'Poules + Élimination'],
  Poomsae: ['Individuel classé', 'Round Robin', 'Poules + Élimination'],
  Casse: ['Individuel classé', 'Élimination directe', 'Round Robin'],
};

const KYORUGI_CATEGORIES = [
  'Poussin -20kg', 'Poussin -23kg', 'Poussin -26kg',
  'Benjamin -30kg', 'Benjamin -34kg', 'Benjamin -38kg',
  'Minime -33kg', 'Minime -37kg', 'Minime -41kg', 'Minime -45kg',
  'Cadet -37kg', 'Cadet -41kg', 'Cadet -45kg', 'Cadet -49kg', 'Cadet -53kg', 'Cadet -57kg', 'Cadet -61kg', 'Cadet -65kg', 'Cadet +65kg',
  'Junior -45kg', 'Junior -48kg', 'Junior -51kg', 'Junior -55kg', 'Junior -59kg', 'Junior -63kg', 'Junior -68kg', 'Junior -73kg', 'Junior +73kg',
  'Senior -54kg', 'Senior -58kg', 'Senior -63kg', 'Senior -68kg', 'Senior -74kg', 'Senior -80kg', 'Senior -87kg', 'Senior +87kg',
];

const POOMSAE_CATEGORIES = ['Individuel', 'Paire', 'Équipe', 'Mixte', 'Freestyle Individuel', 'Freestyle Paire', 'Freestyle Équipe'];
const CASSE_CATEGORIES = ['Vitesse', 'Puissance', 'Technique', 'Combiné'];

const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Tous âges'];
const LEVELS = ['National', 'Régional', 'Local', 'International', 'Interclubs'];

function getCategorySuggestions(discipline: Discipline): string[] {
  if (discipline === 'Kyorugi') return KYORUGI_CATEGORIES;
  if (discipline === 'Poomsae') return POOMSAE_CATEGORIES;
  return CASSE_CATEGORIES;
}

function newCategory(discipline: Discipline): CategoryEntry {
  const formats = BRACKET_FORMATS[discipline];
  return {
    id: `cat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: '',
    gender: 'M',
    ageGroup: 'Senior',
    weightClass: '',
    entryFee: '',
    maxParticipants: '',
    bracketFormat: formats[0],
  };
}

// ─── Section Wrapper ──────────────────────────────────────────────────────────

function Section({ title, icon, children, collapsible = false }: {
  title: string; icon: React.ReactNode; children: React.ReactNode; collapsible?: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => collapsible && setOpen(o => !o)}
        className={`w-full flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))] ${collapsible ? 'cursor-pointer hover:bg-gray-50' : 'cursor-default'}`}
      >
        <div className="flex items-center gap-3">
          <span className="text-[hsl(var(--primary))]">{icon}</span>
          <h2 className="text-base font-700 text-[hsl(var(--foreground))]">{title}</h2>
        </div>
        {collapsible && (open ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />)}
      </button>
      {open && <div className="p-6">{children}</div>}
    </div>
  );
}

// ─── Field ────────────────────────────────────────────────────────────────────

function Field({ label, required, children, hint }: {
  label: string; required?: boolean; children: React.ReactNode; hint?: string;
}) {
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

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;

// ─── Category Row ─────────────────────────────────────────────────────────────

function CategoryRow({
  cat, index, discipline, onUpdate, onRemove
}: {
  cat: CategoryEntry; index: number; discipline: Discipline;
  onUpdate: (id: string, field: keyof CategoryEntry, value: string) => void;
  onRemove: (id: string) => void;
}) {
  const suggestions = getCategorySuggestions(discipline);
  const formats = BRACKET_FORMATS[discipline];

  return (
    <div className="bg-gray-50 rounded-xl border border-[hsl(var(--border))] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <GripVertical className="w-4 h-4 text-gray-300" />
          <span className="text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Catégorie {index + 1}</span>
        </div>
        <button type="button" onClick={() => onRemove(cat.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* Name */}
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="text-xs font-600 text-gray-500 mb-1 block">Nom de la catégorie *</label>
          <input
            list={`cat-suggestions-${cat.id}`}
            value={cat.name}
            onChange={e => onUpdate(cat.id, 'name', e.target.value)}
            placeholder="ex: Senior -68kg"
            className={inputCls}
          />
          <datalist id={`cat-suggestions-${cat.id}`}>
            {suggestions.map(s => <option key={s} value={s} />)}
          </datalist>
        </div>

        {/* Gender */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Genre</label>
          <select value={cat.gender} onChange={e => onUpdate(cat.id, 'gender', e.target.value)} className={selectCls}>
            <option value="M">Masculin</option>
            <option value="F">Féminin</option>
            <option value="Mixte">Mixte</option>
          </select>
        </div>

        {/* Age Group */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Groupe d'âge</label>
          <select value={cat.ageGroup} onChange={e => onUpdate(cat.id, 'ageGroup', e.target.value)} className={selectCls}>
            {AGE_GROUPS.map(ag => <option key={ag} value={ag}>{ag}</option>)}
          </select>
        </div>

        {/* Entry Fee */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Frais d'inscription (DT)</label>
          <input
            type="number" min="0" step="0.5"
            value={cat.entryFee}
            onChange={e => onUpdate(cat.id, 'entryFee', e.target.value)}
            placeholder="ex: 25"
            className={inputCls}
          />
        </div>

        {/* Max Participants */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Max participants</label>
          <input
            type="number" min="1"
            value={cat.maxParticipants}
            onChange={e => onUpdate(cat.id, 'maxParticipants', e.target.value)}
            placeholder="ex: 32"
            className={inputCls}
          />
        </div>

        {/* Bracket Format */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Format tableau</label>
          <select value={cat.bracketFormat} onChange={e => onUpdate(cat.id, 'bracketFormat', e.target.value)} className={selectCls}>
            {formats.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionDefinitionPage() {
  const { addToast, toasts, removeToast } = useToast();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const supabase = createClient();

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [form, setForm] = useState<CompetitionForm>({
    name: '',
    discipline: 'Kyorugi',
    level: 'National',
    dateStart: '',
    dateEnd: '',
    registrationDeadline: '',
    venue: '',
    city: '',
    address: '',
    organizer: '',
    description: '',
    maxParticipants: '',
    categories: [],
    status: 'brouillon',
    allowLateRegistration: false,
    requireMedicalCert: true,
    requireLicence: true,
    requireFederalInsurance: true,
    contactEmail: '',
    contactPhone: '',
  });

  // ── Helpers ──────────────────────────────────────────────────────────────────

  const setField = useCallback(<K extends keyof CompetitionForm>(key: K, value: CompetitionForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setErrors(prev => { const n = { ...prev }; delete n[key]; return n; });
  }, []);

  const addCategory = () => {
    setForm(prev => ({ ...prev, categories: [...prev.categories, newCategory(prev.discipline)] }));
  };

  const updateCategory = (id: string, field: keyof CategoryEntry, value: string) => {
    setForm(prev => ({
      ...prev,
      categories: prev.categories.map(c => c.id === id ? { ...c, [field]: value } : c),
    }));
  };

  const removeCategory = (id: string) => {
    setForm(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
  };

  const switchDiscipline = (d: Discipline) => {
    setForm(prev => ({
      ...prev,
      discipline: d,
      categories: prev.categories.map(c => ({
        ...c,
        bracketFormat: BRACKET_FORMATS[d][0],
      })),
    }));
  };

  // ── Validation ────────────────────────────────────────────────────────────────

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom est requis';
    if (!form.dateStart) errs.dateStart = 'La date de début est requise';
    if (!form.dateEnd) errs.dateEnd = 'La date de fin est requise';
    if (form.dateStart && form.dateEnd && form.dateEnd < form.dateStart) errs.dateEnd = 'La date de fin doit être après la date de début';
    if (!form.city.trim()) errs.city = 'La ville est requise';
    if (!form.venue.trim()) errs.venue = 'Le lieu est requis';
    if (form.categories.length === 0) errs.categories = 'Ajoutez au moins une catégorie';
    form.categories.forEach((c, i) => {
      if (!c.name.trim()) errs[`cat_name_${i}`] = `Catégorie ${i + 1}: nom requis`;
    });
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── Save / Publish ────────────────────────────────────────────────────────────

  const handleSave = async (targetStatus: PublicationStatus = form.status) => {
    if (!validate()) {
      addToast('Veuillez corriger les erreurs avant de sauvegarder.', 'error');
      return;
    }

    const isSaving = targetStatus === 'brouillon';
    if (isSaving) setSaving(true); else setPublishing(true);

    try {
      const payload = {
        name: form.name.trim(),
        type: form.discipline,
        level: form.level,
        date_start: form.dateStart,
        date_end: form.dateEnd,
        registration_deadline: form.registrationDeadline || null,
        venue: form.venue.trim(),
        city: form.city.trim(),
        address: form.address.trim() || null,
        organizer: form.organizer.trim() || null,
        description: form.description.trim() || null,
        max_participants: form.maxParticipants ? parseInt(form.maxParticipants) : null,
        status: targetStatus === 'publié' ? 'à venir' : 'brouillon',
        published: targetStatus === 'publié',
        allow_late_registration: form.allowLateRegistration,
        require_medical_cert: form.requireMedicalCert,
        require_licence: form.requireLicence,
        require_federal_insurance: form.requireFederalInsurance,
        contact_email: form.contactEmail.trim() || null,
        contact_phone: form.contactPhone.trim() || null,
        categories: form.categories.map(c => ({
          name: c.name,
          gender: c.gender,
          age_group: c.ageGroup,
          weight_class: c.weightClass || null,
          entry_fee: c.entryFee ? parseFloat(c.entryFee) : null,
          max_participants: c.maxParticipants ? parseInt(c.maxParticipants) : null,
          bracket_format: c.bracketFormat,
        })),
      };

      const { error } = await supabase.from('competitions').insert(payload);

      if (error) throw error;

      setForm(prev => ({ ...prev, status: targetStatus }));
      addToast(
        targetStatus === 'publié' ?'🎉 Compétition publiée avec succès !' :'✅ Brouillon sauvegardé avec succès.',
        'success'
      );
    } catch (err: unknown) {
      console.error(err);
      addToast('Erreur lors de la sauvegarde. Veuillez réessayer.', 'error');
    } finally {
      setSaving(false);
      setPublishing(false);
    }
  };

  const isPublished = form.status === 'publié';

  // ─── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/competitions" className="p-2 rounded-xl hover:bg-white border border-transparent hover:border-[hsl(var(--border))] transition-all text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-2xl font-800 text-[hsl(var(--foreground))]">Définir une Compétition</h1>
              <p className="text-sm text-[hsl(var(--muted-foreground))] mt-0.5">Créez et configurez une nouvelle compétition officielle</p>
            </div>
          </div>

          {/* Publication status badge */}
          <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-600 ${isPublished ? 'bg-green-50 border-green-200 text-green-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
            {isPublished ? <Globe className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {isPublished ? 'Publiée en direct' : 'Brouillon'}
          </div>
        </div>

        {/* ── Discipline Selector ── */}
        <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-5">
          <p className="text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wider mb-3">Discipline *</p>
          <div className="flex flex-wrap gap-3">
            {DISCIPLINES.map(d => (
              <button
                key={d}
                type="button"
                onClick={() => switchDiscipline(d)}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl border font-600 text-sm transition-all ${form.discipline === d ? DISCIPLINE_ACTIVE[d] : DISCIPLINE_COLORS[d] + ' hover:shadow-sm'}`}
              >
                {DISCIPLINE_ICONS[d]}
                {d}
              </button>
            ))}
          </div>
        </div>

        {/* ── General Info ── */}
        <Section title="Informations Générales" icon={<Trophy className="w-5 h-5" />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="sm:col-span-2">
              <Field label="Nom de la compétition" required hint="Ex: Championnat National Kyorugi U18 2026">
                <input
                  value={form.name}
                  onChange={e => setField('name', e.target.value)}
                  placeholder="Nom officiel de la compétition"
                  className={`${inputCls} ${errors.name ? 'border-red-400 focus:border-red-400' : ''}`}
                />
                {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
              </Field>
            </div>

            <Field label="Niveau">
              <select value={form.level} onChange={e => setField('level', e.target.value)} className={selectCls}>
                {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </Field>

            <Field label="Organisateur">
              <input
                value={form.organizer}
                onChange={e => setField('organizer', e.target.value)}
                placeholder="Fédération, Ligue, Club..."
                className={inputCls}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Description" hint="Règlement, informations complémentaires, conditions de participation">
                <textarea
                  value={form.description}
                  onChange={e => setField('description', e.target.value)}
                  rows={3}
                  placeholder="Description de la compétition..."
                  className={`${inputCls} resize-none`}
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* ── Dates ── */}
        <Section title="Dates & Délais" icon={<Calendar className="w-5 h-5" />}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <Field label="Date de début" required>
              <input
                type="date"
                value={form.dateStart}
                onChange={e => setField('dateStart', e.target.value)}
                className={`${inputCls} ${errors.dateStart ? 'border-red-400' : ''}`}
              />
              {errors.dateStart && <p className="text-xs text-red-500 mt-1">{errors.dateStart}</p>}
            </Field>

            <Field label="Date de fin" required>
              <input
                type="date"
                value={form.dateEnd}
                onChange={e => setField('dateEnd', e.target.value)}
                min={form.dateStart}
                className={`${inputCls} ${errors.dateEnd ? 'border-red-400' : ''}`}
              />
              {errors.dateEnd && <p className="text-xs text-red-500 mt-1">{errors.dateEnd}</p>}
            </Field>

            <Field label="Clôture des inscriptions" hint="Laisser vide si pas de délai fixe">
              <input
                type="date"
                value={form.registrationDeadline}
                onChange={e => setField('registrationDeadline', e.target.value)}
                max={form.dateStart}
                className={inputCls}
              />
            </Field>
          </div>
        </Section>

        {/* ── Location ── */}
        <Section title="Lieu & Localisation" icon={<MapPin className="w-5 h-5" />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Field label="Salle / Complexe sportif" required>
              <input
                value={form.venue}
                onChange={e => setField('venue', e.target.value)}
                placeholder="ex: Salle Omnisports El Menzah"
                className={`${inputCls} ${errors.venue ? 'border-red-400' : ''}`}
              />
              {errors.venue && <p className="text-xs text-red-500 mt-1">{errors.venue}</p>}
            </Field>

            <Field label="Ville" required>
              <input
                value={form.city}
                onChange={e => setField('city', e.target.value)}
                list="ci-municipalities"
                placeholder="Commune"
                className={`${inputCls} ${errors.city ? 'border-red-400' : ''}`}
              />
              {errors.city && <p className="text-xs text-red-500 mt-1">{errors.city}</p>}
            </Field>

            <div className="sm:col-span-2">
              <Field label="Adresse complète" hint="Adresse postale détaillée">
                <input
                  value={form.address}
                  onChange={e => setField('address', e.target.value)}
                  placeholder="Rue, quartier, code postal..."
                  className={inputCls}
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* ── Categories ── */}
        <Section title="Catégories & Frais d'Inscription" icon={<Tag className="w-5 h-5" />}>
          <div className="space-y-4">
            {errors.categories && (
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-600">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errors.categories}
              </div>
            )}

            {form.categories.length === 0 ? (
              <div className="text-center py-10 border-2 border-dashed border-[hsl(var(--border))] rounded-xl">
                <Tag className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-[hsl(var(--muted-foreground))]">Aucune catégorie définie</p>
                <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">Ajoutez des catégories avec leurs frais et format de tableau</p>
              </div>
            ) : (
              <div className="space-y-3">
                {form.categories.map((cat, i) => (
                  <CategoryRow
                    key={cat.id}
                    cat={cat}
                    index={i}
                    discipline={form.discipline}
                    onUpdate={updateCategory}
                    onRemove={removeCategory}
                  />
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={addCategory}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-[hsl(var(--primary))/40] text-[hsl(var(--primary))] text-sm font-600 hover:bg-orange-50 hover:border-[hsl(var(--primary))] transition-all"
            >
              <Plus className="w-4 h-4" />
              Ajouter une catégorie
            </button>

            {/* Summary */}
            {form.categories.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                {[
                  { label: 'Catégories', value: form.categories.length, icon: <Tag className="w-4 h-4" /> },
                  { label: 'Formats uniques', value: new Set(form.categories.map(c => c.bracketFormat)).size, icon: <GitBranch className="w-4 h-4" /> },
                  { label: 'Frais min', value: form.categories.filter(c => c.entryFee).length > 0 ? `${Math.min(...form.categories.filter(c => c.entryFee).map(c => parseFloat(c.entryFee)))} DT` : '—', icon: <DollarSign className="w-4 h-4" /> },
                  { label: 'Capacité totale', value: form.categories.filter(c => c.maxParticipants).reduce((s, c) => s + parseInt(c.maxParticipants || '0'), 0) || '—', icon: <Users className="w-4 h-4" /> },
                ].map(stat => (
                  <div key={stat.label} className="bg-gray-50 rounded-xl p-3 flex items-center gap-3">
                    <span className="text-[hsl(var(--primary))]">{stat.icon}</span>
                    <div>
                      <p className="text-xs text-[hsl(var(--muted-foreground))]">{stat.label}</p>
                      <p className="text-sm font-700 text-[hsl(var(--foreground))]">{stat.value}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Section>

        {/* ── Rules & Requirements ── */}
        <Section title="Règles & Conditions" icon={<Shield className="w-5 h-5" />} collapsible>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { key: 'requireLicence' as const, label: 'Licence fédérale requise', desc: 'Les athlètes doivent avoir une licence valide' },
                { key: 'requireMedicalCert' as const, label: 'Certificat médical requis', desc: 'Certificat médical de moins de 3 mois' },
                { key: 'requireFederalInsurance' as const, label: 'Assurance Fédérale valide', desc: 'Les athlètes doivent disposer d\'une assurance fédérale en cours de validité' },
                { key: 'allowLateRegistration' as const, label: 'Inscriptions tardives', desc: 'Autoriser les inscriptions après la clôture' },
              ].map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setField(opt.key, !form[opt.key])}
                  className={`text-left p-4 rounded-xl border-2 transition-all ${form[opt.key] ? 'border-[hsl(var(--primary))] bg-orange-50' : 'border-[hsl(var(--border))] bg-white hover:border-gray-300'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-600 text-[hsl(var(--foreground))]">{opt.label}</p>
                      <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">{opt.desc}</p>
                    </div>
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${form[opt.key] ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))]' : 'border-gray-300'}`}>
                      {form[opt.key] && <CheckCircle2 className="w-3 h-3 text-white" />}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
              <Field label="Email de contact">
                <input
                  type="email"
                  value={form.contactEmail}
                  onChange={e => setField('contactEmail', e.target.value)}
                  placeholder="fitkd@aviso.ci"
                  className={inputCls}
                />
              </Field>
              <Field label="Téléphone de contact">
                <input
                  type="tel"
                  value={form.contactPhone}
                  onChange={e => setField('contactPhone', e.target.value)}
                  placeholder="+225 XX XX XX XX XX"
                  className={inputCls}
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* ── Publication Preview ── */}
        {form.name && (
          <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl p-5 text-white">
            <div className="flex items-center gap-2 mb-4">
              <Eye className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-700 text-slate-400 uppercase tracking-wider">Aperçu de publication</span>
            </div>
            <div className="flex flex-wrap items-start gap-4">
              <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-700 ${form.discipline === 'Kyorugi' ? 'bg-orange-500/20 text-orange-300' : form.discipline === 'Poomsae' ? 'bg-blue-500/20 text-blue-300' : 'bg-purple-500/20 text-purple-300'}`}>
                {DISCIPLINE_ICONS[form.discipline]}
                {form.discipline}
              </div>
              <div>
                <h3 className="text-lg font-700">{form.name}</h3>
                <div className="flex flex-wrap gap-3 mt-1.5 text-sm text-slate-400">
                  {form.dateStart && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{form.dateStart}{form.dateEnd && form.dateEnd !== form.dateStart ? ` → ${form.dateEnd}` : ''}</span>}
                  {form.city && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{form.venue ? `${form.venue}, ` : ''}{form.city}</span>}
                  {form.categories.length > 0 && <span className="flex items-center gap-1"><Tag className="w-3.5 h-3.5" />{form.categories.length} catégorie{form.categories.length > 1 ? 's' : ''}</span>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Action Bar ── */}
        <div className="sticky bottom-4 z-10">
          <div className="bg-white/95 backdrop-blur-sm border border-[hsl(var(--border))] rounded-2xl shadow-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[hsl(var(--muted-foreground))]">
              <Info className="w-4 h-4" />
              <span>
                {form.categories.length} catégorie{form.categories.length !== 1 ? 's' : ''} · Discipline: <strong className="text-[hsl(var(--foreground))]">{form.discipline}</strong>
              </span>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleSave('brouillon')}
                disabled={saving || publishing}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm font-600 text-[hsl(var(--foreground))] hover:bg-gray-50 transition-all disabled:opacity-50"
              >
                {saving ? (
                  <span className="w-4 h-4 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Sauvegarder brouillon
              </button>

              <button
                type="button"
                onClick={() => handleSave('publié')}
                disabled={saving || publishing}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-700 shadow-md hover:shadow-lg transition-all disabled:opacity-50"
              >
                {publishing ? (
                  <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Publier en direct
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
