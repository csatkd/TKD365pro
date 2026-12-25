'use client';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Users, Clock, Shield, Plus, Trash2, Save, Send, ChevronDown, ChevronUp, ArrowLeft, CheckCircle2, AlertCircle, Swords, Star, Layers, Info, Hash, Tag, Globe, FileText, ToggleLeft, ToggleRight, GripVertical, Lock, Radio, Flag, PlayCircle, RefreshCw, Zap } from 'lucide-react';
import type { RuleProfileRecord } from '@/lib/competitionRuleProfiles';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type BracketFormat = 'Élimination directe' | 'Double élimination' | 'Round Robin' | 'Poules + Élimination' | 'Individuel classé';
type CompLevel = 'National' | 'Régional' | 'Local' | 'International' | 'Interclubs';
type CompStatus = 'draft' | 'open' | 'closed' | 'live' | 'completed';

interface EventCategory {
  id: string;
  name: string;
  gender: 'M' | 'F' | 'Mixte';
  ageGroup: string;
  bracketFormat: BracketFormat;
  maxParticipants: string;
  entryFee: string;
  registrationDeadline: string;
}

interface SetupForm {
  name: string;
  discipline: Discipline;
  level: CompLevel;
  dateStart: string;
  dateEnd: string;
  registrationDeadline: string;
  lateRegistrationAllowed: boolean;
  lateRegistrationDeadline: string;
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
  status: CompStatus;
  isPublic: boolean;
  ruleSource: 'wt' | 'local';
  ruleProfileId: string;
  localRulesNote: string;
  ruleSourceUrl: string;
  kyorugiMatchFormat: 'standard' | 'best_of_three';
}

// ─── Status Workflow Config ───────────────────────────────────────────────────

interface StatusConfig {
  label: string;
  description: string;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: React.ReactNode;
  stepColor: string;
}

const STATUS_CONFIG: Record<CompStatus, StatusConfig> = {
  draft: {
    label: 'Brouillon',
    description: 'Compétition en cours de configuration',
    color: 'text-gray-600',
    bgColor: 'bg-gray-100',
    borderColor: 'border-gray-300',
    icon: <FileText className="w-4 h-4" />,
    stepColor: 'bg-gray-400',
  },
  open: {
    label: 'Ouvert',
    description: 'Inscriptions athlètes ouvertes',
    color: 'text-green-700',
    bgColor: 'bg-green-50',
    borderColor: 'border-green-300',
    icon: <CheckCircle2 className="w-4 h-4" />,
    stepColor: 'bg-green-500',
  },
  closed: {
    label: 'Fermé',
    description: 'Inscriptions clôturées',
    color: 'text-orange-700',
    bgColor: 'bg-orange-50',
    borderColor: 'border-orange-300',
    icon: <Lock className="w-4 h-4" />,
    stepColor: 'bg-orange-500',
  },
  live: {
    label: 'En cours',
    description: 'Compétition en direct',
    color: 'text-red-700',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-300',
    icon: <Radio className="w-4 h-4" />,
    stepColor: 'bg-red-500',
  },
  completed: {
    label: 'Terminé',
    description: 'Compétition terminée',
    color: 'text-blue-700',
    bgColor: 'bg-blue-50',
    borderColor: 'border-blue-300',
    icon: <Flag className="w-4 h-4" />,
    stepColor: 'bg-blue-600',
  },
};

const STATUS_ORDER: CompStatus[] = ['draft', 'open', 'closed', 'live', 'completed'];

interface WorkflowAction {
  label: string;
  targetStatus: CompStatus;
  icon: React.ReactNode;
  style: string;
  confirmMessage: string;
}

const WORKFLOW_ACTIONS: Record<CompStatus, WorkflowAction[]> = {
  draft: [
    {
      label: 'Publier & Ouvrir les inscriptions',
      targetStatus: 'open',
      icon: <Send className="w-4 h-4" />,
      style: 'bg-green-600 hover:bg-green-700 text-white',
      confirmMessage: 'Publier la compétition et ouvrir les inscriptions aux athlètes ?',
    },
  ],
  open: [
    {
      label: 'Clôturer les inscriptions',
      targetStatus: 'closed',
      icon: <Lock className="w-4 h-4" />,
      style: 'bg-orange-500 hover:bg-orange-600 text-white',
      confirmMessage: 'Clôturer les inscriptions ? Les athlètes ne pourront plus s\'inscrire.',
    },
  ],
  closed: [
    {
      label: 'Lancer la compétition',
      targetStatus: 'live',
      icon: <Radio className="w-4 h-4" />,
      style: 'bg-red-600 hover:bg-red-700 text-white',
      confirmMessage: 'Démarrer la compétition en direct ?',
    },
    {
      label: 'Réouvrir les inscriptions',
      targetStatus: 'open',
      icon: <CheckCircle2 className="w-4 h-4" />,
      style: 'bg-green-600 hover:bg-green-700 text-white',
      confirmMessage: 'Réouvrir les inscriptions aux athlètes ?',
    },
  ],
  live: [
    {
      label: 'Terminer la compétition',
      targetStatus: 'completed',
      icon: <Flag className="w-4 h-4" />,
      style: 'bg-blue-600 hover:bg-blue-700 text-white',
      confirmMessage: 'Marquer la compétition comme terminée ?',
    },
  ],
  completed: [],
};

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];

const DISCIPLINE_META: Record<Discipline, { icon: React.ReactNode; color: string; active: string; desc: string }> = {
  Kyorugi: {
    icon: <Swords className="w-4 h-4" />,
    color: 'bg-orange-50 border-orange-200 text-orange-700',
    active: 'bg-orange-500 text-white border-transparent shadow-md',
    desc: 'Combat — catégories de poids',
  },
  Poomsae: {
    icon: <Star className="w-4 h-4" />,
    color: 'bg-blue-50 border-blue-200 text-blue-700',
    active: 'bg-blue-600 text-white border-transparent shadow-md',
    desc: 'Formes — individuel & équipe',
  },
  Casse: {
    icon: <Layers className="w-4 h-4" />,
    color: 'bg-purple-50 border-purple-200 text-purple-700',
    active: 'bg-purple-600 text-white border-transparent shadow-md',
    desc: 'Cassage — vitesse & puissance',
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
    registrationDeadline: '',
  };
}

// ─── Shared Styles ────────────────────────────────────────────────────────────

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;
const errorCls = "text-xs text-red-500 mt-1 flex items-center gap-1";

// ─── Status Stepper ───────────────────────────────────────────────────────────

function StatusStepper({ currentStatus }: { currentStatus: CompStatus }) {
  const currentIndex = STATUS_ORDER.indexOf(currentStatus);
  return (
    <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm px-6 py-4">
      <div className="flex items-center justify-between gap-1 overflow-x-auto">
        {STATUS_ORDER.map((status, index) => {
          const config = STATUS_CONFIG[status];
          const isDone = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isPending = index > currentIndex;
          return (
            <React.Fragment key={status}>
              <div className="flex flex-col items-center gap-1.5 min-w-[72px]">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all ${
                  isDone
                    ? 'bg-green-500 border-green-500 text-white'
                    : isCurrent
                    ? `${config.stepColor} border-transparent text-white shadow-md`
                    : 'bg-gray-100 border-gray-200 text-gray-400'
                }`}>
                  {isDone ? <CheckCircle2 className="w-4 h-4" /> : config.icon}
                </div>
                <span className={`text-xs font-600 text-center leading-tight ${
                  isCurrent ? config.color : isDone ? 'text-green-600' : 'text-gray-400'
                }`}>
                  {config.label}
                </span>
              </div>
              {index < STATUS_ORDER.length - 1 && (
                <div className={`flex-1 h-0.5 mx-1 rounded-full transition-all ${
                  index < currentIndex ? 'bg-green-400' : 'bg-gray-200'
                }`} />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ─── Status Banner ────────────────────────────────────────────────────────────

function StatusBanner({ status, onTransition, transitioning }: {
  status: CompStatus;
  onTransition: (action: WorkflowAction) => void;
  transitioning: boolean;
}) {
  const config = STATUS_CONFIG[status];
  const actions = WORKFLOW_ACTIONS[status];

  const bannerBg: Record<CompStatus, string> = {
    draft: 'bg-gray-50 border-gray-200',
    open: 'bg-green-50 border-green-200',
    closed: 'bg-orange-50 border-orange-200',
    live: 'bg-red-50 border-red-200',
    completed: 'bg-blue-50 border-blue-200',
  };

  return (
    <div className={`rounded-2xl border px-5 py-4 flex flex-wrap items-center justify-between gap-4 ${bannerBg[status]}`}>
      <div className="flex items-center gap-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${config.bgColor} ${config.color} border ${config.borderColor}`}>
          {config.icon}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-sm font-700 ${config.color}`}>{config.label}</span>
            {status === 'live' && (
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500 text-white text-xs font-600 animate-pulse">
                <Radio className="w-3 h-3" /> LIVE
              </span>
            )}
          </div>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">{config.description}</p>
        </div>
      </div>

      {actions.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {actions.map((action) => (
            <button
              key={action.targetStatus}
              type="button"
              onClick={() => onTransition(action)}
              disabled={transitioning}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all disabled:opacity-50 ${action.style}`}
            >
              {action.icon}
              {transitioning ? 'En cours…' : action.label}
            </button>
          ))}
        </div>
      )}

      {status === 'completed' && (
        <div className="flex items-center gap-2 text-blue-600 text-sm font-600">
          <Flag className="w-4 h-4" />
          Compétition terminée
        </div>
      )}
    </div>
  );
}

// ─── Section Wrapper ──────────────────────────────────────────────────────────

function Section({ title, icon, badge, children, collapsible = false, defaultOpen = true }: {
  title: string; icon: React.ReactNode; badge?: string; children: React.ReactNode;
  collapsible?: boolean; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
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
          {badge && (
            <span className="px-2 py-0.5 rounded-full bg-[hsl(var(--primary))/10] text-[hsl(var(--primary))] text-xs font-600">{badge}</span>
          )}
        </div>
        {collapsible && (open ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />)}
      </button>
      {open && <div className="p-6">{children}</div>}
    </div>
  );
}

// ─── Field ────────────────────────────────────────────────────────────────────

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
      {error && <p className={errorCls}><AlertCircle className="w-3 h-3" />{error}</p>}
    </div>
  );
}

// ─── Toggle ───────────────────────────────────────────────────────────────────

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2.5 group"
    >
      {checked
        ? <ToggleRight className="w-5 h-5 text-[hsl(var(--primary))]" />
        : <ToggleLeft className="w-5 h-5 text-gray-400" />}
      <span className="text-sm text-[hsl(var(--foreground))]">{label}</span>
    </button>
  );
}

// ─── Category Row ─────────────────────────────────────────────────────────────

function CategoryRow({ cat, index, discipline, onUpdate, onRemove }: {
  cat: EventCategory; index: number; discipline: Discipline;
  onUpdate: (id: string, field: keyof EventCategory, value: string) => void;
  onRemove: (id: string) => void;
}) {
  const suggestions = getCatSuggestions(discipline);
  const formats = BRACKET_FORMATS[discipline];
  const listId = `cat-list-${cat.id}`;

  return (
    <div className="bg-gray-50 rounded-xl border border-[hsl(var(--border))] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <GripVertical className="w-4 h-4 text-gray-300" />
          <span className="text-xs font-700 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">
            Épreuve {index + 1}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onRemove(cat.id)}
          className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
          aria-label="Supprimer l'épreuve"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* Name */}
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="text-xs font-600 text-gray-500 mb-1 block">Nom de l'épreuve *</label>
          <input
            list={listId}
            value={cat.name}
            onChange={e => onUpdate(cat.id, 'name', e.target.value)}
            placeholder="ex: Senior -68kg"
            className={inputCls}
          />
          <datalist id={listId}>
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

        {/* Bracket Format */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Format tableau</label>
          <select value={cat.bracketFormat} onChange={e => onUpdate(cat.id, 'bracketFormat', e.target.value)} className={selectCls}>
            {formats.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>

        {/* Max Participants */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">
            <span className="flex items-center gap-1"><Users className="w-3 h-3" />Capacité max</span>
          </label>
          <input
            type="number" min="1" max="512"
            value={cat.maxParticipants}
            onChange={e => onUpdate(cat.id, 'maxParticipants', e.target.value)}
            placeholder="ex: 32"
            className={inputCls}
          />
        </div>

        {/* Entry Fee */}
        <div>
          <label className="text-xs font-600 text-gray-500 mb-1 block">Frais d'inscription (FCFA)</label>
          <input
            type="number" min="0" step="500"
            value={cat.entryFee}
            onChange={e => onUpdate(cat.id, 'entryFee', e.target.value)}
            placeholder="ex: 5000"
            className={inputCls}
          />
        </div>

        {/* Per-category deadline */}
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="text-xs font-600 text-gray-500 mb-1 block">
            <span className="flex items-center gap-1"><Clock className="w-3 h-3" />Date limite d'inscription spécifique (optionnel)</span>
          </label>
          <input
            type="datetime-local"
            value={cat.registrationDeadline}
            onChange={e => onUpdate(cat.id, 'registrationDeadline', e.target.value)}
            className={inputCls}
          />
        </div>
      </div>
    </div>
  );
}

// ─── Confirm Dialog ───────────────────────────────────────────────────────────

function ConfirmDialog({ message, onConfirm, onCancel }: {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-[hsl(var(--border))] max-w-sm w-full p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5 text-orange-500" />
          </div>
          <div>
            <h3 className="text-base font-700 text-[hsl(var(--foreground))]">Confirmer l'action</h3>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">{message}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-600 text-[hsl(var(--foreground))] hover:bg-gray-50 transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-600 hover:opacity-90 transition-opacity"
          >
            Confirmer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionSetupPage() {
  const { addToast, toasts, removeToast } = useToast();
  const { profile, role } = useAuth();
  const supabase = createClient();

  const [saving, setSaving] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingAction, setPendingAction] = useState<WorkflowAction | null>(null);
  const [savedCompId, setSavedCompId] = useState<string | null>(null);
  const [initializingWorkflow, setInitializingWorkflow] = useState(false);
  const [workflowInitialized, setWorkflowInitialized] = useState(false);
  const [ruleProfiles, setRuleProfiles] = useState<RuleProfileRecord[]>([]);
  const [ruleProfileSchemaReady, setRuleProfileSchemaReady] = useState(false);
  const [ruleProfileLoadError, setRuleProfileLoadError] = useState('');

  const [form, setForm] = useState<SetupForm>({
    name: '',
    discipline: 'Kyorugi',
    level: 'National',
    dateStart: '',
    dateEnd: '',
    registrationDeadline: '',
    lateRegistrationAllowed: false,
    lateRegistrationDeadline: '',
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
    status: 'draft',
    isPublic: false,
    ruleSource: 'wt',
    ruleProfileId: '',
    localRulesNote: '',
    ruleSourceUrl: '',
    kyorugiMatchFormat: 'standard',
  });

  // ── Role guard ────────────────────────────────────────────────────────────────

  const isFederationRole = role === 'federation' || role === 'ligue' || profile?.isSuperAdmin;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from('competition_rule_profiles')
        .select('id, discipline, version, effective_on, source_url, amendment_url, rules, status, last_checked_at')
        .order('effective_on', { ascending: false });
      if (cancelled) return;
      if (error) {
        setRuleProfileSchemaReady(false);
        setRuleProfileLoadError(`Profils WT non disponibles : ${error.message}. Appliquez la migration de versionnement des règles avant d’ouvrir une compétition WT.`);
        return;
      }
      const loadedProfiles = (data || []) as RuleProfileRecord[];
      setRuleProfiles(loadedProfiles);
      setRuleProfileSchemaReady(true);
      setRuleProfileLoadError('');
      setForm(current => {
        if (current.ruleSource !== 'wt' || current.ruleProfileId) return current;
        const active = loadedProfiles.find(item => item.discipline === current.discipline && item.status === 'active');
        return active ? { ...current, ruleProfileId: active.id } : current;
      });
    })();
    return () => { cancelled = true; };
  }, []);

  // ── Helpers ───────────────────────────────────────────────────────────────────

  const setField = useCallback(<K extends keyof SetupForm>(key: K, value: SetupForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setErrors(prev => { const n = { ...prev }; delete n[key as string]; return n; });
  }, []);

  const addCategory = () => {
    setForm(prev => ({ ...prev, categories: [...prev.categories, newCategory(prev.discipline)] }));
  };

  const updateCategory = (id: string, field: keyof EventCategory, value: string) => {
    setForm(prev => ({
      ...prev,
      categories: prev.categories.map(c => c.id === id ? { ...c, [field]: value } : c),
    }));
  };

  const removeCategory = (id: string) => {
    setForm(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
  };

  const switchDiscipline = (d: Discipline) => {
    const activeProfile = ruleProfiles.find(item => item.discipline === d && item.status === 'active');
    setForm(prev => ({
      ...prev,
      discipline: d,
      ruleSource: d === 'Casse' ? 'local' : 'wt',
      ruleProfileId: d === 'Casse' ? '' : (activeProfile?.id ?? ''),
      localRulesNote: d === 'Casse' ? 'Barème local de Casse validé pour cet événement.' : '',
      ruleSourceUrl: '',
      kyorugiMatchFormat: 'standard',
      categories: prev.categories.map(c => ({ ...c, bracketFormat: BRACKET_FORMATS[d][0] })),
    }));
  };

  const buildRulePayload = () => {
    if (!ruleProfileSchemaReady) {
      if (form.ruleSource === 'wt') {
        throw new Error('La migration des profils de règles doit être appliquée avant de créer une compétition WT.');
      }
      return {};
    }
    if (form.ruleSource === 'wt') {
      const profile = ruleProfiles.find(item =>
        item.id === form.ruleProfileId
        && item.discipline === form.discipline
        && item.status === 'active',
      );
      if (!profile) throw new Error('Sélectionnez un profil WT actif correspondant à la discipline.');
      return {
        rule_source: 'wt' as const,
        rule_profile_id: profile.id,
        rule_source_url: profile.source_url,
        local_rules_note: null,
        kyorugi_match_format: form.discipline === 'Kyorugi' ? form.kyorugiMatchFormat : 'standard',
      };
    }
    if (!form.localRulesNote.trim()) {
      throw new Error('Décrivez le règlement local appliqué à cette compétition.');
    }
    return {
      rule_source: 'local' as const,
      rule_profile_id: null,
      rule_source_url: form.ruleSourceUrl.trim() || null,
      local_rules_note: form.localRulesNote.trim(),
      kyorugi_match_format: form.discipline === 'Kyorugi' ? form.kyorugiMatchFormat : 'standard',
    };
  };

  // ── Validation ────────────────────────────────────────────────────────────────

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom est requis';
    if (!form.dateStart) errs.dateStart = 'La date de début est requise';
    if (!form.dateEnd) errs.dateEnd = 'La date de fin est requise';
    if (form.dateStart && form.dateEnd && form.dateEnd < form.dateStart)
      errs.dateEnd = 'La date de fin doit être après la date de début';
    if (!form.registrationDeadline) errs.registrationDeadline = 'La date limite d\'inscription est requise';
    if (form.registrationDeadline && form.dateStart && form.registrationDeadline > form.dateStart)
      errs.registrationDeadline = 'La date limite doit être avant la date de début';
    if (!form.city.trim()) errs.city = 'La ville est requise';
    if (!form.venue.trim()) errs.venue = 'Le lieu est requis';
    if (ruleProfileSchemaReady && form.ruleSource === 'wt' && !form.ruleProfileId)
      errs.ruleProfileId = 'Sélectionnez un profil WT actif pour cette discipline';
    if (ruleProfileSchemaReady && form.ruleSource === 'local' && !form.localRulesNote.trim())
      errs.localRulesNote = 'Décrivez le règlement local de cette compétition';
    if (form.categories.length === 0) errs.categories = 'Ajoutez au moins une épreuve';
    form.categories.forEach((c, i) => {
      if (!c.name.trim()) errs[`cat_name_${i}`] = `Épreuve ${i + 1}: nom requis`;
      if (c.maxParticipants && parseInt(c.maxParticipants) < 1)
        errs[`cat_cap_${i}`] = `Épreuve ${i + 1}: capacité invalide`;
    });
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── DB status mapping ─────────────────────────────────────────────────────────

  const toDbStatus = (s: CompStatus): string => {
    const map: Record<CompStatus, string> = {
      draft: 'draft',
      open: 'upcoming',
      closed: 'registration_closed',
      live: 'ongoing',
      completed: 'completed',
    };
    return map[s];
  };

  // ── Save draft ────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!validate()) {
      addToast('Veuillez corriger les erreurs avant de continuer.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        comp_type: form.discipline,
        level: form.level,
        date_start: form.dateStart || null,
        date_end: form.dateEnd || null,
        registration_deadline: form.registrationDeadline || null,
        location: form.venue.trim() || null,
        city: form.city.trim() || null,
        organizer: form.organizer.trim() || null,
        capacity: form.globalCapacity ? parseInt(form.globalCapacity) : null,
        status: toDbStatus(form.status),
        is_public: form.isPublic,
        contact_email: form.contactEmail.trim() || null,
        contact_phone: form.contactPhone.trim() || null,
        require_medical_cert: form.requireMedicalCert,
        require_licence: form.requireLicence,
        require_federal_insurance: form.requireFederalInsurance,
        created_by: profile?.id ?? null,
        ...buildRulePayload(),
      } as any;

      if (savedCompId) {
        const { error } = await supabase.from('competitions').update(payload).eq('id', savedCompId);
        if (error) throw error;

        // Notify registered athletes of competition details update (only if already published)
        if (form.status === 'open' || form.status === 'closed') {
          const updatedFields: { label: string; newValue: string }[] = [];
          if (form.dateStart) updatedFields.push({ label: 'Date de début', newValue: form.dateStart });
          if (form.venue) updatedFields.push({ label: 'Lieu', newValue: form.venue });
          if (form.city) updatedFields.push({ label: 'Ville', newValue: form.city });
          if (form.registrationDeadline) updatedFields.push({ label: 'Clôture inscriptions', newValue: form.registrationDeadline });

          if (updatedFields.length > 0) {
            fetch('/api/email/competition-update', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                competitionName: form.name.trim(),
                competitionId: savedCompId,
                updatedFields,
                updateType: 'details',
                notifyAllRegistered: true,
              }),
            }).catch(() => {/* silent — email is best-effort */});
          }
        }
      } else {
        const { data: comp, error: compErr } = await supabase
          .from('competitions').insert(payload).select('id').single();
        if (compErr) throw compErr;
        if (comp?.id) {
          setSavedCompId(comp.id);
          if (form.categories.length > 0) {
            const catPayload = form.categories.map(c => ({
              competition_id: comp.id,
              name: c.name.trim(),
              gender: c.gender,
              age_group: c.ageGroup,
              bracket_type: c.bracketFormat,
              max_participants: c.maxParticipants ? parseInt(c.maxParticipants) : null,
              entry_fee: c.entryFee ? parseFloat(c.entryFee) : null,
              registration_deadline: c.registrationDeadline || null,
              is_active: true,
            }));
            await supabase.from('competition_categories').insert(catPayload);
          }
        }
      }
      addToast('Brouillon sauvegardé.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde';
      addToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Workflow transition ───────────────────────────────────────────────────────

  const handleTransitionRequest = (action: WorkflowAction) => {
    // If not yet saved, validate first
    if (!savedCompId && !validate()) {
      addToast('Veuillez corriger les erreurs et sauvegarder d\'abord.', 'error');
      return;
    }
    setPendingAction(action);
  };

  const confirmTransition = async () => {
    if (!pendingAction) return;
    setTransitioning(true);
    setPendingAction(null);
    try {
      const newStatus = pendingAction.targetStatus;
      let resolvedCompId: string | null = savedCompId;

      // If not saved yet, save first then transition
      if (!savedCompId) {
        if (!validate()) {
          addToast('Veuillez corriger les erreurs avant de continuer.', 'error');
          setTransitioning(false);
          return;
        }
        const payload = {
          name: form.name.trim(),
          comp_type: form.discipline,
          level: form.level,
          date_start: form.dateStart || null,
          date_end: form.dateEnd || null,
          registration_deadline: form.registrationDeadline || null,
          location: form.venue.trim() || null,
          city: form.city.trim() || null,
          organizer: form.organizer.trim() || null,
          capacity: form.globalCapacity ? parseInt(form.globalCapacity) : null,
          status: toDbStatus(newStatus),
          is_public: newStatus === 'open' ? true : form.isPublic,
          contact_email: form.contactEmail.trim() || null,
          contact_phone: form.contactPhone.trim() || null,
          require_medical_cert: form.requireMedicalCert,
          require_licence: form.requireLicence,
          require_federal_insurance: form.requireFederalInsurance,
          created_by: profile?.id ?? null,
          ...buildRulePayload(),
        } as any;
        const { data: comp, error: compErr } = await supabase
          .from('competitions').insert(payload).select('id').single();
        if (compErr) throw compErr;
        if (comp?.id) {
          setSavedCompId(comp.id);
          if (form.categories.length > 0) {
            const catPayload = form.categories.map(c => ({
              competition_id: comp.id,
              name: c.name.trim(),
              gender: c.gender,
              age_group: c.ageGroup,
              bracket_type: c.bracketFormat,
              max_participants: c.maxParticipants ? parseInt(c.maxParticipants) : null,
              entry_fee: c.entryFee ? parseFloat(c.entryFee) : null,
              registration_deadline: c.registrationDeadline || null,
              is_active: true,
            }));
            await supabase.from('competition_categories').insert(catPayload);
          }
        }
      } else {
        const updatePayload: Record<string, unknown> = { status: toDbStatus(newStatus) };
        if (newStatus === 'open') updatePayload.is_public = true;
        const { error } = await supabase.from('competitions').update(updatePayload).eq('id', savedCompId);
        if (error) throw error;
      }

      setForm(prev => ({
        ...prev,
        status: newStatus,
        isPublic: newStatus === 'open' ? true : prev.isPublic,
      }));

      // ── Auto-init workflow state when competition is published (open) ──────────
      if (newStatus === 'open' && resolvedCompId) {
        await supabase
          .from('competition_workflow_states')
          .upsert(
            {
              competition_id: resolvedCompId,
              phase: 'open',
              completed_steps: ['draft'],
              last_transition_at: new Date().toISOString(),
              last_transition_by: profile?.id ?? null,
            },
            { onConflict: 'competition_id', ignoreDuplicates: false }
          );
      }
      // ─────────────────────────────────────────────────────────────────────────

      const successMessages: Record<CompStatus, string> = {
        draft: 'Retour au brouillon.',
        open: '✅ Compétition publiée — inscriptions athlètes ouvertes !',
        closed: 'Inscriptions clôturées.',
        live: '🔴 Compétition lancée en direct !',
        completed: '🏁 Compétition marquée comme terminée.',
      };
      addToast(successMessages[newStatus], 'success');

      // Notify registered athletes when competition status changes to 'open', 'closed', or 'live'
      if (['open', 'closed', 'live'].includes(newStatus) && resolvedCompId) {
        const statusLabels: Record<string, string> = {
          open: 'Inscriptions ouvertes',
          closed: 'Inscriptions clôturées',
          live: 'Compétition en cours',
        };
        fetch('/api/email/competition-update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            competitionName: form.name.trim(),
            competitionId: resolvedCompId,
            updatedFields: [
              { label: 'Nouveau statut', newValue: statusLabels[newStatus] ?? newStatus },
              ...(form.dateStart ? [{ label: 'Date', newValue: form.dateStart }] : []),
              ...(form.venue ? [{ label: 'Lieu', newValue: form.venue }] : []),
            ],
            updateType: 'status',
            notifyAllRegistered: true,
          }),
        }).catch(() => {/* silent — email is best-effort */});
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la transition';
      addToast(msg, 'error');
    } finally {
      setTransitioning(false);
    }
  };

  // ── Initialisation manuelle du workflow ───────────────────────────────────────

  const handleInitWorkflow = async () => {
    const compId = savedCompId;
    if (!compId) {
      addToast('Sauvegardez d\'abord la compétition avant d\'initialiser le workflow.', 'warning');
      return;
    }
    setInitializingWorkflow(true);
    try {
      const { error } = await supabase
        .from('competition_workflow_states')
        .upsert(
          {
            competition_id: compId,
            phase: 'draft',
            completed_steps: [],
            last_transition_at: new Date().toISOString(),
            last_transition_by: profile?.id ?? null,
          },
          { onConflict: 'competition_id', ignoreDuplicates: false }
        );
      if (error) throw error;
      setWorkflowInitialized(true);
      addToast('✅ Workflow initialisé — la compétition est prête pour les inscriptions.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l\'initialisation';
      addToast(msg, 'error');
    } finally {
      setInitializingWorkflow(false);
    }
  };

  // ── Access Guard ──────────────────────────────────────────────────────────────

  if (!isFederationRole) {
    return (
      <>
        <TopBar />
        <main className="min-h-screen bg-[hsl(var(--background))] flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl border border-red-200 shadow-sm p-10 max-w-md w-full text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto">
              <Shield className="w-7 h-7 text-red-500" />
            </div>
            <h2 className="text-xl font-700 text-[hsl(var(--foreground))]">Accès restreint</h2>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">
              Cette page est réservée aux administrateurs fédéraux et aux ligues.
            </p>
            <Link
              href="/home-dashboard"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-600 hover:opacity-90 transition-opacity"
            >
              <ArrowLeft className="w-4 h-4" />
              Retour au tableau de bord
            </Link>
          </div>
        </main>
      </>
    );
  }

  const totalCapacity = form.categories.reduce((sum, c) => sum + (parseInt(c.maxParticipants) || 0), 0);
  const currentStatusConfig = STATUS_CONFIG[form.status];
  const isEditable = form.status === 'draft';

  return (
    <>
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      {pendingAction && (
        <ConfirmDialog
          message={pendingAction.confirmMessage}
          onConfirm={confirmTransition}
          onCancel={() => setPendingAction(null)}
        />
      )}
      <main id="main-content" className="min-h-screen bg-[hsl(var(--background))] pb-16">

        {/* ── Header ─────────────────────────────────────────────────────────── */}
        <div className="bg-white border-b border-[hsl(var(--border))] sticky top-16 z-30">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <Link
                href="/competitions"
                className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors"
                aria-label="Retour aux compétitions"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Trophy className="w-5 h-5 text-[hsl(var(--primary))]" />
                  <h1 className="text-lg font-700 text-[hsl(var(--foreground))]">Créer une compétition</h1>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-600 flex items-center gap-1">
                    <Shield className="w-3 h-3" />Fédération
                  </span>
                  {/* Status badge */}
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-700 flex items-center gap-1 border ${currentStatusConfig.bgColor} ${currentStatusConfig.color} ${currentStatusConfig.borderColor}`}>
                    {currentStatusConfig.icon}
                    {currentStatusConfig.label}
                  </span>
                </div>
                <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                  Configurez les épreuves, dates, délais d'inscription et capacités
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {isEditable && (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || transitioning}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-[hsl(var(--border))] bg-white text-sm font-600 text-[hsl(var(--foreground))] hover:bg-gray-50 transition-colors disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Sauvegarde…' : 'Sauvegarder'}
                </button>
              )}
              {/* Primary workflow action (first action for current status) */}
              {WORKFLOW_ACTIONS[form.status].length > 0 && (
                <button
                  type="button"
                  onClick={() => handleTransitionRequest(WORKFLOW_ACTIONS[form.status][0])}
                  disabled={saving || transitioning}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all disabled:opacity-50 ${WORKFLOW_ACTIONS[form.status][0].style}`}
                >
                  {WORKFLOW_ACTIONS[form.status][0].icon}
                  {transitioning ? 'En cours…' : WORKFLOW_ACTIONS[form.status][0].label}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── Body ───────────────────────────────────────────────────────────── */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">

          {/* ── Status Stepper ──────────────────────────────────────────────── */}
          <StatusStepper currentStatus={form.status} />

          {/* ── Status Banner with workflow actions ─────────────────────────── */}
          <StatusBanner
            status={form.status}
            onTransition={handleTransitionRequest}
            transitioning={transitioning}
          />

          {/* ── Workflow Initialization Panel ────────────────────────────────── */}
          {savedCompId && !workflowInitialized && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4 text-amber-600" />
                </div>
                <div>
                  <p className="text-sm font-700 text-amber-800">Workflow non initialisé</p>
                  <p className="text-xs text-amber-700 mt-0.5">
                    Cette compétition n'a pas encore d'état de workflow actif. Initialisez-le pour activer les gardes d'étapes et le suivi de progression.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleInitWorkflow}
                disabled={initializingWorkflow}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-600 transition-colors disabled:opacity-50 shrink-0"
              >
                {initializingWorkflow ? (
                  <><RefreshCw className="w-4 h-4 animate-spin" />Initialisation…</>
                ) : (
                  <><PlayCircle className="w-4 h-4" />Initialiser le workflow</>
                )}
              </button>
            </div>
          )}

          {workflowInitialized && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-5 py-3 flex items-center gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <p className="text-sm text-emerald-700 font-600">
                Workflow initialisé — étape active : <span className="font-700">Inscriptions</span>
              </p>
            </div>
          )}

          {/* Summary bar */}
          {form.categories.length > 0 && (
            <div className="bg-[hsl(var(--primary))/5] border border-[hsl(var(--primary))/20] rounded-2xl px-5 py-3 flex flex-wrap gap-4 items-center text-sm">
              <div className="flex items-center gap-2 text-[hsl(var(--primary))]">
                <Tag className="w-4 h-4" />
                <span className="font-600">{form.categories.length} épreuve{form.categories.length > 1 ? 's' : ''}</span>
              </div>
              {totalCapacity > 0 && (
                <div className="flex items-center gap-2 text-[hsl(var(--primary))]">
                  <Users className="w-4 h-4" />
                  <span className="font-600">{totalCapacity} places au total</span>
                </div>
              )}
              {form.discipline && (
                <div className="flex items-center gap-2 text-[hsl(var(--primary))]">
                  {DISCIPLINE_META[form.discipline].icon}
                  <span className="font-600">{form.discipline}</span>
                </div>
              )}
            </div>
          )}

          {/* Read-only notice when not in draft */}
          {!isEditable && (
            <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3 text-sm text-amber-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>La configuration est verrouillée. Seul le workflow de statut peut être modifié.</span>
            </div>
          )}

          {/* ── 1. Discipline Selection ─────────────────────────────────────── */}
          <Section title="Discipline" icon={<Trophy className="w-5 h-5" />}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {DISCIPLINES.map(d => {
                const meta = DISCIPLINE_META[d];
                const active = form.discipline === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => isEditable && switchDiscipline(d)}
                    disabled={!isEditable}
                    className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border-2 transition-all text-left ${active ? meta.active : meta.color + ' hover:shadow-sm'} ${!isEditable ? 'opacity-70 cursor-not-allowed' : ''}`}
                  >
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-white/20' : 'bg-white'}`}>
                      {meta.icon}
                    </span>
                    <div>
                      <div className="font-700 text-sm">{d}</div>
                      <div className={`text-xs mt-0.5 ${active ? 'opacity-80' : 'opacity-70'}`}>{meta.desc}</div>
                    </div>
                    {active && <CheckCircle2 className="w-4 h-4 ml-auto shrink-0" />}
                  </button>
                );
              })}
            </div>
          </Section>

          {/* ── Competition rules profile ─────────────────────────────────── */}
          <Section title="Règlement applicable" icon={<Shield className="w-5 h-5" />}>
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Le choix est enregistré avec la compétition. Il ne modifie pas les versions déjà utilisées par d’autres événements.
              </p>
              {ruleProfileLoadError && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="warning-wt-rule-migration-required">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{ruleProfileLoadError}</span>
                </div>
              )}

              {form.discipline !== 'Casse' && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Source du règlement">
                  <button type="button" disabled={!isEditable || !ruleProfileSchemaReady}
                    onClick={() => {
                      const activeProfile = ruleProfiles.find(item => item.discipline === form.discipline && item.status === 'active');
                      setForm(current => ({ ...current, ruleSource: 'wt', ruleProfileId: activeProfile?.id ?? '' }));
                    }}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold ${form.ruleSource === 'wt' ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-gray-200 bg-white text-gray-600'}`}
                    data-testid="button-select-wt-rules"
                    aria-disabled={!ruleProfileSchemaReady}>
                    Version officielle WT
                  </button>
                  <button type="button" disabled={!isEditable}
                    onClick={() => setForm(current => ({ ...current, ruleSource: 'local', ruleProfileId: '' }))}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold ${form.ruleSource === 'local' ? 'border-amber-500 bg-amber-50 text-amber-800' : 'border-gray-200 bg-white text-gray-600'}`}
                    data-testid="button-select-local-rules">
                    Règlement local
                  </button>
                </div>
              )}

              {form.ruleSource === 'wt' && form.discipline !== 'Casse' ? (
                <div className="space-y-3">
                  <Field label="Version WT active" required error={errors.ruleProfileId}>
                    <select
                      value={form.ruleProfileId}
                      onChange={event => setField('ruleProfileId', event.target.value)}
                      disabled={!isEditable || !ruleProfileSchemaReady}
                      className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                      data-testid="select-competition-wt-rule-profile"
                    >
                      <option value="">Sélectionner une version active</option>
                      {ruleProfiles
                        .filter(item => item.discipline === form.discipline && item.status === 'active')
                        .map(item => (
                          <option key={item.id} value={item.id}>{item.version} · effet {item.effective_on}</option>
                        ))}
                    </select>
                  </Field>
                  {ruleProfiles.filter(item => item.id === form.ruleProfileId).map(item => (
                    <div key={item.id} className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs text-blue-900">
                      <span>Source officielle · en vigueur depuis le {new Date(`${item.effective_on}T00:00:00`).toLocaleDateString('fr-FR')}</span>
                      <a href={item.source_url} target="_blank" rel="noreferrer" className="font-semibold underline" data-testid="link-selected-wt-rule">
                        Règlement WT
                      </a>
                      <a href={item.amendment_url} target="_blank" rel="noreferrer" className="font-semibold underline" data-testid="link-selected-wt-amendments">
                        Amendements
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-amber-100 bg-amber-50/50 p-3">
                  <p className="text-xs text-amber-900">
                    {form.discipline === 'Casse'
                      ? 'Le Casse conserve le barème local de l’événement et reste indépendant des profils WT.'
                      : 'Les événements déjà engagés ne sont pas remplacés par un profil WT. Décrivez ici les règles locales de cette compétition.'}
                  </p>
                  <Field label="Résumé du règlement appliqué" required error={errors.localRulesNote}>
                    <textarea
                      value={form.localRulesNote}
                      onChange={event => setField('localRulesNote', event.target.value)}
                      readOnly={!isEditable}
                      rows={3}
                      placeholder="Décrivez les règles et adaptations validées pour cet événement."
                      className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                      data-testid="input-local-competition-rules"
                    />
                  </Field>
                  <Field label="Lien source local (facultatif)">
                    <input
                      type="url"
                      value={form.ruleSourceUrl}
                      onChange={event => setField('ruleSourceUrl', event.target.value)}
                      readOnly={!isEditable}
                      placeholder="https://..."
                      className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                      data-testid="input-local-competition-rule-source"
                    />
                  </Field>
                </div>
              )}
              {form.discipline === 'Kyorugi' && (
                <Field label="Format de combat" required>
                  <select
                    value={form.kyorugiMatchFormat}
                    onChange={event => setField('kyorugiMatchFormat', event.target.value as SetupForm['kyorugiMatchFormat'])}
                    disabled={!isEditable}
                    className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                    data-testid="select-kyorugi-match-format"
                  >
                    <option value="standard">Format standard — décision possible en round en or</option>
                    <option value="best_of_three">Best-of-Three — sans 4e round en or</option>
                  </select>
                </Field>
              )}
            </div>
          </Section>

          {/* ── 2. General Info ─────────────────────────────────────────────── */}
          <Section title="Informations générales" icon={<FileText className="w-5 h-5" />}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="sm:col-span-2">
                <Field label="Nom de la compétition" required error={errors.name}>
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => isEditable && setField('name', e.target.value)}
                    readOnly={!isEditable}
                    placeholder="ex: Championnat National Kyorugi 2026"
                    className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                  />
                </Field>
              </div>

              <Field label="Niveau" required>
                <select
                  value={form.level}
                  onChange={e => isEditable && setField('level', e.target.value as CompLevel)}
                  disabled={!isEditable}
                  className={`${selectCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                >
                  {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </Field>

              <Field label="Organisateur">
                <input
                  type="text"
                  value={form.organizer}
                  onChange={e => isEditable && setField('organizer', e.target.value)}
                  readOnly={!isEditable}
                  placeholder="ex: Fédération Nationale de Taekwondo"
                  className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field label="Description" hint="Présentation publique de la compétition">
                  <textarea
                    value={form.description}
                    onChange={e => isEditable && setField('description', e.target.value)}
                    readOnly={!isEditable}
                    rows={3}
                    placeholder="Décrivez la compétition, ses objectifs, son contexte…"
                    className={`${inputCls} resize-none ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                  />
                </Field>
              </div>
            </div>
          </Section>

          {/* ── 3. Dates & Deadlines ────────────────────────────────────────── */}
          <Section title="Dates & Délais d'inscription" icon={<Calendar className="w-5 h-5" />}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <Field label="Date de début" required error={errors.dateStart}>
                <input
                  type="date"
                  value={form.dateStart}
                  onChange={e => isEditable && setField('dateStart', e.target.value)}
                  readOnly={!isEditable}
                  className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                />
              </Field>

              <Field label="Date de fin" required error={errors.dateEnd}>
                <input
                  type="date"
                  value={form.dateEnd}
                  onChange={e => isEditable && setField('dateEnd', e.target.value)}
                  readOnly={!isEditable}
                  min={form.dateStart || undefined}
                  className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                />
              </Field>

              <Field
                label="Date limite d'inscription"
                required
                error={errors.registrationDeadline}
                hint="Les inscriptions seront automatiquement fermées à cette date"
              >
                <input
                  type="datetime-local"
                  value={form.registrationDeadline}
                  onChange={e => isEditable && setField('registrationDeadline', e.target.value)}
                  readOnly={!isEditable}
                  className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                />
              </Field>

              <Field label="Capacité globale" hint="Nombre total d'athlètes acceptés (toutes épreuves)">
                <div className="relative">
                  <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="number"
                    min="1"
                    value={form.globalCapacity}
                    onChange={e => isEditable && setField('globalCapacity', e.target.value)}
                    readOnly={!isEditable}
                    placeholder="ex: 256"
                    className={`${inputCls} pl-9 ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                  />
                </div>
              </Field>

              {/* Late registration toggle */}
              <div className="sm:col-span-2 space-y-3">
                <Toggle
                  checked={form.lateRegistrationAllowed}
                  onChange={v => isEditable && setField('lateRegistrationAllowed', v)}
                  label="Autoriser les inscriptions tardives"
                />
                {form.lateRegistrationAllowed && (
                  <div className="pl-7">
                    <Field label="Date limite tardive" hint="Délai supplémentaire avec frais additionnels éventuels">
                      <input
                        type="datetime-local"
                        value={form.lateRegistrationDeadline}
                        onChange={e => isEditable && setField('lateRegistrationDeadline', e.target.value)}
                        readOnly={!isEditable}
                        className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                      />
                    </Field>
                  </div>
                )}
              </div>
            </div>
          </Section>

          {/* ── 4. Location ─────────────────────────────────────────────────── */}
          <Section title="Lieu" icon={<MapPin className="w-5 h-5" />} collapsible defaultOpen>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <Field label="Salle / Complexe sportif" required error={errors.venue}>
                <input
                  type="text"
                  value={form.venue}
                  onChange={e => isEditable && setField('venue', e.target.value)}
                  readOnly={!isEditable}
                  placeholder="ex: Salle Omnisports de Yaoundé"
                  className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                />
              </Field>

              <Field label="Ville" required error={errors.city}>
                <input
                  type="text"
                  value={form.city}
                  onChange={e => isEditable && setField('city', e.target.value)}
                  readOnly={!isEditable}
                  placeholder="ex: Yaoundé"
                  className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field label="Adresse complète">
                  <input
                    type="text"
                    value={form.address}
                    onChange={e => isEditable && setField('address', e.target.value)}
                    readOnly={!isEditable}
                    placeholder="ex: Avenue Kennedy, Yaoundé"
                    className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                  />
                </Field>
              </div>
            </div>
          </Section>

          {/* ── 5. Events / Categories ──────────────────────────────────────── */}
          <Section
            title="Épreuves & Capacités"
            icon={<Hash className="w-5 h-5" />}
            badge={form.categories.length > 0 ? `${form.categories.length}` : undefined}
          >
            {errors.categories && (
              <div className="mb-4 flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errors.categories}
              </div>
            )}

            <div className="space-y-3 mb-4">
              {form.categories.map((cat, i) => (
                <CategoryRow
                  key={cat.id}
                  cat={cat}
                  index={i}
                  discipline={form.discipline}
                  onUpdate={isEditable ? updateCategory : () => {}}
                  onRemove={isEditable ? removeCategory : () => {}}
                />
              ))}
            </div>

            {isEditable && (
              <button
                type="button"
                onClick={addCategory}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-[hsl(var(--border))] text-sm font-600 text-[hsl(var(--muted-foreground))] hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))] hover:bg-[hsl(var(--primary))/5] transition-all"
              >
                <Plus className="w-4 h-4" />
                Ajouter une épreuve
              </button>
            )}

            {totalCapacity > 0 && (
              <div className="mt-4 flex items-center gap-2 text-sm text-[hsl(var(--muted-foreground))] bg-gray-50 rounded-xl px-4 py-2.5">
                <Info className="w-4 h-4 shrink-0" />
                Capacité totale cumulée : <span className="font-700 text-[hsl(var(--foreground))] ml-1">{totalCapacity} athlètes</span>
              </div>
            )}
          </Section>

          {/* ── 6. Requirements ─────────────────────────────────────────────── */}
          <Section title="Conditions d'inscription" icon={<Shield className="w-5 h-5" />} collapsible defaultOpen>
            <div className="space-y-3">
              <Toggle
                checked={form.requireLicence}
                onChange={v => isEditable && setField('requireLicence', v)}
                label="Licence fédérale obligatoire"
              />
              <Toggle
                checked={form.requireMedicalCert}
                onChange={v => isEditable && setField('requireMedicalCert', v)}
                label="Certificat médical obligatoire"
              />
              <Toggle
                checked={form.requireFederalInsurance}
                onChange={v => isEditable && setField('requireFederalInsurance', v)}
                label="Assurance fédérale obligatoire"
              />
            </div>
          </Section>

          {/* ── 7. Visibility & Contact ─────────────────────────────────────── */}
          <Section title="Visibilité & Contact" icon={<Globe className="w-5 h-5" />} collapsible defaultOpen>
            <div className="space-y-5">
              <Toggle
                checked={form.isPublic}
                onChange={v => isEditable && setField('isPublic', v)}
                label="Compétition visible publiquement (portail public)"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Field label="Email de contact">
                  <input
                    type="email"
                    value={form.contactEmail}
                    onChange={e => isEditable && setField('contactEmail', e.target.value)}
                    readOnly={!isEditable}
                    placeholder="contact@federation.cm"
                    className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                  />
                </Field>
                <Field label="Téléphone de contact">
                  <input
                    type="tel"
                    value={form.contactPhone}
                    onChange={e => isEditable && setField('contactPhone', e.target.value)}
                    readOnly={!isEditable}
                    placeholder="+237 6XX XXX XXX"
                    className={`${inputCls} ${!isEditable ? 'bg-gray-50 cursor-default' : ''}`}
                  />
                </Field>
              </div>
            </div>
          </Section>

          {/* ── Bottom Actions ───────────────────────────────────────────────── */}
          <div className="flex items-center justify-end gap-3 pt-2 flex-wrap">
            <Link
              href="/competitions"
              className="px-5 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-600 text-[hsl(var(--foreground))] hover:bg-gray-50 transition-colors"
            >
              Annuler
            </Link>
            {isEditable && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || transitioning}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm font-600 text-[hsl(var(--foreground))] hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Sauvegarde…' : 'Sauvegarder brouillon'}
              </button>
            )}
            {WORKFLOW_ACTIONS[form.status].map((action) => (
              <button
                key={action.targetStatus}
                type="button"
                onClick={() => handleTransitionRequest(action)}
                disabled={saving || transitioning}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-600 transition-all disabled:opacity-50 ${action.style}`}
              >
                {action.icon}
                {transitioning ? 'En cours…' : action.label}
              </button>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
