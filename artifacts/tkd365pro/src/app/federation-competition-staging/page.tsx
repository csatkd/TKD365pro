'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Clock, Plus, Trash2, Save, ChevronDown, ChevronUp, ArrowLeft, CheckCircle2, AlertCircle, Swords, Star, Layers, FileText, ToggleLeft, ToggleRight, Info, Tag, Globe, Lock, Send, Zap, Settings, EyeOff, Loader2, LayoutGrid, List, Search, Edit3, ChevronRight, X, Check, AlertTriangle, Bookmark, Cpu } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type BracketFormat = 'Élimination directe' | 'Double élimination' | 'Round Robin' | 'Poules + Élimination' | 'Individuel classé';
type CompLevel = 'National' | 'Régional' | 'Local' | 'International' | 'Interclubs';
type StagingStatus = 'draft' | 'configured' | 'staged' | 'open' | 'locked';
type ViewMode = 'grid' | 'list';
type ActiveTab = 'competitions' | 'create' | 'configure';

interface TatamiConfig {
  id: string;
  number: number;
  discipline: Discipline;
  categories: string[];
  judgesMin: number;
  judgesMax: number;
  hasScoring: boolean;
  hasPss: boolean;
}

interface BracketRule {
  categoryId: string;
  categoryName: string;
  format: BracketFormat;
  seedingMethod: 'random' | 'ranking' | 'manual';
  thirdPlaceMatch: boolean;
  byeHandling: 'random' | 'top_seed' | 'lowest_seed';
  minParticipants: number;
  maxParticipants: number;
}

interface CompCategory {
  id: string;
  name: string;
  gender: 'M' | 'F' | 'Mixte';
  ageGroup: string;
  bracketFormat: BracketFormat;
  maxParticipants: string;
  entryFee: string;
  tatamiId: string;
}

interface CompetitionForm {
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
  tatamiCount: string;
  categories: CompCategory[];
  bracketRules: BracketRule[];
  tatamiConfigs: TatamiConfig[];
  requireMedicalCert: boolean;
  requireLicence: boolean;
  requireFederalInsurance: boolean;
  contactEmail: string;
  contactPhone: string;
  isPublic: boolean;
  stagingNotes: string;
}

interface StagedCompetition {
  id: string;
  name: string;
  comp_type: Discipline;
  status: string;
  staging_status: StagingStatus;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  venue: string;
  city: string;
  level: string;
  tatami_count: number;
  category_count: number;
  is_public: boolean;
  created_at: string;
  organizer: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];

const DISCIPLINE_META: Record<Discipline, { icon: React.ReactNode; color: string; active: string; bg: string; desc: string; accentBg: string }> = {
  Kyorugi: {
    icon: <Swords className="w-5 h-5" />,
    color: 'text-orange-700',
    active: 'bg-orange-500 text-white border-transparent shadow-lg',
    bg: 'bg-orange-50 border-orange-200 text-orange-700',
    accentBg: 'bg-orange-500',
    desc: 'Combat — catégories de poids',
  },
  Poomsae: {
    icon: <Star className="w-5 h-5" />,
    color: 'text-blue-700',
    active: 'bg-blue-600 text-white border-transparent shadow-lg',
    bg: 'bg-blue-50 border-blue-200 text-blue-700',
    accentBg: 'bg-blue-600',
    desc: 'Formes — individuel & équipe',
  },
  Casse: {
    icon: <Layers className="w-5 h-5" />,
    color: 'text-purple-700',
    active: 'bg-purple-600 text-white border-transparent shadow-lg',
    bg: 'bg-purple-50 border-purple-200 text-purple-700',
    accentBg: 'bg-purple-600',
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

const STAGING_STATUS_CONFIG: Record<StagingStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  draft: { label: 'Brouillon', color: 'text-gray-600', bg: 'bg-gray-100', border: 'border-gray-200', icon: <FileText className="w-3.5 h-3.5" /> },
  configured: { label: 'Configurée', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', icon: <Settings className="w-3.5 h-3.5" /> },
  staged: { label: 'Mise en scène', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <Bookmark className="w-3.5 h-3.5" /> },
  open: { label: 'Inscriptions ouvertes', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  locked: { label: 'Verrouillée', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: <Lock className="w-3.5 h-3.5" /> },
};

const WIZARD_STEPS = [
  { key: 'discipline', label: 'Discipline', icon: <Trophy className="w-4 h-4" /> },
  { key: 'info', label: 'Informations', icon: <FileText className="w-4 h-4" /> },
  { key: 'tatamis', label: 'Tatamis', icon: <LayoutGrid className="w-4 h-4" /> },
  { key: 'categories', label: 'Catégories', icon: <Tag className="w-4 h-4" /> },
  { key: 'brackets', label: 'Brackets', icon: <Cpu className="w-4 h-4" /> },
  { key: 'review', label: 'Mise en scène', icon: <Bookmark className="w-4 h-4" /> },
];

function getCatSuggestions(d: Discipline) {
  if (d === 'Kyorugi') return KYORUGI_CATS;
  if (d === 'Poomsae') return POOMSAE_CATS;
  return CASSE_CATS;
}

function newCategory(d: Discipline, tatamiId = ''): CompCategory {
  return {
    id: `cat-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    name: '',
    gender: 'M',
    ageGroup: 'Senior',
    bracketFormat: BRACKET_FORMATS[d][0],
    maxParticipants: '32',
    entryFee: '',
    tatamiId,
  };
}

function newTatamiConfig(number: number, discipline: Discipline): TatamiConfig {
  return {
    id: `tatami-${Date.now()}-${number}`,
    number,
    discipline,
    categories: [],
    judgesMin: 3,
    judgesMax: 5,
    hasScoring: true,
    hasPss: discipline === 'Kyorugi',
  };
}

const defaultForm = (): CompetitionForm => ({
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
  tatamiCount: '4',
  categories: [],
  bracketRules: [],
  tatamiConfigs: [],
  requireMedicalCert: true,
  requireLicence: true,
  requireFederalInsurance: true,
  contactEmail: '',
  contactPhone: '',
  isPublic: true,
  stagingNotes: '',
});

// ─── Shared Styles ────────────────────────────────────────────────────────────

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;
const labelCls = "block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5";

// ─── Wizard Step Indicator ────────────────────────────────────────────────────

function WizardSteps({ current, steps }: { current: number; steps: typeof WIZARD_STEPS }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-1">
      {steps.map((step, i) => {
        const isDone = i < current;
        const isCurrent = i === current;
        return (
          <React.Fragment key={step.key}>
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
              isDone ? 'bg-green-100 text-green-700' : isCurrent ?'bg-[hsl(var(--primary))] text-white shadow-sm': 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'
            }`}>
              {isDone ? <Check className="w-3 h-3" /> : step.icon}
              <span>{step.label}</span>
            </div>
            {i < steps.length - 1 && (
              <ChevronRight className={`w-3 h-3 flex-shrink-0 ${i < current ? 'text-green-500' : 'text-[hsl(var(--muted-foreground))]'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Staging Status Badge ─────────────────────────────────────────────────────

function StagingBadge({ status }: { status: StagingStatus }) {
  const cfg = STAGING_STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.color} ${cfg.bg} ${cfg.border}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

// ─── Completion Checklist ─────────────────────────────────────────────────────

function CompletionChecklist({ form }: { form: CompetitionForm }) {
  const checks = [
    { label: 'Nom de la compétition', ok: form.name.trim().length > 0 },
    { label: 'Discipline sélectionnée', ok: true },
    { label: 'Dates définies', ok: !!form.dateStart && !!form.dateEnd },
    { label: 'Date limite d\'inscription', ok: !!form.registrationDeadline },
    { label: 'Lieu & ville', ok: !!form.venue && !!form.city },
    { label: 'Nombre de tatamis', ok: parseInt(form.tatamiCount) > 0 },
    { label: 'Au moins une catégorie', ok: form.categories.length > 0 },
    { label: 'Règles de brackets configurées', ok: form.bracketRules.length > 0 },
    { label: 'Contact renseigné', ok: !!form.contactEmail },
  ];
  const done = checks.filter(c => c.ok).length;
  const pct = Math.round((done / checks.length) * 100);

  return (
    <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-sm text-[hsl(var(--foreground))]">Checklist de configuration</h3>
        <span className={`text-sm font-bold ${pct === 100 ? 'text-green-600' : pct >= 60 ? 'text-amber-600' : 'text-red-500'}`}>{done}/{checks.length}</span>
      </div>
      <div className="w-full bg-[hsl(var(--muted))] rounded-full h-2 mb-4">
        <div
          className={`h-2 rounded-full transition-all ${pct === 100 ? 'bg-green-500' : pct >= 60 ? 'bg-amber-500' : 'bg-red-400'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="space-y-1.5">
        {checks.map((c, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            {c.ok
              ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />
              : <AlertCircle className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))] flex-shrink-0" />
            }
            <span className={c.ok ? 'text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))]'}>{c.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationCompetitionStagingPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('competitions');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [wizardStep, setWizardStep] = useState(0);
  const [form, setForm] = useState<CompetitionForm>(defaultForm());
  const [competitions, setCompetitions] = useState<StagedCompetition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [staging, setStaging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<StagingStatus | 'all'>('all');
  const [editingComp, setEditingComp] = useState<StagedCompetition | null>(null);
  const [expandedCat, setExpandedCat] = useState<string | null>(null);
  const [expandedTatami, setExpandedTatami] = useState<string | null>(null);

  // ─── Load competitions ──────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select(`
          id, name, comp_type, status, date_start, date_end,
          registration_deadline, venue, city, level, tatami_count,
          is_public, created_at, organizer, staging_status
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mapped: StagedCompetition[] = (data || []).map((c: Record<string, unknown>) => ({
        id: c.id as string,
        name: c.name as string,
        comp_type: (c.comp_type as Discipline) || 'Kyorugi',
        status: (c.status as string) || 'à venir',
        staging_status: (c.staging_status as StagingStatus) || 'draft',
        date_start: (c.date_start as string) || '',
        date_end: (c.date_end as string) || '',
        registration_deadline: (c.registration_deadline as string) || '',
        venue: (c.venue as string) || '',
        city: (c.city as string) || '',
        level: (c.level as string) || 'National',
        tatami_count: (c.tatami_count as number) || 0,
        category_count: 0,
        is_public: (c.is_public as boolean) ?? true,
        created_at: (c.created_at as string) || '',
        organizer: (c.organizer as string) || '',
      }));

      setCompetitions(mapped);
    } catch (err) {
      console.error('Load error:', err);
      showToast('Erreur lors du chargement des compétitions', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  useEffect(() => {
    loadCompetitions();
  }, [loadCompetitions]);

  // ─── Tatami count sync ──────────────────────────────────────────────────────

  useEffect(() => {
    const count = parseInt(form.tatamiCount) || 0;
    if (count > 0 && form.tatamiConfigs.length !== count) {
      const configs: TatamiConfig[] = Array.from({ length: count }, (_, i) =>
        form.tatamiConfigs[i] || newTatamiConfig(i + 1, form.discipline)
      );
      setForm(prev => ({ ...prev, tatamiConfigs: configs }));
    }
  }, [form.tatamiCount, form.discipline]);

  // ─── Category → bracket rules sync ─────────────────────────────────────────

  useEffect(() => {
    const existingRuleIds = new Set(form.bracketRules.map(r => r.categoryId));
    const newRules: BracketRule[] = form.categories
      .filter(c => !existingRuleIds.has(c.id))
      .map(c => ({
        categoryId: c.id,
        categoryName: c.name || 'Catégorie sans nom',
        format: c.bracketFormat,
        seedingMethod: 'random' as const,
        thirdPlaceMatch: true,
        byeHandling: 'random' as const,
        minParticipants: 4,
        maxParticipants: parseInt(c.maxParticipants) || 32,
      }));
    const validRules = form.bracketRules.filter(r => form.categories.some(c => c.id === r.categoryId));
    if (newRules.length > 0 || validRules.length !== form.bracketRules.length) {
      setForm(prev => ({ ...prev, bracketRules: [...validRules, ...newRules] }));
    }
  }, [form.categories]);

  // ─── Save draft ─────────────────────────────────────────────────────────────

  const handleSaveDraft = async () => {
    if (!form.name.trim()) {
      showToast('Le nom de la compétition est requis', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        comp_type: form.discipline,
        level: form.level,
        date_start: form.dateStart,
        date_end: form.dateEnd,
        registration_deadline: form.registrationDeadline,
        venue: form.venue,
        city: form.city,
        address: form.address,
        organizer: form.organizer,
        description: form.description,
        tatami_count: parseInt(form.tatamiCount) || 0,
        is_public: form.isPublic,
        status: 'à venir',
        staging_status: 'draft',
        contact_email: form.contactEmail,
        contact_phone: form.contactPhone,
        require_medical_cert: form.requireMedicalCert,
        require_licence: form.requireLicence,
        require_federal_insurance: form.requireFederalInsurance,
        staging_notes: form.stagingNotes,
        bracket_rules: form.bracketRules,
        tatami_configs: form.tatamiConfigs,
      };

      const { data, error } = await supabase
        .from('competitions')
        .insert(payload)
        .select('id')
        .single();

      if (error) throw error;

      // Save categories
      if (form.categories.length > 0 && data?.id) {
        const catPayload = form.categories.map(c => ({
          competition_id: data.id,
          name: c.name,
          comp_type: form.discipline,
          gender: c.gender === 'M' ? 'H' : c.gender,
          age_group: c.ageGroup,
          bracket_type: c.bracketFormat,
          max_participants: parseInt(c.maxParticipants) || 32,
          is_active: true,
        }));
        await supabase.from('competition_categories').insert(catPayload);
      }

      showToast('Brouillon sauvegardé avec succès', 'success');
      setForm(defaultForm());
      setWizardStep(0);
      setActiveTab('competitions');
      loadCompetitions();
    } catch (err) {
      console.error('Save error:', err);
      showToast('Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ─── Stage competition ──────────────────────────────────────────────────────

  const handleStageCompetition = async () => {
    const requiredFields = [form.name, form.dateStart, form.dateEnd, form.registrationDeadline, form.venue, form.city, form.contactEmail];
    if (requiredFields.some(f => !f?.trim())) {
      showToast('Veuillez remplir tous les champs obligatoires avant la mise en scène', 'error');
      return;
    }
    if (form.categories.length === 0) {
      showToast('Au moins une catégorie est requise pour la mise en scène', 'error');
      return;
    }
    if (form.bracketRules.length === 0) {
      showToast('Les règles de brackets doivent être configurées', 'error');
      return;
    }

    setStaging(true);
    try {
      const payload = {
        name: form.name,
        comp_type: form.discipline,
        level: form.level,
        date_start: form.dateStart,
        date_end: form.dateEnd,
        registration_deadline: form.registrationDeadline,
        venue: form.venue,
        city: form.city,
        address: form.address,
        organizer: form.organizer,
        description: form.description,
        tatami_count: parseInt(form.tatamiCount) || 0,
        is_public: form.isPublic,
        status: 'à venir',
        staging_status: 'staged',
        contact_email: form.contactEmail,
        contact_phone: form.contactPhone,
        require_medical_cert: form.requireMedicalCert,
        require_licence: form.requireLicence,
        require_federal_insurance: form.requireFederalInsurance,
        staging_notes: form.stagingNotes,
        bracket_rules: form.bracketRules,
        tatami_configs: form.tatamiConfigs,
      };

      const { data, error } = await supabase
        .from('competitions')
        .insert(payload)
        .select('id')
        .single();

      if (error) throw error;

      if (form.categories.length > 0 && data?.id) {
        const catPayload = form.categories.map(c => ({
          competition_id: data.id,
          name: c.name,
          comp_type: form.discipline,
          gender: c.gender === 'M' ? 'H' : c.gender,
          age_group: c.ageGroup,
          bracket_type: c.bracketFormat,
          max_participants: parseInt(c.maxParticipants) || 32,
          is_active: true,
        }));
        await supabase.from('competition_categories').insert(catPayload);
      }

      showToast('Compétition mise en scène avec succès — prête pour ouverture des inscriptions', 'success');
      setForm(defaultForm());
      setWizardStep(0);
      setActiveTab('competitions');
      loadCompetitions();
    } catch (err) {
      console.error('Stage error:', err);
      showToast('Erreur lors de la mise en scène', 'error');
    } finally {
      setStaging(false);
    }
  };

  // ─── Update staging status ──────────────────────────────────────────────────

  const handleUpdateStagingStatus = async (compId: string, newStatus: StagingStatus) => {
    try {
      const { error } = await supabase
        .from('competitions')
        .update({ staging_status: newStatus })
        .eq('id', compId);

      if (error) throw error;
      showToast(`Statut mis à jour : ${STAGING_STATUS_CONFIG[newStatus].label}`, 'success');
      loadCompetitions();
    } catch (err) {
      console.error('Update error:', err);
      showToast('Erreur lors de la mise à jour', 'error');
    }
  };

  // ─── Filtered competitions ──────────────────────────────────────────────────

  const filteredComps = competitions.filter(c => {
    const matchSearch = !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.city.toLowerCase().includes(searchQuery.toLowerCase());
    const matchDiscipline = filterDiscipline === 'all' || c.comp_type === filterDiscipline;
    const matchStatus = filterStatus === 'all' || c.staging_status === filterStatus;
    return matchSearch && matchDiscipline && matchStatus;
  });

  // ─── Category helpers ───────────────────────────────────────────────────────

  const addCategory = () => {
    const tatamiId = form.tatamiConfigs[0]?.id || '';
    setForm(prev => ({ ...prev, categories: [...prev.categories, newCategory(prev.discipline, tatamiId)] }));
  };

  const removeCategory = (id: string) => {
    setForm(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
  };

  const updateCategory = (id: string, field: keyof CompCategory, value: string) => {
    setForm(prev => ({
      ...prev,
      categories: prev.categories.map(c => c.id === id ? { ...c, [field]: value } : c),
    }));
  };

  const updateBracketRule = (categoryId: string, field: keyof BracketRule, value: unknown) => {
    setForm(prev => ({
      ...prev,
      bracketRules: prev.bracketRules.map(r => r.categoryId === categoryId ? { ...r, [field]: value } : r),
    }));
  };

  const updateTatamiConfig = (id: string, field: keyof TatamiConfig, value: unknown) => {
    setForm(prev => ({
      ...prev,
      tatamiConfigs: prev.tatamiConfigs.map(t => t.id === id ? { ...t, [field]: value } : t),
    }));
  };

  // ─── KPI Cards ──────────────────────────────────────────────────────────────

  const kpis = [
    { label: 'Total compétitions', value: competitions.length, icon: <Trophy className="w-5 h-5" />, color: 'text-[hsl(var(--primary))]', bg: 'bg-[hsl(var(--primary))/10]' },
    { label: 'Brouillons', value: competitions.filter(c => c.staging_status === 'draft').length, icon: <FileText className="w-5 h-5" />, color: 'text-gray-600', bg: 'bg-gray-100' },
    { label: 'Mises en scène', value: competitions.filter(c => c.staging_status === 'staged').length, icon: <Bookmark className="w-5 h-5" />, color: 'text-amber-600', bg: 'bg-amber-50' },
    { label: 'Inscriptions ouvertes', value: competitions.filter(c => c.staging_status === 'open').length, icon: <CheckCircle2 className="w-5 h-5" />, color: 'text-green-600', bg: 'bg-green-50' },
  ];

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-start justify-between mb-8 gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link href="/federation-admin-dashboard" className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors">
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <span className="text-xs text-[hsl(var(--muted-foreground))]">Administration Fédérale</span>
            </div>
            <h1 className="text-2xl font-bold text-[hsl(var(--foreground))]">Mise en Scène des Compétitions</h1>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
              Créez, configurez et préparez vos compétitions avant l&apos;ouverture des inscriptions athlètes
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setActiveTab('create'); setWizardStep(0); setForm(defaultForm()); }}
              className="flex items-center gap-2 px-4 py-2.5 bg-[hsl(var(--primary))] text-white rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Nouvelle compétition
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {kpis.map((kpi, i) => (
            <div key={i} className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${kpi.bg}`}>
                <span className={kpi.color}>{kpi.icon}</span>
              </div>
              <div>
                <div className="text-xl font-bold text-[hsl(var(--foreground))]">{kpi.value}</div>
                <div className="text-xs text-[hsl(var(--muted-foreground))]">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 mb-6 bg-[hsl(var(--muted))] rounded-xl p-1 w-fit">
          {([
            { key: 'competitions', label: 'Compétitions', icon: <List className="w-4 h-4" /> },
            { key: 'create', label: 'Créer & Configurer', icon: <Plus className="w-4 h-4" /> },
          ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeTab === tab.key
                  ? 'bg-white text-[hsl(var(--foreground))] shadow-sm'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── TAB: Competitions List ── */}
        {activeTab === 'competitions' && (
          <div>
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
                <input
                  type="text"
                  placeholder="Rechercher une compétition..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className={`${inputCls} pl-9`}
                />
              </div>
              <select value={filterDiscipline} onChange={e => setFilterDiscipline(e.target.value as Discipline | 'all')} className={`${selectCls} w-auto`}>
                <option value="all">Toutes disciplines</option>
                {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as StagingStatus | 'all')} className={`${selectCls} w-auto`}>
                <option value="all">Tous statuts</option>
                {(Object.keys(STAGING_STATUS_CONFIG) as StagingStatus[]).map(s => (
                  <option key={s} value={s}>{STAGING_STATUS_CONFIG[s].label}</option>
                ))}
              </select>
              <div className="flex items-center gap-1 ml-auto">
                <button onClick={() => setViewMode('grid')} className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-white shadow-sm text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'}`}>
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button onClick={() => setViewMode('list')} className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-white shadow-sm text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'}`}>
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--primary))]" />
              </div>
            ) : filteredComps.length === 0 ? (
              <div className="text-center py-20">
                <Trophy className="w-12 h-12 text-[hsl(var(--muted-foreground))] mx-auto mb-3 opacity-40" />
                <p className="text-[hsl(var(--muted-foreground))] font-medium">Aucune compétition trouvée</p>
                <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">Créez votre première compétition avec le bouton ci-dessus</p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredComps.map(comp => {
                  const meta = DISCIPLINE_META[comp.comp_type] || DISCIPLINE_META.Kyorugi;
                  return (
                    <div key={comp.id} className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm overflow-hidden hover:shadow-md transition-shadow">
                      <div className={`h-1.5 ${meta.accentBg}`} />
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${meta.bg}`}>
                              <span className={meta.color}>{meta.icon}</span>
                            </div>
                            <div>
                              <span className="text-xs font-semibold text-[hsl(var(--muted-foreground))]">{comp.comp_type}</span>
                              <div className="text-xs text-[hsl(var(--muted-foreground))]">{comp.level}</div>
                            </div>
                          </div>
                          <StagingBadge status={comp.staging_status} />
                        </div>
                        <h3 className="font-bold text-[hsl(var(--foreground))] mb-2 leading-tight">{comp.name}</h3>
                        <div className="space-y-1.5 mb-4">
                          <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                            <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>{comp.date_start || '—'} → {comp.date_end || '—'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                            <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>{comp.venue || '—'}{comp.city ? `, ${comp.city}` : ''}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                            <LayoutGrid className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>{comp.tatami_count} tatami{comp.tatami_count > 1 ? 's' : ''}</span>
                          </div>
                          {comp.registration_deadline && (
                            <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                              <Clock className="w-3.5 h-3.5 flex-shrink-0" />
                              <span>Inscriptions jusqu&apos;au {comp.registration_deadline}</span>
                            </div>
                          )}
                        </div>
                        {/* Actions */}
                        <div className="flex items-center gap-2 pt-3 border-t border-[hsl(var(--border))]">
                          {comp.staging_status === 'draft' && (
                            <button
                              onClick={() => handleUpdateStagingStatus(comp.id, 'configured')}
                              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold hover:bg-blue-100 transition-colors"
                            >
                              <Settings className="w-3.5 h-3.5" />
                              Configurer
                            </button>
                          )}
                          {comp.staging_status === 'configured' && (
                            <button
                              onClick={() => handleUpdateStagingStatus(comp.id, 'staged')}
                              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-xs font-semibold hover:bg-amber-100 transition-colors"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                              Mettre en scène
                            </button>
                          )}
                          {comp.staging_status === 'staged' && (
                            <button
                              onClick={() => handleUpdateStagingStatus(comp.id, 'open')}
                              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-green-50 text-green-700 border border-green-200 rounded-lg text-xs font-semibold hover:bg-green-100 transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Ouvrir inscriptions
                            </button>
                          )}
                          {comp.staging_status === 'open' && (
                            <button
                              onClick={() => handleUpdateStagingStatus(comp.id, 'locked')}
                              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg text-xs font-semibold hover:bg-red-100 transition-colors"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              Verrouiller
                            </button>
                          )}
                          <button className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* List view */
              <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--muted))/50]">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Compétition</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide hidden md:table-cell">Discipline</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide hidden lg:table-cell">Dates</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide hidden lg:table-cell">Tatamis</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Statut</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredComps.map((comp, i) => {
                      const meta = DISCIPLINE_META[comp.comp_type] || DISCIPLINE_META.Kyorugi;
                      return (
                        <tr key={comp.id} className={`border-b border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))/30] transition-colors ${i % 2 === 0 ? '' : 'bg-[hsl(var(--muted))/20]'}`}>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[hsl(var(--foreground))]">{comp.name}</div>
                            <div className="text-xs text-[hsl(var(--muted-foreground))]">{comp.city} · {comp.level}</div>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${meta.bg}`}>
                              {meta.icon}
                              {comp.comp_type}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-[hsl(var(--muted-foreground))] hidden lg:table-cell">
                            {comp.date_start || '—'} → {comp.date_end || '—'}
                          </td>
                          <td className="px-4 py-3 text-xs text-[hsl(var(--muted-foreground))] hidden lg:table-cell">
                            {comp.tatami_count}
                          </td>
                          <td className="px-4 py-3">
                            <StagingBadge status={comp.staging_status} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {comp.staging_status === 'staged' && (
                                <button
                                  onClick={() => handleUpdateStagingStatus(comp.id, 'open')}
                                  className="px-2.5 py-1 bg-green-50 text-green-700 border border-green-200 rounded-lg text-xs font-semibold hover:bg-green-100 transition-colors"
                                >
                                  Ouvrir
                                </button>
                              )}
                              {comp.staging_status === 'draft' && (
                                <button
                                  onClick={() => handleUpdateStagingStatus(comp.id, 'staged')}
                                  className="px-2.5 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-xs font-semibold hover:bg-amber-100 transition-colors"
                                >
                                  Mettre en scène
                                </button>
                              )}
                              <button className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors">
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Create & Configure ── */}
        {activeTab === 'create' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Main form */}
            <div className="lg:col-span-2 space-y-6">
              {/* Wizard steps */}
              <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-5">
                <WizardSteps current={wizardStep} steps={WIZARD_STEPS} />
              </div>

              {/* Step 0: Discipline */}
              {wizardStep === 0 && (
                <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-6">
                  <h2 className="font-bold text-lg text-[hsl(var(--foreground))] mb-1">Choisir la discipline</h2>
                  <p className="text-sm text-[hsl(var(--muted-foreground))] mb-6">La discipline détermine les catégories disponibles et les formats de brackets</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {DISCIPLINES.map(d => {
                      const meta = DISCIPLINE_META[d];
                      const isActive = form.discipline === d;
                      return (
                        <button
                          key={d}
                          onClick={() => setForm(prev => ({ ...prev, discipline: d, categories: [], bracketRules: [] }))}
                          className={`p-5 rounded-2xl border-2 text-left transition-all ${isActive ? meta.active : `${meta.bg} hover:shadow-sm`}`}
                        >
                          <div className="mb-3">{meta.icon}</div>
                          <div className="font-bold text-base mb-1">{d}</div>
                          <div className={`text-xs ${isActive ? 'text-white/80' : 'opacity-70'}`}>{meta.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-end mt-6">
                    <button onClick={() => setWizardStep(1)} className="flex items-center gap-2 px-5 py-2.5 bg-[hsl(var(--primary))] text-white rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity">
                      Suivant <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Step 1: Informations */}
              {wizardStep === 1 && (
                <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-6 space-y-5">
                  <div>
                    <h2 className="font-bold text-lg text-[hsl(var(--foreground))] mb-1">Informations générales</h2>
                    <p className="text-sm text-[hsl(var(--muted-foreground))]">Définissez les informations de base de la compétition</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className={labelCls}>Nom de la compétition *</label>
                      <input type="text" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="Ex: Championnat National Kyorugi 2026" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Niveau</label>
                      <select value={form.level} onChange={e => setForm(p => ({ ...p, level: e.target.value as CompLevel }))} className={selectCls}>
                        {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Organisateur</label>
                      <input type="text" value={form.organizer} onChange={e => setForm(p => ({ ...p, organizer: e.target.value }))} placeholder="Fédération / Ligue" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Date de début *</label>
                      <input type="date" value={form.dateStart} onChange={e => setForm(p => ({ ...p, dateStart: e.target.value }))} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Date de fin *</label>
                      <input type="date" value={form.dateEnd} onChange={e => setForm(p => ({ ...p, dateEnd: e.target.value }))} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Date limite d&apos;inscription *</label>
                      <input type="date" value={form.registrationDeadline} onChange={e => setForm(p => ({ ...p, registrationDeadline: e.target.value }))} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Capacité globale</label>
                      <input type="number" value={form.globalCapacity} onChange={e => setForm(p => ({ ...p, globalCapacity: e.target.value }))} placeholder="Ex: 500" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Lieu / Salle *</label>
                      <input type="text" value={form.venue} onChange={e => setForm(p => ({ ...p, venue: e.target.value }))} placeholder="Nom de la salle" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Ville *</label>
                      <input type="text" value={form.city} onChange={e => setForm(p => ({ ...p, city: e.target.value }))} placeholder="Ville" className={inputCls} />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelCls}>Adresse complète</label>
                      <input type="text" value={form.address} onChange={e => setForm(p => ({ ...p, address: e.target.value }))} placeholder="Adresse" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Email de contact *</label>
                      <input type="email" value={form.contactEmail} onChange={e => setForm(p => ({ ...p, contactEmail: e.target.value }))} placeholder="contact@federation.ma" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Téléphone de contact</label>
                      <input type="tel" value={form.contactPhone} onChange={e => setForm(p => ({ ...p, contactPhone: e.target.value }))} placeholder="+225 XX XX XX XX XX" className={inputCls} />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelCls}>Description</label>
                      <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} rows={3} placeholder="Description de la compétition..." className={`${inputCls} resize-none`} />
                    </div>
                  </div>

                  {/* Conditions */}
                  <div className="border border-[hsl(var(--border))] rounded-xl p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-[hsl(var(--foreground))]">Conditions d&apos;inscription</h3>
                    {[
                      { key: 'requireMedicalCert', label: 'Certificat médical obligatoire' },
                      { key: 'requireLicence', label: 'Licence fédérale obligatoire' },
                      { key: 'requireFederalInsurance', label: 'Assurance fédérale obligatoire' },
                      { key: 'isPublic', label: 'Compétition publique (visible sur le portail)' },
                      { key: 'lateRegistrationAllowed', label: 'Inscription tardive autorisée' },
                    ].map(item => (
                      <div key={item.key} className="flex items-center justify-between">
                        <span className="text-sm text-[hsl(var(--foreground))]">{item.label}</span>
                        <button
                          onClick={() => setForm(p => ({ ...p, [item.key]: !p[item.key as keyof CompetitionForm] }))}
                          className={`transition-colors ${form[item.key as keyof CompetitionForm] ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'}`}
                        >
                          {form[item.key as keyof CompetitionForm]
                            ? <ToggleRight className="w-7 h-7" />
                            : <ToggleLeft className="w-7 h-7" />
                          }
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between">
                    <button onClick={() => setWizardStep(0)} className="flex items-center gap-2 px-4 py-2.5 border border-[hsl(var(--border))] text-[hsl(var(--foreground))] rounded-xl text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">
                      <ArrowLeft className="w-4 h-4" /> Retour
                    </button>
                    <button onClick={() => setWizardStep(2)} className="flex items-center gap-2 px-5 py-2.5 bg-[hsl(var(--primary))] text-white rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity">
                      Suivant <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Step 2: Tatamis */}
              {wizardStep === 2 && (
                <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-6 space-y-5">
                  <div>
                    <h2 className="font-bold text-lg text-[hsl(var(--foreground))] mb-1">Configuration des Tatamis</h2>
                    <p className="text-sm text-[hsl(var(--muted-foreground))]">Définissez le nombre de tatamis et leurs paramètres</p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className={labelCls}>Nombre de tatamis *</label>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        value={form.tatamiCount}
                        onChange={e => setForm(p => ({ ...p, tatamiCount: e.target.value }))}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {form.tatamiConfigs.map(tatami => (
                      <div key={tatami.id} className="border border-[hsl(var(--border))] rounded-xl overflow-hidden">
                        <button
                          onClick={() => setExpandedTatami(expandedTatami === tatami.id ? null : tatami.id)}
                          className="w-full flex items-center justify-between px-4 py-3 bg-[hsl(var(--muted))/30] hover:bg-[hsl(var(--muted))/50] transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-[hsl(var(--primary))] text-white flex items-center justify-center text-xs font-bold">
                              {tatami.number}
                            </div>
                            <span className="font-semibold text-sm text-[hsl(var(--foreground))]">Tatami {tatami.number}</span>
                            <span className="text-xs text-[hsl(var(--muted-foreground))]">
                              {tatami.judgesMin}–{tatami.judgesMax} juges
                              {tatami.hasPss ? ' · PSS' : ''}
                              {tatami.hasScoring ? ' · Scoring' : ''}
                            </span>
                          </div>
                          {expandedTatami === tatami.id ? <ChevronUp className="w-4 h-4 text-[hsl(var(--muted-foreground))]" /> : <ChevronDown className="w-4 h-4 text-[hsl(var(--muted-foreground))]" />}
                        </button>
                        {expandedTatami === tatami.id && (
                          <div className="p-4 grid grid-cols-2 gap-4">
                            <div>
                              <label className={labelCls}>Juges minimum</label>
                              <input type="number" min="1" max="10" value={tatami.judgesMin} onChange={e => updateTatamiConfig(tatami.id, 'judgesMin', parseInt(e.target.value))} className={inputCls} />
                            </div>
                            <div>
                              <label className={labelCls}>Juges maximum</label>
                              <input type="number" min="1" max="10" value={tatami.judgesMax} onChange={e => updateTatamiConfig(tatami.id, 'judgesMax', parseInt(e.target.value))} className={inputCls} />
                            </div>
                            <div className="flex items-center justify-between col-span-2">
                              <span className="text-sm text-[hsl(var(--foreground))]">Système de scoring électronique</span>
                              <button onClick={() => updateTatamiConfig(tatami.id, 'hasScoring', !tatami.hasScoring)} className={tatami.hasScoring ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'}>
                                {tatami.hasScoring ? <ToggleRight className="w-7 h-7" /> : <ToggleLeft className="w-7 h-7" />}
                              </button>
                            </div>
                            <div className="flex items-center justify-between col-span-2">
                              <span className="text-sm text-[hsl(var(--foreground))]">Système PSS (Daedo/KPNP)</span>
                              <button onClick={() => updateTatamiConfig(tatami.id, 'hasPss', !tatami.hasPss)} className={tatami.hasPss ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'}>
                                {tatami.hasPss ? <ToggleRight className="w-7 h-7" /> : <ToggleLeft className="w-7 h-7" />}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between">
                    <button onClick={() => setWizardStep(1)} className="flex items-center gap-2 px-4 py-2.5 border border-[hsl(var(--border))] text-[hsl(var(--foreground))] rounded-xl text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">
                      <ArrowLeft className="w-4 h-4" /> Retour
                    </button>
                    <button onClick={() => setWizardStep(3)} className="flex items-center gap-2 px-5 py-2.5 bg-[hsl(var(--primary))] text-white rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity">
                      Suivant <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Step 3: Categories */}
              {wizardStep === 3 && (
                <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-bold text-lg text-[hsl(var(--foreground))] mb-1">Catégories de compétition</h2>
                      <p className="text-sm text-[hsl(var(--muted-foreground))]">Ajoutez les catégories pour {form.discipline}</p>
                    </div>
                    <button onClick={addCategory} className="flex items-center gap-1.5 px-3 py-2 bg-[hsl(var(--primary))/10] text-[hsl(var(--primary))] rounded-xl text-sm font-semibold hover:bg-[hsl(var(--primary))/20] transition-colors">
                      <Plus className="w-4 h-4" /> Ajouter
                    </button>
                  </div>

                  {form.categories.length === 0 ? (
                    <div className="text-center py-10 border-2 border-dashed border-[hsl(var(--border))] rounded-xl">
                      <Tag className="w-8 h-8 text-[hsl(var(--muted-foreground))] mx-auto mb-2 opacity-40" />
                      <p className="text-sm text-[hsl(var(--muted-foreground))]">Aucune catégorie ajoutée</p>
                      <button onClick={addCategory} className="mt-2 text-sm text-[hsl(var(--primary))] font-semibold hover:underline">+ Ajouter une catégorie</button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {form.categories.map((cat, idx) => (
                        <div key={cat.id} className="border border-[hsl(var(--border))] rounded-xl overflow-hidden">
                          <button
                            onClick={() => setExpandedCat(expandedCat === cat.id ? null : cat.id)}
                            className="w-full flex items-center justify-between px-4 py-3 bg-[hsl(var(--muted))/30] hover:bg-[hsl(var(--muted))/50] transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-full bg-[hsl(var(--primary))/15] text-[hsl(var(--primary))] text-xs font-bold flex items-center justify-center">{idx + 1}</span>
                              <span className="font-semibold text-sm text-[hsl(var(--foreground))]">{cat.name || 'Nouvelle catégorie'}</span>
                              {cat.gender && <span className="text-xs text-[hsl(var(--muted-foreground))]">{cat.gender} · {cat.ageGroup}</span>}
                            </div>
                            <div className="flex items-center gap-2">
                              <button onClick={e => { e.stopPropagation(); removeCategory(cat.id); }} className="p-1 text-red-400 hover:text-red-600 transition-colors">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              {expandedCat === cat.id ? <ChevronUp className="w-4 h-4 text-[hsl(var(--muted-foreground))]" /> : <ChevronDown className="w-4 h-4 text-[hsl(var(--muted-foreground))]" />}
                            </div>
                          </button>
                          {expandedCat === cat.id && (
                            <div className="p-4 grid grid-cols-2 gap-4">
                              <div className="col-span-2">
                                <label className={labelCls}>Nom de la catégorie</label>
                                <select value={cat.name} onChange={e => updateCategory(cat.id, 'name', e.target.value)} className={selectCls}>
                                  <option value="">— Sélectionner —</option>
                                  {getCatSuggestions(form.discipline).map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className={labelCls}>Genre</label>
                                <select value={cat.gender} onChange={e => updateCategory(cat.id, 'gender', e.target.value)} className={selectCls}>
                                  <option value="M">Masculin</option>
                                  <option value="F">Féminin</option>
                                  <option value="Mixte">Mixte</option>
                                </select>
                              </div>
                              <div>
                                <label className={labelCls}>Groupe d&apos;âge</label>
                                <select value={cat.ageGroup} onChange={e => updateCategory(cat.id, 'ageGroup', e.target.value)} className={selectCls}>
                                  {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className={labelCls}>Format de bracket</label>
                                <select value={cat.bracketFormat} onChange={e => updateCategory(cat.id, 'bracketFormat', e.target.value)} className={selectCls}>
                                  {BRACKET_FORMATS[form.discipline].map(f => <option key={f} value={f}>{f}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className={labelCls}>Max participants</label>
                                <input type="number" value={cat.maxParticipants} onChange={e => updateCategory(cat.id, 'maxParticipants', e.target.value)} className={inputCls} />
                              </div>
                              <div>
                                <label className={labelCls}>Frais d&apos;inscription (MAD)</label>
                                <input type="number" value={cat.entryFee} onChange={e => updateCategory(cat.id, 'entryFee', e.target.value)} placeholder="0" className={inputCls} />
                              </div>
                              <div>
                                <label className={labelCls}>Tatami assigné</label>
                                <select value={cat.tatamiId} onChange={e => updateCategory(cat.id, 'tatamiId', e.target.value)} className={selectCls}>
                                  <option value="">— Non assigné —</option>
                                  {form.tatamiConfigs.map(t => <option key={t.id} value={t.id}>Tatami {t.number}</option>)}
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-between">
                    <button onClick={() => setWizardStep(2)} className="flex items-center gap-2 px-4 py-2.5 border border-[hsl(var(--border))] text-[hsl(var(--foreground))] rounded-xl text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">
                      <ArrowLeft className="w-4 h-4" /> Retour
                    </button>
                    <button onClick={() => setWizardStep(4)} className="flex items-center gap-2 px-5 py-2.5 bg-[hsl(var(--primary))] text-white rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity">
                      Suivant <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Step 4: Bracket Rules */}
              {wizardStep === 4 && (
                <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-6 space-y-5">
                  <div>
                    <h2 className="font-bold text-lg text-[hsl(var(--foreground))] mb-1">Règles de génération des brackets</h2>
                    <p className="text-sm text-[hsl(var(--muted-foreground))]">Configurez les règles de tirage et de génération pour chaque catégorie</p>
                  </div>

                  {form.bracketRules.length === 0 ? (
                    <div className="text-center py-10 border-2 border-dashed border-[hsl(var(--border))] rounded-xl">
                      <Cpu className="w-8 h-8 text-[hsl(var(--muted-foreground))] mx-auto mb-2 opacity-40" />
                      <p className="text-sm text-[hsl(var(--muted-foreground))]">Aucune catégorie définie — revenez à l&apos;étape précédente</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {form.bracketRules.map(rule => (
                        <div key={rule.categoryId} className="border border-[hsl(var(--border))] rounded-xl p-4">
                          <div className="flex items-center gap-2 mb-4">
                            <Cpu className="w-4 h-4 text-[hsl(var(--primary))]" />
                            <span className="font-semibold text-sm text-[hsl(var(--foreground))]">{rule.categoryName || 'Catégorie sans nom'}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className={labelCls}>Format de bracket</label>
                              <select value={rule.format} onChange={e => updateBracketRule(rule.categoryId, 'format', e.target.value)} className={selectCls}>
                                {BRACKET_FORMATS[form.discipline].map(f => <option key={f} value={f}>{f}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Méthode de classement</label>
                              <select value={rule.seedingMethod} onChange={e => updateBracketRule(rule.categoryId, 'seedingMethod', e.target.value)} className={selectCls}>
                                <option value="random">Aléatoire</option>
                                <option value="ranking">Par classement</option>
                                <option value="manual">Manuel</option>
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Gestion des exemptions (bye)</label>
                              <select value={rule.byeHandling} onChange={e => updateBracketRule(rule.categoryId, 'byeHandling', e.target.value)} className={selectCls}>
                                <option value="random">Aléatoire</option>
                                <option value="top_seed">Meilleure tête de série</option>
                                <option value="lowest_seed">Dernière tête de série</option>
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Participants min</label>
                              <input type="number" min="2" value={rule.minParticipants} onChange={e => updateBracketRule(rule.categoryId, 'minParticipants', parseInt(e.target.value))} className={inputCls} />
                            </div>
                            <div className="flex items-center justify-between col-span-2">
                              <span className="text-sm text-[hsl(var(--foreground))]">Match pour la 3ème place</span>
                              <button onClick={() => updateBracketRule(rule.categoryId, 'thirdPlaceMatch', !rule.thirdPlaceMatch)} className={rule.thirdPlaceMatch ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'}>
                                {rule.thirdPlaceMatch ? <ToggleRight className="w-7 h-7" /> : <ToggleLeft className="w-7 h-7" />}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-between">
                    <button onClick={() => setWizardStep(3)} className="flex items-center gap-2 px-4 py-2.5 border border-[hsl(var(--border))] text-[hsl(var(--foreground))] rounded-xl text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">
                      <ArrowLeft className="w-4 h-4" /> Retour
                    </button>
                    <button onClick={() => setWizardStep(5)} className="flex items-center gap-2 px-5 py-2.5 bg-[hsl(var(--primary))] text-white rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity">
                      Suivant <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Step 5: Review & Stage */}
              {wizardStep === 5 && (
                <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-6 space-y-5">
                  <div>
                    <h2 className="font-bold text-lg text-[hsl(var(--foreground))] mb-1">Récapitulatif & Mise en scène</h2>
                    <p className="text-sm text-[hsl(var(--muted-foreground))]">Vérifiez la configuration avant de mettre la compétition en scène</p>
                  </div>

                  {/* Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-[hsl(var(--muted))/30] rounded-xl p-4">
                      <div className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-2">Informations</div>
                      <div className="space-y-1.5 text-sm">
                        <div><span className="text-[hsl(var(--muted-foreground))]">Nom :</span> <span className="font-semibold">{form.name || '—'}</span></div>
                        <div><span className="text-[hsl(var(--muted-foreground))]">Discipline :</span> <span className="font-semibold">{form.discipline}</span></div>
                        <div><span className="text-[hsl(var(--muted-foreground))]">Niveau :</span> <span className="font-semibold">{form.level}</span></div>
                        <div><span className="text-[hsl(var(--muted-foreground))]">Lieu :</span> <span className="font-semibold">{form.venue || '—'}, {form.city || '—'}</span></div>
                      </div>
                    </div>
                    <div className="bg-[hsl(var(--muted))/30] rounded-xl p-4">
                      <div className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-2">Dates</div>
                      <div className="space-y-1.5 text-sm">
                        <div><span className="text-[hsl(var(--muted-foreground))]">Début :</span> <span className="font-semibold">{form.dateStart || '—'}</span></div>
                        <div><span className="text-[hsl(var(--muted-foreground))]">Fin :</span> <span className="font-semibold">{form.dateEnd || '—'}</span></div>
                        <div><span className="text-[hsl(var(--muted-foreground))]">Inscriptions jusqu&apos;au :</span> <span className="font-semibold">{form.registrationDeadline || '—'}</span></div>
                      </div>
                    </div>
                    <div className="bg-[hsl(var(--muted))/30] rounded-xl p-4">
                      <div className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-2">Configuration</div>
                      <div className="space-y-1.5 text-sm">
                        <div><span className="text-[hsl(var(--muted-foreground))]">Tatamis :</span> <span className="font-semibold">{form.tatamiCount}</span></div>
                        <div><span className="text-[hsl(var(--muted-foreground))]">Catégories :</span> <span className="font-semibold">{form.categories.length}</span></div>
                        <div><span className="text-[hsl(var(--muted-foreground))]">Règles brackets :</span> <span className="font-semibold">{form.bracketRules.length}</span></div>
                      </div>
                    </div>
                    <div className="bg-[hsl(var(--muted))/30] rounded-xl p-4">
                      <div className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-2">Conditions</div>
                      <div className="space-y-1.5 text-sm">
                        <div className="flex items-center gap-1.5">
                          {form.requireMedicalCert ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <X className="w-3.5 h-3.5 text-gray-400" />}
                          <span>Certificat médical</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {form.requireLicence ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> : <X className="w-3.5 h-3.5 text-gray-400" />}
                          <span>Licence fédérale</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {form.isPublic ? <Globe className="w-3.5 h-3.5 text-blue-500" /> : <EyeOff className="w-3.5 h-3.5 text-gray-400" />}
                          <span>{form.isPublic ? 'Compétition publique' : 'Compétition privée'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Notes */}
                  <div>
                    <label className={labelCls}>Notes de mise en scène (internes)</label>
                    <textarea
                      value={form.stagingNotes}
                      onChange={e => setForm(p => ({ ...p, stagingNotes: e.target.value }))}
                      rows={3}
                      placeholder="Notes pour l'équipe d'organisation..."
                      className={`${inputCls} resize-none`}
                    />
                  </div>

                  {/* Info banner */}
                  <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                    <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div className="text-sm text-amber-800">
                      <p className="font-semibold mb-1">Avant la mise en scène</p>
                      <p>Une fois mise en scène, la compétition sera visible par l&apos;équipe fédérale. Les inscriptions athlètes ne s&apos;ouvriront qu&apos;après validation et ouverture explicite.</p>
                    </div>
                  </div>

                  <div className="flex justify-between gap-3">
                    <button onClick={() => setWizardStep(4)} className="flex items-center gap-2 px-4 py-2.5 border border-[hsl(var(--border))] text-[hsl(var(--foreground))] rounded-xl text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">
                      <ArrowLeft className="w-4 h-4" /> Retour
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleSaveDraft}
                        disabled={saving}
                        className="flex items-center gap-2 px-4 py-2.5 border border-[hsl(var(--border))] text-[hsl(var(--foreground))] rounded-xl text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors disabled:opacity-50"
                      >
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        Sauvegarder brouillon
                      </button>
                      <button
                        onClick={handleStageCompetition}
                        disabled={staging}
                        className="flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 shadow-sm"
                      >
                        {staging ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bookmark className="w-4 h-4" />}
                        Mettre en scène
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sidebar */}
            <div className="space-y-5">
              <CompletionChecklist form={form} />

              {/* Discipline info */}
              <div className={`rounded-2xl border p-5 ${DISCIPLINE_META[form.discipline].bg}`}>
                <div className="flex items-center gap-2 mb-2">
                  <span className={DISCIPLINE_META[form.discipline].color}>{DISCIPLINE_META[form.discipline].icon}</span>
                  <span className={`font-bold text-sm ${DISCIPLINE_META[form.discipline].color}`}>{form.discipline}</span>
                </div>
                <p className={`text-xs ${DISCIPLINE_META[form.discipline].color} opacity-80`}>
                  {form.discipline === 'Kyorugi' && 'Compétition de combat avec catégories de poids. Supports PSS Daedo/KPNP, vidéo-arbitrage et scoring électronique.'}
                  {form.discipline === 'Poomsae' && 'Compétition de formes avec notation par juges. Épreuves individuelles, en paire, en équipe et freestyle.'}
                  {form.discipline === 'Casse' && 'Compétition de cassage avec épreuves de vitesse, puissance et technique. Notation par jury.'}
                </p>
              </div>

              {/* Bracket formats */}
              <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-5">
                <h3 className="font-semibold text-sm text-[hsl(var(--foreground))] mb-3">Formats disponibles — {form.discipline}</h3>
                <div className="space-y-2">
                  {BRACKET_FORMATS[form.discipline].map(f => (
                    <div key={f} className="flex items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
                      <Zap className="w-3 h-3 text-[hsl(var(--primary))] flex-shrink-0" />
                      {f}
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick stats */}
              <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm p-5">
                <h3 className="font-semibold text-sm text-[hsl(var(--foreground))] mb-3">Configuration actuelle</h3>
                <div className="space-y-2">
                  {[
                    { label: 'Tatamis', value: form.tatamiCount || '0', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
                    { label: 'Catégories', value: form.categories.length.toString(), icon: <Tag className="w-3.5 h-3.5" /> },
                    { label: 'Règles brackets', value: form.bracketRules.length.toString(), icon: <Cpu className="w-3.5 h-3.5" /> },
                  ].map(item => (
                    <div key={item.label} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-1.5 text-[hsl(var(--muted-foreground))]">
                        {item.icon}
                        {item.label}
                      </div>
                      <span className="font-bold text-[hsl(var(--foreground))]">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
