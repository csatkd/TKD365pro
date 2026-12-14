'use client';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Users, Shield, Plus, Trash2, Save, ArrowLeft, CheckCircle2, AlertCircle, Swords, Star, Layers, FileText, ToggleLeft, ToggleRight, GripVertical, Upload, Download, Search, ChevronRight, Rocket, Settings, Loader2, X, CloudUpload, Info, Tag } from 'lucide-react';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type BracketFormat = 'Élimination directe' | 'Double élimination' | 'Round Robin' | 'Poules + Élimination' | 'Individuel classé';
type CompLevel = 'National' | 'Régional' | 'Local' | 'International' | 'Interclubs';
type WizardStep = 'discipline' | 'info' | 'categories' | 'roster' | 'review';
type RowStatus = 'ok' | 'conflict' | 'error' | 'duplicate';
type ConflictResolution = 'skip' | 'overwrite' | 'merge';

interface EventCategory {
  id: string;
  name: string;
  gender: 'M' | 'F' | 'Mixte';
  ageGroup: string;
  bracketFormat: BracketFormat;
  maxParticipants: string;
  entryFee: string;
}

interface CompForm {
  name: string;
  discipline: Discipline;
  level: CompLevel;
  dateStart: string;
  dateEnd: string;
  registrationDeadline: string;
  lateRegistrationAllowed: boolean;
  venue: string;
  city: string;
  address: string;
  organizer: string;
  description: string;
  globalCapacity: string;
  categories: EventCategory[];
  requireMedicalCert: boolean;
  requireLicence: boolean;
  requireFederalInsurance: boolean;
  contactEmail: string;
  contactPhone: string;
  isPublic: boolean;
}

interface RosterRow {
  rowIndex: number;
  raw: Record<string, string>;
  full_name: string;
  license_no: string;
  club_name: string;
  belt: string;
  category: string;
  gender: string;
  birth_date: string;
  email: string;
  phone: string;
  status: RowStatus;
  conflicts: string[];
  existingId?: string;
  resolution: ConflictResolution;
  selected: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];

const DISCIPLINE_META: Record<Discipline, {
  icon: React.ReactNode; color: string; active: string; bg: string;
  desc: string; longDesc: string; accentColor: string;
}> = {
  Kyorugi: {
    icon: <Swords className="w-5 h-5" />,
    color: 'text-orange-700',
    active: 'bg-orange-500 text-white border-transparent shadow-lg',
    bg: 'bg-orange-50 border-orange-200',
    desc: 'Combat — catégories de poids',
    longDesc: 'Compétition de combat Taekwondo avec catégories par poids et âge. Tableaux d\'élimination directe ou double élimination.',
    accentColor: 'orange',
  },
  Poomsae: {
    icon: <Star className="w-5 h-5" />,
    color: 'text-blue-700',
    active: 'bg-blue-600 text-white border-transparent shadow-lg',
    bg: 'bg-blue-50 border-blue-200',
    desc: 'Formes — individuel & équipe',
    longDesc: 'Compétition de formes Taekwondo. Épreuves individuelles, en paire, en équipe et freestyle.',
    accentColor: 'blue',
  },
  Casse: {
    icon: <Layers className="w-5 h-5" />,
    color: 'text-purple-700',
    active: 'bg-purple-600 text-white border-transparent shadow-lg',
    bg: 'bg-purple-50 border-purple-200',
    desc: 'Cassage — vitesse & puissance',
    longDesc: 'Compétition de cassage Taekwondo. Épreuves de vitesse, puissance et technique.',
    accentColor: 'purple',
  },
};

const BRACKET_FORMATS: Record<Discipline, BracketFormat[]> = {
  Kyorugi: ['Élimination directe', 'Double élimination', 'Poules + Élimination'],
  Poomsae: ['Individuel classé', 'Round Robin', 'Poules + Élimination'],
  Casse: ['Individuel classé', 'Élimination directe', 'Round Robin'],
};

const KYORUGI_CATS = [
  'Poussin -20kg', 'Poussin -23kg', 'Poussin -26kg',
  'Benjamin -30kg', 'Benjamin -34kg', 'Benjamin -38kg',
  'Minime -33kg', 'Minime -37kg', 'Minime -41kg', 'Minime -45kg',
  'Cadet -37kg', 'Cadet -41kg', 'Cadet -45kg', 'Cadet -49kg', 'Cadet -53kg', 'Cadet -57kg', 'Cadet -61kg', 'Cadet -65kg', 'Cadet +65kg',
  'Junior -45kg', 'Junior -48kg', 'Junior -51kg', 'Junior -55kg', 'Junior -59kg', 'Junior -63kg', 'Junior -68kg', 'Junior -73kg', 'Junior +73kg',
  'Senior -54kg', 'Senior -58kg', 'Senior -63kg', 'Senior -68kg', 'Senior -74kg', 'Senior -80kg', 'Senior -87kg', 'Senior +87kg',
];
const POOMSAE_CATS = ['Individuel', 'Paire', 'Équipe', 'Mixte', 'Freestyle Individuel', 'Freestyle Paire', 'Freestyle Équipe'];
const CASSE_CATS = ['Vitesse', 'Puissance', 'Technique', 'Combiné'];
const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Tous âges'];
const LEVELS: CompLevel[] = ['National', 'Régional', 'Local', 'International', 'Interclubs'];

const WIZARD_STEPS: { key: WizardStep; label: string; icon: React.ReactNode }[] = [
  { key: 'discipline', label: 'Discipline', icon: <Trophy className="w-4 h-4" /> },
  { key: 'info', label: 'Informations', icon: <FileText className="w-4 h-4" /> },
  { key: 'categories', label: 'Catégories', icon: <Tag className="w-4 h-4" /> },
  { key: 'roster', label: 'Roster', icon: <Users className="w-4 h-4" /> },
  { key: 'review', label: 'Lancement', icon: <Rocket className="w-4 h-4" /> },
];

const SAMPLE_CSV = `full_name,license_no,club,belt,category,gender,birth_date,email,phone
Ahmed Benali,TKD-2024-001,Club Atlas,bleue,Senior -68kg,M,2000-03-15,ahmed@email.com,+21600000001
Fatima Zahra,TKD-2024-002,Club Atlas,verte,Junior -49kg,F,2007-07-22,fatima@email.com,+21600000002
Youssef Tazi,TKD-2024-003,Club Marrakech,rouge,Senior -58kg,M,2002-11-08,youssef@email.com,+21600000003`;

function getCatSuggestions(d: Discipline) {
  if (d === 'Kyorugi') return KYORUGI_CATS;
  if (d === 'Poomsae') return POOMSAE_CATS;
  return CASSE_CATS;
}

function newCategory(d: Discipline): EventCategory {
  return {
    id: `cat-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    name: '',
    gender: 'M',
    ageGroup: 'Senior',
    bracketFormat: BRACKET_FORMATS[d][0],
    maxParticipants: '',
    entryFee: '',
  };
}

// ─── CSV Parser ───────────────────────────────────────────────────────────────

function parseCSV(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map(h =>
    h.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
  );
  const rows = lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
    return obj;
  });
  return { headers, rows };
}

function normalizeRow(raw: Record<string, string>): Record<string, string> {
  const aliases: Record<string, string> = {
    nom: 'full_name', name: 'full_name', nom_complet: 'full_name',
    licence: 'license_no', numero_licence: 'license_no', license: 'license_no',
    club_name: 'club', nom_club: 'club',
    ceinture: 'belt', grade: 'belt',
    categorie: 'category', cat: 'category',
    sexe: 'gender', sex: 'gender',
    date_naissance: 'birth_date', dob: 'birth_date',
    telephone: 'phone', tel: 'phone',
  };
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    normalized[aliases[k] ?? k] = v;
  }
  return normalized;
}

function validateRosterRow(raw: Record<string, string>, index: number): RosterRow {
  const n = normalizeRow(raw);
  const conflicts: string[] = [];
  let status: RowStatus = 'ok';

  const REQUIRED = ['full_name', 'license_no', 'club', 'belt', 'category', 'gender'];
  for (const f of REQUIRED) {
    if (!n[f]?.trim()) {
      conflicts.push(`Champ requis manquant: ${f}`);
      status = 'error';
    }
  }

  if (n.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(n.birth_date)) {
    conflicts.push(`Format date invalide (YYYY-MM-DD): "${n.birth_date}"`);
    if (status !== 'error') status = 'error';
  }

  if (n.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n.email)) {
    conflicts.push(`Email invalide: "${n.email}"`);
    if (status !== 'error') status = 'error';
  }

  return {
    rowIndex: index,
    raw,
    full_name: n.full_name ?? '',
    license_no: n.license_no ?? '',
    club_name: n.club ?? '',
    belt: n.belt ?? '',
    category: n.category ?? '',
    gender: n.gender ?? '',
    birth_date: n.birth_date ?? '',
    email: n.email ?? '',
    phone: n.phone ?? '',
    status,
    conflicts,
    resolution: 'skip',
    selected: status === 'ok',
  };
}

// ─── Shared Styles ────────────────────────────────────────────────────────────

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;

// ─── Sub-components ───────────────────────────────────────────────────────────

function Field({ label, required, hint, error, children }: {
  label: string; required?: boolean; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-600 text-[hsl(var(--foreground))]">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>}
      {error && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle className="w-3 h-3" />{error}</p>}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex items-center gap-2.5">
      {checked
        ? <ToggleRight className="w-5 h-5 text-[hsl(var(--primary))]" />
        : <ToggleLeft className="w-5 h-5 text-gray-400" />}
      <span className="text-sm text-[hsl(var(--foreground))]">{label}</span>
    </button>
  );
}

function CategoryRow({ cat, index, discipline, onUpdate, onRemove }: {
  cat: EventCategory; index: number; discipline: Discipline;
  onUpdate: (id: string, field: keyof EventCategory, value: string) => void;
  onRemove: (id: string) => void;
}) {
  const suggestions = getCatSuggestions(discipline);
  const formats = BRACKET_FORMATS[discipline];
  return (
    <div className="bg-gray-50 rounded-xl border border-[hsl(var(--border))] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <GripVertical className="w-4 h-4 text-gray-300" />
          <span className="text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Épreuve {index + 1}</span>
        </div>
        <button type="button" onClick={() => onRemove(cat.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="text-xs font-600 text-gray-500 mb-1 block">Nom de l'épreuve *</label>
          <input
            list={`cat-list-${cat.id}`}
            value={cat.name}
            onChange={e => onUpdate(cat.id, 'name', e.target.value)}
            placeholder="ex: Senior -68kg"
            className={inputCls}
          />
          <datalist id={`cat-list-${cat.id}`}>
            {suggestions.map(s => <option key={s} value={s} />)}
          </datalist>
        </div>
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Genre</label>
          <select value={cat.gender} onChange={e => onUpdate(cat.id, 'gender', e.target.value)} className={selectCls}>
            <option value="M">Masculin</option>
            <option value="F">Féminin</option>
            <option value="Mixte">Mixte</option>
          </select>
        </div>
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Groupe d'âge</label>
          <select value={cat.ageGroup} onChange={e => onUpdate(cat.id, 'ageGroup', e.target.value)} className={selectCls}>
            {AGE_GROUPS.map(ag => <option key={ag} value={ag}>{ag}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Format tableau</label>
          <select value={cat.bracketFormat} onChange={e => onUpdate(cat.id, 'bracketFormat', e.target.value)} className={selectCls}>
            {formats.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Capacité max</label>
          <input type="number" min="1" value={cat.maxParticipants} onChange={e => onUpdate(cat.id, 'maxParticipants', e.target.value)} placeholder="ex: 32" className={inputCls} />
        </div>
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Frais d'inscription (FCFA)</label>
          <input type="number" min="0" step="500" value={cat.entryFee} onChange={e => onUpdate(cat.id, 'entryFee', e.target.value)} placeholder="ex: 5000" className={inputCls} />
        </div>
      </div>
    </div>
  );
}

function RosterStatusBadge({ status }: { status: RowStatus }) {
  const map: Record<RowStatus, { label: string; cls: string }> = {
    ok: { label: 'Valide', cls: 'bg-emerald-100 text-emerald-700' },
    conflict: { label: 'Conflit', cls: 'bg-amber-100 text-amber-700' },
    error: { label: 'Erreur', cls: 'bg-red-100 text-red-700' },
    duplicate: { label: 'Doublon', cls: 'bg-slate-100 text-slate-600' },
  };
  const { label, cls } = map[status];
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 ${cls}`}>{label}</span>;
}

// ─── Step: Discipline ─────────────────────────────────────────────────────────

function StepDiscipline({ discipline, onChange }: { discipline: Discipline; onChange: (d: Discipline) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-700 text-[hsl(var(--foreground))] mb-1">Sélectionner la discipline</h2>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Choisissez la discipline sportive pour cette compétition. Ce choix déterminera les catégories disponibles et les formats de tableau.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {DISCIPLINES.map(d => {
          const meta = DISCIPLINE_META[d];
          const isActive = discipline === d;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onChange(d)}
              className={`relative p-6 rounded-2xl border-2 text-left transition-all hover:shadow-md ${
                isActive ? meta.active : `${meta.bg} hover:border-current`
              }`}
            >
              {isActive && (
                <div className="absolute top-3 right-3">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              )}
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${
                isActive ? 'bg-white/20' : `bg-white border border-current/20`
              }`}>
                <span className={isActive ? 'text-white' : meta.color}>{meta.icon}</span>
              </div>
              <h3 className={`text-lg font-700 mb-1 ${isActive ? 'text-white' : meta.color}`}>{d}</h3>
              <p className={`text-sm mb-3 ${isActive ? 'text-white/80' : 'text-[hsl(var(--muted-foreground))]'}`}>{meta.desc}</p>
              <p className={`text-xs leading-relaxed ${isActive ? 'text-white/70' : 'text-[hsl(var(--muted-foreground))]'}`}>{meta.longDesc}</p>
            </button>
          );
        })}
      </div>
      <div className={`rounded-xl border p-4 flex items-start gap-3 ${DISCIPLINE_META[discipline].bg}`}>
        <Info className={`w-4 h-4 mt-0.5 shrink-0 ${DISCIPLINE_META[discipline].color}`} />
        <div>
          <p className={`text-sm font-600 ${DISCIPLINE_META[discipline].color}`}>{discipline} sélectionné</p>
          <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">{DISCIPLINE_META[discipline].longDesc}</p>
        </div>
      </div>
    </div>
  );
}

// ─── Step: Info ───────────────────────────────────────────────────────────────

function StepInfo({ form, onChange, errors }: {
  form: CompForm;
  onChange: (field: keyof CompForm, value: string | boolean) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-700 text-[hsl(var(--foreground))] mb-1">Informations générales</h2>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Renseignez les informations de base de la compétition.</p>
      </div>

      {/* Identity */}
      <div className="bg-white rounded-2xl border border-[hsl(var(--border))] p-6 space-y-4">
        <h3 className="text-sm font-700 text-[hsl(var(--foreground))] flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[hsl(var(--primary))]" /> Identité
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Field label="Nom de la compétition" required error={errors.name}>
              <input value={form.name} onChange={e => onChange('name', e.target.value)} placeholder="ex: Championnat National Kyorugi 2026" className={inputCls} />
            </Field>
          </div>
          <Field label="Niveau" required>
            <select value={form.level} onChange={e => onChange('level', e.target.value)} className={selectCls}>
              {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </Field>
          <Field label="Organisateur" required error={errors.organizer}>
            <input value={form.organizer} onChange={e => onChange('organizer', e.target.value)} placeholder="ex: Fédération Nationale TKD" className={inputCls} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description" hint="Présentation publique de la compétition">
              <textarea value={form.description} onChange={e => onChange('description', e.target.value)} rows={3} placeholder="Décrivez la compétition..." className={`${inputCls} resize-none`} />
            </Field>
          </div>
        </div>
      </div>

      {/* Dates */}
      <div className="bg-white rounded-2xl border border-[hsl(var(--border))] p-6 space-y-4">
        <h3 className="text-sm font-700 text-[hsl(var(--foreground))] flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[hsl(var(--primary))]" /> Dates
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Date de début" required error={errors.dateStart}>
            <input type="date" value={form.dateStart} onChange={e => onChange('dateStart', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Date de fin" required error={errors.dateEnd}>
            <input type="date" value={form.dateEnd} onChange={e => onChange('dateEnd', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Clôture des inscriptions" required error={errors.registrationDeadline}>
            <input type="datetime-local" value={form.registrationDeadline} onChange={e => onChange('registrationDeadline', e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Toggle checked={form.lateRegistrationAllowed} onChange={v => onChange('lateRegistrationAllowed', v)} label="Autoriser les inscriptions tardives" />
      </div>

      {/* Location */}
      <div className="bg-white rounded-2xl border border-[hsl(var(--border))] p-6 space-y-4">
        <h3 className="text-sm font-700 text-[hsl(var(--foreground))] flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[hsl(var(--primary))]" /> Lieu
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Salle / Venue" required error={errors.venue}>
            <input value={form.venue} onChange={e => onChange('venue', e.target.value)} placeholder="ex: Palais des Sports" className={inputCls} />
          </Field>
          <Field label="Ville" required error={errors.city}>
            <input value={form.city} onChange={e => onChange('city', e.target.value)} placeholder="ex: Casablanca" className={inputCls} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Adresse complète">
              <input value={form.address} onChange={e => onChange('address', e.target.value)} placeholder="ex: Avenue Mohammed V, Casablanca" className={inputCls} />
            </Field>
          </div>
        </div>
      </div>

      {/* Capacity & Contact */}
      <div className="bg-white rounded-2xl border border-[hsl(var(--border))] p-6 space-y-4">
        <h3 className="text-sm font-700 text-[hsl(var(--foreground))] flex items-center gap-2">
          <Users className="w-4 h-4 text-[hsl(var(--primary))]" /> Capacité & Contact
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Capacité globale" hint="Nombre maximum de participants">
            <input type="number" min="1" value={form.globalCapacity} onChange={e => onChange('globalCapacity', e.target.value)} placeholder="ex: 200" className={inputCls} />
          </Field>
          <Field label="Email de contact">
            <input type="email" value={form.contactEmail} onChange={e => onChange('contactEmail', e.target.value)} placeholder="contact@federation.org" className={inputCls} />
          </Field>
          <Field label="Téléphone de contact">
            <input type="tel" value={form.contactPhone} onChange={e => onChange('contactPhone', e.target.value)} placeholder="+212 6 00 00 00 00" className={inputCls} />
          </Field>
        </div>
      </div>

      {/* Requirements */}
      <div className="bg-white rounded-2xl border border-[hsl(var(--border))] p-6 space-y-4">
        <h3 className="text-sm font-700 text-[hsl(var(--foreground))] flex items-center gap-2">
          <Shield className="w-4 h-4 text-[hsl(var(--primary))]" /> Conditions d'inscription
        </h3>
        <div className="space-y-3">
          <Toggle checked={form.requireLicence} onChange={v => onChange('requireLicence', v)} label="Licence fédérale obligatoire" />
          <Toggle checked={form.requireMedicalCert} onChange={v => onChange('requireMedicalCert', v)} label="Certificat médical obligatoire" />
          <Toggle checked={form.requireFederalInsurance} onChange={v => onChange('requireFederalInsurance', v)} label="Assurance fédérale obligatoire" />
          <Toggle checked={form.isPublic} onChange={v => onChange('isPublic', v)} label="Compétition publique (visible sur le portail)" />
        </div>
      </div>
    </div>
  );
}

// ─── Step: Categories ─────────────────────────────────────────────────────────

function StepCategories({ form, onAddCategory, onUpdateCategory, onRemoveCategory }: {
  form: CompForm;
  onAddCategory: () => void;
  onUpdateCategory: (id: string, field: keyof EventCategory, value: string) => void;
  onRemoveCategory: (id: string) => void;
}) {
  const meta = DISCIPLINE_META[form.discipline];
  const suggestions = getCatSuggestions(form.discipline);

  const addBulk = (names: string[]) => {
    names.forEach(name => {
      const cat = newCategory(form.discipline);
      cat.name = name;
      onAddCategory();
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-700 text-[hsl(var(--foreground))] mb-1">Configuration des catégories</h2>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Définissez les épreuves et catégories pour cette compétition {form.discipline}.</p>
      </div>

      {/* Quick add suggestions */}
      <div className={`rounded-xl border p-4 ${meta.bg}`}>
        <p className={`text-sm font-600 mb-3 ${meta.color}`}>Suggestions rapides — {form.discipline}</p>
        <div className="flex flex-wrap gap-2">
          {suggestions.slice(0, 12).map(s => (
            <button
              key={s}
              type="button"
              onClick={() => {
                const exists = form.categories.some(c => c.name === s);
                if (!exists) {
                  onAddCategory();
                  setTimeout(() => {
                    const lastCat = form.categories[form.categories.length - 1];
                    if (lastCat) onUpdateCategory(lastCat.id, 'name', s);
                  }, 0);
                }
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-all hover:shadow-sm ${
                form.categories.some(c => c.name === s)
                  ? 'bg-white/50 border-current/30 opacity-50 cursor-not-allowed' :'bg-white border-current/20 hover:bg-white/80'
              } ${meta.color}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Category list */}
      <div className="space-y-3">
        {form.categories.length === 0 ? (
          <div className="text-center py-12 bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200">
            <Tag className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm font-600 text-gray-500">Aucune catégorie ajoutée</p>
            <p className="text-xs text-gray-400 mt-1">Utilisez les suggestions ci-dessus ou ajoutez manuellement</p>
          </div>
        ) : (
          form.categories.map((cat, i) => (
            <CategoryRow
              key={cat.id}
              cat={cat}
              index={i}
              discipline={form.discipline}
              onUpdate={onUpdateCategory}
              onRemove={onRemoveCategory}
            />
          ))
        )}
      </div>

      <button
        type="button"
        onClick={onAddCategory}
        className="w-full py-3 rounded-xl border-2 border-dashed border-[hsl(var(--primary))/30] text-[hsl(var(--primary))] text-sm font-600 hover:border-[hsl(var(--primary))] hover:bg-[hsl(var(--primary))/5] transition-all flex items-center justify-center gap-2"
      >
        <Plus className="w-4 h-4" />
        Ajouter une catégorie manuellement
      </button>

      {form.categories.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
          <p className="text-sm text-blue-700">
            <span className="font-700">{form.categories.length} catégorie{form.categories.length > 1 ? 's' : ''}</span> configurée{form.categories.length > 1 ? 's' : ''}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Step: Roster ─────────────────────────────────────────────────────────────

function StepRoster({ rows, setRows, fileName, setFileName, isDragging, setIsDragging }: {
  rows: RosterRow[];
  setRows: React.Dispatch<React.SetStateAction<RosterRow[]>>;
  fileName: string;
  setFileName: React.Dispatch<React.SetStateAction<string>>;
  isDragging: boolean;
  setIsDragging: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<RowStatus | 'all'>('all');

  const processFile = useCallback((file: File) => {
    if (!file.name.endsWith('.csv')) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const { rows: rawRows } = parseCSV(text);
      const validated = rawRows.map((r, i) => validateRosterRow(r, i));
      setRows(validated);
    };
    reader.readAsText(file);
  }, [setFileName, setRows]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  }, [processFile, setIsDragging]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'roster_sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredRows = rows.filter(r => {
    const matchSearch = !searchQuery || r.full_name.toLowerCase().includes(searchQuery.toLowerCase()) || r.license_no.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = filterStatus === 'all' || r.status === filterStatus;
    return matchSearch && matchStatus;
  });

  const summary = {
    total: rows.length,
    ok: rows.filter(r => r.status === 'ok').length,
    errors: rows.filter(r => r.status === 'error').length,
    conflicts: rows.filter(r => r.status === 'conflict').length,
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-700 text-[hsl(var(--foreground))] mb-1">Import du roster athlètes</h2>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Importez la liste des athlètes inscrits via un fichier CSV. Cette étape est optionnelle — vous pouvez importer le roster plus tard.</p>
      </div>

      {rows.length === 0 ? (
        <div className="space-y-4">
          {/* Drop zone */}
          <div
            onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))/5]'
                : 'border-gray-200 hover:border-[hsl(var(--primary))/50] hover:bg-gray-50'
            }`}
          >
            <CloudUpload className={`w-12 h-12 mx-auto mb-4 ${isDragging ? 'text-[hsl(var(--primary))]' : 'text-gray-300'}`} />
            <p className="text-base font-600 text-[hsl(var(--foreground))] mb-1">
              {isDragging ? 'Déposez le fichier ici' : 'Glissez-déposez votre fichier CSV'}
            </p>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mb-4">ou cliquez pour sélectionner</p>
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-600">
              <Upload className="w-4 h-4" /> Choisir un fichier
            </span>
            <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFileChange} className="hidden" />
          </div>

          {/* Sample download */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-600 text-blue-700">Format CSV requis</p>
                <p className="text-xs text-blue-600 mt-0.5">Colonnes: full_name, license_no, club, belt, category, gender, birth_date (optionnel), email (optionnel), phone (optionnel)</p>
              </div>
            </div>
            <button onClick={downloadSample} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-600 hover:bg-blue-700 transition-colors whitespace-nowrap">
              <Download className="w-3.5 h-3.5" /> Exemple CSV
            </button>
          </div>

          {/* Skip option */}
          <div className="text-center">
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Vous pouvez passer cette étape et importer le roster ultérieurement depuis la gestion de la compétition.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total', value: summary.total, cls: 'bg-gray-50 border-gray-200 text-gray-700' },
              { label: 'Valides', value: summary.ok, cls: 'bg-emerald-50 border-emerald-200 text-emerald-700' },
              { label: 'Erreurs', value: summary.errors, cls: 'bg-red-50 border-red-200 text-red-700' },
              { label: 'Conflits', value: summary.conflicts, cls: 'bg-amber-50 border-amber-200 text-amber-700' },
            ].map(s => (
              <div key={s.label} className={`rounded-xl border p-3 text-center ${s.cls}`}>
                <p className="text-2xl font-700">{s.value}</p>
                <p className="text-xs font-600 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          {/* File info + reset */}
          <div className="flex items-center justify-between bg-gray-50 rounded-xl border border-[hsl(var(--border))] px-4 py-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-600 text-[hsl(var(--foreground))]">{fileName}</span>
              <span className="text-xs text-[hsl(var(--muted-foreground))]">— {rows.length} lignes</span>
            </div>
            <button onClick={() => { setRows([]); setFileName(''); }} className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600 font-600">
              <X className="w-3.5 h-3.5" /> Supprimer
            </button>
          </div>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Rechercher par nom ou licence..."
                className={`${inputCls} pl-9`}
              />
            </div>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as RowStatus | 'all')} className={`${selectCls} sm:w-40`}>
              <option value="all">Tous les statuts</option>
              <option value="ok">Valides</option>
              <option value="error">Erreurs</option>
              <option value="conflict">Conflits</option>
            </select>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-xl border border-[hsl(var(--border))]">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-[hsl(var(--border))]">
                  <th className="text-left px-4 py-3 text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Athlète</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide hidden sm:table-cell">Licence</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide hidden md:table-cell">Club</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide hidden md:table-cell">Catégorie</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filteredRows.slice(0, 50).map(row => (
                  <tr key={row.rowIndex} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-600 text-[hsl(var(--foreground))]">{row.full_name || '—'}</p>
                      {row.conflicts.length > 0 && (
                        <p className="text-xs text-red-500 mt-0.5">{row.conflicts[0]}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <span className="font-mono text-xs text-[hsl(var(--muted-foreground))]">{row.license_no || '—'}</span>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-[hsl(var(--muted-foreground))]">{row.club_name || '—'}</td>
                    <td className="px-4 py-3 hidden md:table-cell text-[hsl(var(--muted-foreground))]">{row.category || '—'}</td>
                    <td className="px-4 py-3"><RosterStatusBadge status={row.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredRows.length > 50 && (
              <div className="px-4 py-3 bg-gray-50 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--muted-foreground))] text-center">
                Affichage des 50 premières lignes sur {filteredRows.length}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Step: Review & Launch ────────────────────────────────────────────────────

function StepReview({ form, rosterRows, onLaunch, launching }: {
  form: CompForm;
  rosterRows: RosterRow[];
  onLaunch: (launchNow: boolean) => void;
  launching: boolean;
}) {
  const meta = DISCIPLINE_META[form.discipline];
  const validRoster = rosterRows.filter(r => r.status === 'ok' || r.status === 'conflict');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-700 text-[hsl(var(--foreground))] mb-1">Récapitulatif & Lancement</h2>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Vérifiez les informations avant de créer et lancer la compétition.</p>
      </div>

      {/* Competition card */}
      <div className={`rounded-2xl border-2 p-6 ${meta.bg}`}>
        <div className="flex items-start gap-4">
          <div className={`w-12 h-12 rounded-xl flex items-center justify-center bg-white border border-current/20 shrink-0`}>
            <span className={meta.color}>{meta.icon}</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 className={`text-lg font-700 ${meta.color}`}>{form.name || 'Compétition sans nom'}</h3>
              <span className={`px-2 py-0.5 rounded-full text-xs font-600 bg-white/60 ${meta.color}`}>{form.discipline}</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-600 bg-white/60 ${meta.color}`}>{form.level}</span>
            </div>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">{form.organizer}</p>
          </div>
        </div>
      </div>

      {/* Summary grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Dates */}
        <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4 space-y-2">
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="w-4 h-4 text-[hsl(var(--primary))]" />
            <span className="text-sm font-700 text-[hsl(var(--foreground))]">Dates</span>
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[hsl(var(--muted-foreground))]">Début</span>
              <span className="font-600">{form.dateStart || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[hsl(var(--muted-foreground))]">Fin</span>
              <span className="font-600">{form.dateEnd || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[hsl(var(--muted-foreground))]">Clôture inscriptions</span>
              <span className="font-600">{form.registrationDeadline ? form.registrationDeadline.replace('T', ' ') : '—'}</span>
            </div>
          </div>
        </div>

        {/* Location */}
        <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4 space-y-2">
          <div className="flex items-center gap-2 mb-3">
            <MapPin className="w-4 h-4 text-[hsl(var(--primary))]" />
            <span className="text-sm font-700 text-[hsl(var(--foreground))]">Lieu</span>
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[hsl(var(--muted-foreground))]">Venue</span>
              <span className="font-600">{form.venue || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[hsl(var(--muted-foreground))]">Ville</span>
              <span className="font-600">{form.city || '—'}</span>
            </div>
          </div>
        </div>

        {/* Categories */}
        <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4">
          <div className="flex items-center gap-2 mb-3">
            <Tag className="w-4 h-4 text-[hsl(var(--primary))]" />
            <span className="text-sm font-700 text-[hsl(var(--foreground))]">Catégories ({form.categories.length})</span>
          </div>
          {form.categories.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Aucune catégorie configurée</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {form.categories.map(cat => (
                <span key={cat.id} className="px-2 py-1 rounded-lg bg-gray-100 text-xs font-600 text-[hsl(var(--foreground))]">
                  {cat.name || 'Sans nom'} {cat.gender !== 'Mixte' ? `(${cat.gender})` : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Roster */}
        <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4">
          <div className="flex items-center gap-2 mb-3">
            <Users className="w-4 h-4 text-[hsl(var(--primary))]" />
            <span className="text-sm font-700 text-[hsl(var(--foreground))]">Roster</span>
          </div>
          {rosterRows.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Aucun roster importé (optionnel)</p>
          ) : (
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[hsl(var(--muted-foreground))]">Total lignes</span>
                <span className="font-600">{rosterRows.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[hsl(var(--muted-foreground))]">Valides</span>
                <span className="font-600 text-emerald-600">{validRoster.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[hsl(var(--muted-foreground))]">Erreurs</span>
                <span className="font-600 text-red-500">{rosterRows.filter(r => r.status === 'error').length}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Requirements */}
      <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4">
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-[hsl(var(--primary))]" />
          <span className="text-sm font-700 text-[hsl(var(--foreground))]">Conditions</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {form.requireLicence && <span className="px-2 py-1 rounded-lg bg-green-50 text-green-700 text-xs font-600">Licence requise</span>}
          {form.requireMedicalCert && <span className="px-2 py-1 rounded-lg bg-green-50 text-green-700 text-xs font-600">Certificat médical requis</span>}
          {form.requireFederalInsurance && <span className="px-2 py-1 rounded-lg bg-green-50 text-green-700 text-xs font-600">Assurance fédérale requise</span>}
          {form.isPublic && <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-600">Compétition publique</span>}
          {form.lateRegistrationAllowed && <span className="px-2 py-1 rounded-lg bg-orange-50 text-orange-700 text-xs font-600">Inscriptions tardives autorisées</span>}
        </div>
      </div>

      {/* Launch actions */}
      <div className="bg-gradient-to-br from-gray-50 to-gray-100 rounded-2xl border border-[hsl(var(--border))] p-6 space-y-4">
        <h3 className="text-base font-700 text-[hsl(var(--foreground))]">Choisir le mode de création</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onLaunch(false)}
            disabled={launching}
            className="flex flex-col items-start gap-2 p-4 rounded-xl bg-white border-2 border-[hsl(var(--border))] hover:border-[hsl(var(--primary))/50] transition-all text-left disabled:opacity-50"
          >
            <div className="flex items-center gap-2">
              <Save className="w-5 h-5 text-gray-500" />
              <span className="font-700 text-[hsl(var(--foreground))]">Enregistrer en brouillon</span>
            </div>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Créer la compétition en mode brouillon. Les inscriptions ne seront pas encore ouvertes.</p>
          </button>
          <button
            type="button"
            onClick={() => onLaunch(true)}
            disabled={launching}
            className="flex flex-col items-start gap-2 p-4 rounded-xl bg-[hsl(var(--primary))] text-white border-2 border-transparent hover:opacity-90 transition-all text-left disabled:opacity-50"
          >
            <div className="flex items-center gap-2">
              {launching ? <Loader2 className="w-5 h-5 animate-spin" /> : <Rocket className="w-5 h-5" />}
              <span className="font-700">Lancer maintenant</span>
            </div>
            <p className="text-xs text-white/80">Créer et publier immédiatement. Les inscriptions seront ouvertes aux athlètes.</p>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const INITIAL_FORM: CompForm = {
  name: '',
  discipline: 'Kyorugi',
  level: 'National',
  dateStart: '',
  dateEnd: '',
  registrationDeadline: '',
  lateRegistrationAllowed: false,
  venue: '',
  city: '',
  address: '',
  organizer: '',
  description: '',
  globalCapacity: '',
  categories: [],
  requireMedicalCert: true,
  requireLicence: true,
  requireFederalInsurance: true,
  contactEmail: '',
  contactPhone: '',
  isPublic: true,
};

export default function AdminCompetitionLaunchPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'staff']);
  const { profile } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [currentStep, setCurrentStep] = useState<WizardStep>('discipline');
  const [form, setForm] = useState<CompForm>(INITIAL_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [rosterRows, setRosterRows] = useState<RosterRow[]>([]);
  const [rosterFileName, setRosterFileName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [createdCompId, setCreatedCompId] = useState<string | null>(null);

  const stepIndex = WIZARD_STEPS.findIndex(s => s.key === currentStep);

  const handleFormChange = useCallback((field: keyof CompForm, value: string | boolean) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setErrors(prev => { const n = { ...prev }; delete n[field as string]; return n; });
  }, []);

  const handleDisciplineChange = useCallback((d: Discipline) => {
    setForm(prev => ({ ...prev, discipline: d, categories: [] }));
  }, []);

  const handleAddCategory = useCallback(() => {
    setForm(prev => ({
      ...prev,
      categories: [...prev.categories, newCategory(prev.discipline)],
    }));
  }, []);

  const handleUpdateCategory = useCallback((id: string, field: keyof EventCategory, value: string) => {
    setForm(prev => ({
      ...prev,
      categories: prev.categories.map(c => c.id === id ? { ...c, [field]: value } : c),
    }));
  }, []);

  const handleRemoveCategory = useCallback((id: string) => {
    setForm(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
  }, []);

  const validateStep = (step: WizardStep): boolean => {
    const newErrors: Record<string, string> = {};
    if (step === 'info') {
      if (!form.name.trim()) newErrors.name = 'Nom requis';
      if (!form.organizer.trim()) newErrors.organizer = 'Organisateur requis';
      if (!form.dateStart) newErrors.dateStart = 'Date de début requise';
      if (!form.dateEnd) newErrors.dateEnd = 'Date de fin requise';
      if (!form.registrationDeadline) newErrors.registrationDeadline = 'Date de clôture requise';
      if (!form.venue.trim()) newErrors.venue = 'Venue requise';
      if (!form.city.trim()) newErrors.city = 'Ville requise';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const goNext = () => {
    if (!validateStep(currentStep)) return;
    const idx = WIZARD_STEPS.findIndex(s => s.key === currentStep);
    if (idx < WIZARD_STEPS.length - 1) {
      setCurrentStep(WIZARD_STEPS[idx + 1].key);
    }
  };

  const goPrev = () => {
    const idx = WIZARD_STEPS.findIndex(s => s.key === currentStep);
    if (idx > 0) setCurrentStep(WIZARD_STEPS[idx - 1].key);
  };

  const handleLaunch = async (launchNow: boolean) => {
    setLaunching(true);
    try {
      // 1. Create competition
      const { data: comp, error: compError } = await supabase
        .from('competitions')
        .insert({
          name: form.name,
          comp_type: form.discipline,
          level: form.level,
          date_start: form.dateStart,
          date_end: form.dateEnd,
          registration_deadline: form.registrationDeadline || null,
          venue: form.venue,
          city: form.city,
          address: form.address || null,
          organizer: form.organizer,
          staging_notes: form.description || null,
          capacity: form.globalCapacity ? parseInt(form.globalCapacity) : null,
          require_medical_cert: form.requireMedicalCert,
          require_licence: form.requireLicence,
          require_federal_insurance: form.requireFederalInsurance,
          contact_email: form.contactEmail || null,
          contact_phone: form.contactPhone || null,
          is_public: form.isPublic,
          published: launchNow,
          staging_status: launchNow ? 'open' : 'draft',
          status: 'à venir',
          created_by: profile?.id || null,
        })
        .select('id')
        .single();

      if (compError) throw compError;
      const compId = comp.id;
      setCreatedCompId(compId);

      // 2. Create categories
      if (form.categories.length > 0) {
        const catInserts = form.categories
          .filter(c => c.name.trim())
          .map(c => ({
            competition_id: compId,
            name: c.name,
            gender: c.gender,
            age_group: c.ageGroup,
            bracket_format: c.bracketFormat,
            max_participants: c.maxParticipants ? parseInt(c.maxParticipants) : null,
            entry_fee: c.entryFee ? parseFloat(c.entryFee) : null,
          }));

        if (catInserts.length > 0) {
          const { error: catError } = await supabase.from('competition_categories').insert(catInserts);
          if (catError) console.warn('Categories insert error:', catError.message);
        }
      }

      // 3. Import roster (valid rows only)
      if (rosterRows.length > 0) {
        const validRows = rosterRows.filter(r => r.selected && (r.status === 'ok' || r.status === 'conflict'));
        if (validRows.length > 0) {
          const rosterInserts = validRows.map(r => ({
            competition_id: compId,
            full_name: r.full_name,
            license_no: r.license_no,
            club_name: r.club_name,
            belt: r.belt,
            category: r.category,
            gender: r.gender,
            birth_date: r.birth_date || null,
            email: r.email || null,
            phone: r.phone || null,
            import_status: r.status,
          }));

          const { error: rosterError } = await supabase
            .from('competition_roster_imports')
            .insert(rosterInserts);
          if (rosterError) console.warn('Roster insert warning:', rosterError.message);
        }
      }

      addToast({
        type: 'success',
        message: launchNow
          ? `Compétition "${form.name}" créée et lancée avec succès !`
          : `Compétition "${form.name}" enregistrée en brouillon.`,
      });

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur lors de la création';
      addToast({ type: 'error', message });
    } finally {
      setLaunching(false);
    }
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-[hsl(var(--background))]">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--primary))]" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // Success state
  if (createdCompId) {
    return (
      <div className="min-h-screen bg-[hsl(var(--background))]">
        <TopBar />
        <ToastContainer toasts={toasts} removeToast={removeToast} />
        <div className="max-w-2xl mx-auto px-4 py-16 text-center">
          <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <h1 className="text-2xl font-700 text-[hsl(var(--foreground))] mb-2">Compétition créée !</h1>
          <p className="text-[hsl(var(--muted-foreground))] mb-8">
            La compétition <strong>"{form.name}"</strong> a été créée avec succès.
            {form.categories.length > 0 && ` ${form.categories.length} catégorie(s) configurée(s).`}
            {rosterRows.filter(r => r.status === 'ok').length > 0 && ` ${rosterRows.filter(r => r.status === 'ok').length} athlète(s) importé(s).`}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/competition-setup" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-white font-600 text-sm hover:opacity-90 transition-opacity">
              <Settings className="w-4 h-4" /> Gérer la compétition
            </Link>
            <button
              onClick={() => { setForm(INITIAL_FORM); setRosterRows([]); setRosterFileName(''); setCreatedCompId(null); setCurrentStep('discipline'); }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[hsl(var(--border))] text-[hsl(var(--foreground))] font-600 text-sm hover:bg-gray-50 transition-colors"
            >
              <Plus className="w-4 h-4" /> Nouvelle compétition
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Link href="/competition-setup" className="p-2 rounded-xl hover:bg-gray-100 transition-colors">
            <ArrowLeft className="w-5 h-5 text-[hsl(var(--muted-foreground))]" />
          </Link>
          <div>
            <h1 className="text-2xl font-700 text-[hsl(var(--foreground))]">Créer une compétition</h1>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Configurez et lancez une nouvelle compétition en quelques étapes</p>
          </div>
        </div>

        {/* Wizard stepper */}
        <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm px-6 py-4">
          <div className="flex items-center justify-between gap-1 overflow-x-auto">
            {WIZARD_STEPS.map((step, index) => {
              const isDone = index < stepIndex;
              const isCurrent = index === stepIndex;
              return (
                <React.Fragment key={step.key}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isDone) setCurrentStep(step.key);
                    }}
                    disabled={!isDone && !isCurrent}
                    className="flex flex-col items-center gap-1.5 min-w-[64px] disabled:cursor-default"
                  >
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all ${
                      isDone
                        ? 'bg-green-500 border-green-500 text-white cursor-pointer hover:bg-green-600'
                        : isCurrent
                        ? 'bg-[hsl(var(--primary))] border-transparent text-white shadow-md'
                        : 'bg-gray-100 border-gray-200 text-gray-400'
                    }`}>
                      {isDone ? <CheckCircle2 className="w-4 h-4" /> : step.icon}
                    </div>
                    <span className={`text-xs font-600 text-center leading-tight ${
                      isCurrent ? 'text-[hsl(var(--primary))]' : isDone ? 'text-green-600' : 'text-gray-400'
                    }`}>
                      {step.label}
                    </span>
                  </button>
                  {index < WIZARD_STEPS.length - 1 && (
                    <div className={`flex-1 h-0.5 mx-1 rounded-full transition-all ${
                      index < stepIndex ? 'bg-green-400' : 'bg-gray-200'
                    }`} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Step content */}
        <div className="min-h-[400px]">
          {currentStep === 'discipline' && (
            <StepDiscipline discipline={form.discipline} onChange={handleDisciplineChange} />
          )}
          {currentStep === 'info' && (
            <StepInfo form={form} onChange={handleFormChange} errors={errors} />
          )}
          {currentStep === 'categories' && (
            <StepCategories
              form={form}
              onAddCategory={handleAddCategory}
              onUpdateCategory={handleUpdateCategory}
              onRemoveCategory={handleRemoveCategory}
            />
          )}
          {currentStep === 'roster' && (
            <StepRoster
              rows={rosterRows}
              setRows={setRosterRows}
              fileName={rosterFileName}
              setFileName={setRosterFileName}
              isDragging={isDragging}
              setIsDragging={setIsDragging}
            />
          )}
          {currentStep === 'review' && (
            <StepReview
              form={form}
              rosterRows={rosterRows}
              onLaunch={handleLaunch}
              launching={launching}
            />
          )}
        </div>

        {/* Navigation */}
        {currentStep !== 'review' && (
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={goPrev}
              disabled={stepIndex === 0}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-600 text-[hsl(var(--foreground))] hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-4 h-4" /> Précédent
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[hsl(var(--muted-foreground))]">
                Étape {stepIndex + 1} / {WIZARD_STEPS.length}
              </span>
            </div>
            <button
              type="button"
              onClick={goNext}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-600 hover:opacity-90 transition-opacity"
            >
              {currentStep === 'roster' ? 'Récapitulatif' : 'Suivant'} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
