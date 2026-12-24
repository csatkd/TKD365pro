'use client';
import React, { useState, useCallback, useId } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { syncCompetitionCategoriesNonDestructive } from '@/lib/competitionCategoriesSync';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Clock, Shield, Plus, Trash2, Save, Send, ChevronDown, ChevronUp, ArrowLeft, CheckCircle2, AlertCircle, Swords, Star, Layers, Info, Tag, Globe, FileText, GripVertical, Radio, RefreshCw, Zap, LayoutGrid, ChevronRight, Timer, Shuffle, Award, Cpu } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type BracketType = 'single_elimination' | 'double_elimination' | 'round_robin' | 'pools_elimination' | 'ranked';
type CompLevel = 'National' | 'Régional' | 'Local' | 'International' | 'Interclubs';

interface PhaseDate {
  id: string;
  label: string;
  date: string;
  time: string;
  description: string;
}

interface TatamiConfig {
  id: string;
  number: number;
  label: string;
  discipline: Discipline;
  capacity: number;
  isActive: boolean;
}

interface CategoryEntry {
  id: string;
  name: string;
  gender: 'H' | 'F' | 'Mixte';
  ageGroup: string;
  weightClass: string;
  bracketType: BracketType;
  maxParticipants: number;
  entryFee: string;
  autoAdvance: boolean;
  autoAdvanceThreshold: number;
  tatamiId: string;
}

interface AutoAdvanceSettings {
  enabled: boolean;
  advanceOnWin: boolean;
  advanceDelay: number;
  requireConfirmation: boolean;
  notifyOnAdvance: boolean;
  skipByeRounds: boolean;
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
  capacity: number;
  categories: CategoryEntry[];
  phaseDates: PhaseDate[];
  tatamiConfigs: TatamiConfig[];
  autoAdvance: AutoAdvanceSettings;
  requireMedicalCert: boolean;
  requireLicence: boolean;
  requireFederalInsurance: boolean;
  contactEmail: string;
  contactPhone: string;
  isPublic: boolean;
  stagingStatus: 'draft' | 'configured' | 'staged' | 'open' | 'locked';
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];

const DISCIPLINE_META: Record<Discipline, { icon: React.ReactNode; color: string; active: string; desc: string; bg: string }> = {
  Kyorugi: {
    icon: <Swords className="w-4 h-4" />,
    color: 'border-orange-200 text-orange-700',
    active: 'bg-orange-500 text-white border-transparent shadow-md',
    desc: 'Combat — catégories de poids',
    bg: 'bg-orange-50',
  },
  Poomsae: {
    icon: <Star className="w-4 h-4" />,
    color: 'border-blue-200 text-blue-700',
    active: 'bg-blue-600 text-white border-transparent shadow-md',
    desc: 'Formes — individuel & équipe',
    bg: 'bg-blue-50',
  },
  Casse: {
    icon: <Layers className="w-4 h-4" />,
    color: 'border-purple-200 text-purple-700',
    active: 'bg-purple-600 text-white border-transparent shadow-md',
    desc: 'Cassage — vitesse & puissance',
    bg: 'bg-purple-50',
  },
};

const BRACKET_TYPE_LABELS: Record<BracketType, string> = {
  single_elimination: 'Élimination directe',
  double_elimination: 'Double élimination',
  round_robin: 'Round Robin',
  pools_elimination: 'Poules + Élimination',
  ranked: 'Individuel classé',
};

const BRACKET_TYPES_BY_DISCIPLINE: Record<Discipline, BracketType[]> = {
  Kyorugi: ['single_elimination', 'double_elimination', 'pools_elimination'],
  Poomsae: ['ranked', 'round_robin', 'pools_elimination'],
  Casse: ['ranked', 'single_elimination', 'round_robin'],
};

const LEVELS: CompLevel[] = ['National', 'Régional', 'Local', 'International', 'Interclubs'];

const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Espoir'];

const WEIGHT_CLASSES_KYORUGI = [
  '-20kg', '-23kg', '-26kg', '-30kg', '-35kg', '-40kg', '-45kg', '-49kg',
  '-51kg', '-53kg', '-55kg', '-57kg', '-59kg', '-62kg', '-63kg', '-65kg',
  '-67kg', '-68kg', '-70kg', '-73kg', '-74kg', '-78kg', '-80kg', '+80kg', 'Toutes catégories'
];

const PHASE_LABELS = [
  'Ouverture des inscriptions',
  'Clôture des inscriptions',
  'Pesée officielle',
  'Tirage au sort',
  'Début des compétitions',
  'Demi-finales',
  'Finales',
  'Cérémonie de remise des prix',
];

// ─── Default Values ────────────────────────────────────────────────────────────

const defaultAutoAdvance: AutoAdvanceSettings = {
  enabled: true,
  advanceOnWin: true,
  advanceDelay: 30,
  requireConfirmation: false,
  notifyOnAdvance: true,
  skipByeRounds: true,
};

const defaultForm: CompetitionForm = {
  name: '',
  discipline: 'Kyorugi',
  level: 'Régional',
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
  capacity: 128,
  categories: [],
  phaseDates: [],
  tatamiConfigs: [],
  autoAdvance: defaultAutoAdvance,
  requireMedicalCert: true,
  requireLicence: true,
  requireFederalInsurance: true,
  contactEmail: '',
  contactPhone: '',
  isPublic: true,
  stagingStatus: 'draft',
};

// ─── Step Config ──────────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, label: 'Discipline & Infos', icon: <Trophy className="w-4 h-4" /> },
  { id: 2, label: 'Catégories', icon: <Tag className="w-4 h-4" /> },
  { id: 3, label: 'Dates & Phases', icon: <Calendar className="w-4 h-4" /> },
  { id: 4, label: 'Tatamis / Rings', icon: <LayoutGrid className="w-4 h-4" /> },
  { id: 5, label: 'Avancement Auto', icon: <Cpu className="w-4 h-4" /> },
  { id: 6, label: 'Récapitulatif', icon: <CheckCircle2 className="w-4 h-4" /> },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function CompetitionCreationPage() {
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<CompetitionForm>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [expandedPhase, setExpandedPhase] = useState<string | null>(null);
  const uid = useId();

  // ─── Helpers ────────────────────────────────────────────────────────────────

  const updateForm = useCallback(<K extends keyof CompetitionForm>(key: K, value: CompetitionForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
  }, []);

  const updateAutoAdvance = useCallback(<K extends keyof AutoAdvanceSettings>(key: K, value: AutoAdvanceSettings[K]) => {
    setForm(prev => ({ ...prev, autoAdvance: { ...prev.autoAdvance, [key]: value } }));
  }, []);

  // ─── Categories ─────────────────────────────────────────────────────────────

  const addCategory = useCallback(() => {
    const newCat: CategoryEntry = {
      id: `cat-${Date.now()}`,
      name: '',
      gender: 'H',
      ageGroup: 'Senior',
      weightClass: '-68kg',
      bracketType: BRACKET_TYPES_BY_DISCIPLINE[form.discipline][0],
      maxParticipants: 32,
      entryFee: '',
      autoAdvance: form.autoAdvance.enabled,
      autoAdvanceThreshold: 1,
      tatamiId: form.tatamiConfigs[0]?.id ?? '',
    };
    setForm(prev => ({ ...prev, categories: [...prev.categories, newCat] }));
    setExpandedCategory(newCat.id);
  }, [form.discipline, form.autoAdvance.enabled, form.tatamiConfigs]);

  const updateCategory = useCallback((id: string, key: keyof CategoryEntry, value: unknown) => {
    setForm(prev => ({
      ...prev,
      categories: prev.categories.map(c => c.id === id ? { ...c, [key]: value } : c),
    }));
  }, []);

  const removeCategory = useCallback((id: string) => {
    setForm(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
  }, []);

  // ─── Phase Dates ────────────────────────────────────────────────────────────

  const addPhase = useCallback(() => {
    const newPhase: PhaseDate = {
      id: `phase-${Date.now()}`,
      label: PHASE_LABELS[form.phaseDates.length % PHASE_LABELS.length],
      date: '',
      time: '',
      description: '',
    };
    setForm(prev => ({ ...prev, phaseDates: [...prev.phaseDates, newPhase] }));
    setExpandedPhase(newPhase.id);
  }, [form.phaseDates.length]);

  const updatePhase = useCallback((id: string, key: keyof PhaseDate, value: string) => {
    setForm(prev => ({
      ...prev,
      phaseDates: prev.phaseDates.map(p => p.id === id ? { ...p, [key]: value } : p),
    }));
  }, []);

  const removePhase = useCallback((id: string) => {
    setForm(prev => ({ ...prev, phaseDates: prev.phaseDates.filter(p => p.id !== id) }));
  }, []);

  // ─── Tatamis ────────────────────────────────────────────────────────────────

  const addTatami = useCallback(() => {
    const num = form.tatamiConfigs.length + 1;
    const newTatami: TatamiConfig = {
      id: `tatami-${Date.now()}`,
      number: num,
      label: `Tatami ${num}`,
      discipline: form.discipline,
      capacity: 2,
      isActive: true,
    };
    setForm(prev => ({ ...prev, tatamiConfigs: [...prev.tatamiConfigs, newTatami] }));
  }, [form.tatamiConfigs.length, form.discipline]);

  const updateTatami = useCallback((id: string, key: keyof TatamiConfig, value: unknown) => {
    setForm(prev => ({
      ...prev,
      tatamiConfigs: prev.tatamiConfigs.map(t => t.id === id ? { ...t, [key]: value } : t),
    }));
  }, []);

  const removeTatami = useCallback((id: string) => {
    setForm(prev => ({ ...prev, tatamiConfigs: prev.tatamiConfigs.filter(t => t.id !== id) }));
  }, []);

  const generateTatamis = useCallback((count: number) => {
    const tatamis: TatamiConfig[] = Array.from({ length: count }, (_, i) => ({
      id: `tatami-gen-${i + 1}-${Date.now()}`,
      number: i + 1,
      label: `Tatami ${i + 1}`,
      discipline: form.discipline,
      capacity: 2,
      isActive: true,
    }));
    setForm(prev => ({ ...prev, tatamiConfigs: tatamis }));
  }, [form.discipline]);

  // ─── Save ────────────────────────────────────────────────────────────────────

  const handleSave = useCallback(async (publish = false) => {
    if (!form.name.trim()) {
      addToast('Le nom de la compétition est requis.', 'error');
      setStep(1);
      return;
    }
    if (publish && form.categories.length === 0) {
      addToast('Ajoutez au moins une catégorie avant de publier la compétition.', 'error');
      setStep(2);
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        name: form.name,
        comp_type: form.discipline,
        status: 'à venir' as const,
        date_start: form.dateStart,
        date_end: form.dateEnd,
        registration_deadline: form.registrationDeadline,
        venue: form.venue,
        city: form.city,
        address: form.address,
        organizer: form.organizer,
        capacity: form.capacity,
        tatami_count: form.tatamiConfigs.length,
        tatami_configs: form.tatamiConfigs,
        bracket_rules: form.categories.map(c => ({
          category_id: c.id,
          bracket_type: c.bracketType,
          auto_advance: c.autoAdvance,
          auto_advance_threshold: c.autoAdvanceThreshold,
        })),
        require_medical_cert: form.requireMedicalCert,
        require_licence: form.requireLicence,
        require_federal_insurance: form.requireFederalInsurance,
        contact_email: form.contactEmail,
        contact_phone: form.contactPhone,
        is_public: form.isPublic,
        staging_status: publish ? 'open' : 'draft',
        level: form.level,
        created_by: user?.id ?? null,
        published: publish,
        published_at: publish ? new Date().toISOString() : null,
      };

      let competitionId = savedId;

      if (savedId) {
        const { error } = await supabase.from('competitions').update(payload).eq('id', savedId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('competitions').insert(payload).select('id').single();
        if (error) throw error;
        competitionId = data.id;
        setSavedId(data.id);
      }

      // Sync categories non-destructively (update in place, insert new, delete removed last)
      if (form.categories.length > 0 && competitionId) {
        const { persistedIdByLocalId } = await syncCompetitionCategoriesNonDestructive(
          supabase,
          competitionId,
          form.categories.map((c, idx) => ({
            localId: c.id,
            row: {
              competition_id: competitionId,
              name: c.name || `${c.ageGroup} ${c.gender} ${c.weightClass}`,
              comp_type: form.discipline,
              gender: c.gender,
              age_group: c.ageGroup,
              weight_class: c.weightClass,
              bracket_type: c.bracketType,
              max_participants: c.maxParticipants,
              is_active: true,
              sort_order: idx,
              created_by: user?.id ?? null,
            },
          })),
        );

        setForm(prev => ({
          ...prev,
          categories: prev.categories.map(c => ({
            ...c,
            id: persistedIdByLocalId.get(c.id) ?? c.id,
          })),
        }));
      }

      addToast(
        publish ? 'Compétition publiée avec succès !' : 'Compétition sauvegardée en brouillon.',
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.';
      addToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [form, savedId, user, addToast]);

  // ─── Validation ──────────────────────────────────────────────────────────────

  const canProceed = useCallback((fromStep: number): boolean => {
    if (fromStep === 1) return form.name.trim().length > 0 && form.dateStart.length > 0;
    if (fromStep === 2) return form.categories.length > 0;
    return true;
  }, [form.name, form.dateStart, form.categories.length]);

  // ─── Discipline color helper ─────────────────────────────────────────────────

  const discColor = (d: Discipline) => {
    if (d === 'Kyorugi') return 'text-orange-600';
    if (d === 'Poomsae') return 'text-blue-600';
    return 'text-purple-600';
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Link href="/competitions" className="p-2 rounded-lg hover:bg-gray-100 transition-colors text-gray-500">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Trophy className="w-6 h-6 text-orange-500" />
              Créer une Compétition
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Configurez discipline, catégories, phases, tatamis et avancement automatique
            </p>
          </div>
          {savedId && (
            <span className="ml-auto flex items-center gap-1.5 text-xs bg-green-50 text-green-700 border border-green-200 px-3 py-1.5 rounded-full font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Brouillon sauvegardé
            </span>
          )}
        </div>

        {/* Step Indicator */}
        <div className="flex items-center gap-0 mb-8 overflow-x-auto pb-2">
          {STEPS.map((s, idx) => (
            <React.Fragment key={s.id}>
              <button
                onClick={() => setStep(s.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                  step === s.id
                    ? 'bg-white shadow-sm border border-gray-200 text-gray-900'
                    : step > s.id
                    ? 'text-green-600 hover:bg-green-50' :'text-gray-400 hover:bg-gray-100'
                }`}
              >
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                  step > s.id ? 'bg-green-500 text-white' : step === s.id ? 'bg-gray-900 text-white' : 'bg-gray-200 text-gray-500'
                }`}>
                  {step > s.id ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.id}
                </span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
              {idx < STEPS.length - 1 && (
                <ChevronRight className={`w-4 h-4 flex-shrink-0 mx-1 ${step > s.id ? 'text-green-400' : 'text-gray-300'}`} />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* ── STEP 1: Discipline & Infos ─────────────────────────────────────── */}
        {step === 1 && (
          <div className="space-y-6">
            {/* Discipline */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Swords className="w-4 h-4 text-orange-500" /> Discipline
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {DISCIPLINES.map(d => (
                  <button
                    key={d}
                    onClick={() => updateForm('discipline', d)}
                    className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                      form.discipline === d
                        ? DISCIPLINE_META[d].active
                        : `${DISCIPLINE_META[d].bg} ${DISCIPLINE_META[d].color} hover:shadow-sm`
                    }`}
                  >
                    <span className="text-xl">{DISCIPLINE_META[d].icon}</span>
                    <span className="font-semibold text-sm">{d}</span>
                    <span className={`text-xs ${form.discipline === d ? 'opacity-80' : 'opacity-60'}`}>
                      {DISCIPLINE_META[d].desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Basic Info */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <FileText className="w-4 h-4 text-gray-500" /> Informations générales
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Nom de la compétition <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => updateForm('name', e.target.value)}
                    placeholder="Ex: Championnat National Kyorugi 2026"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Niveau</label>
                  <select
                    value={form.level}
                    onChange={e => updateForm('level', e.target.value as CompLevel)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  >
                    {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Organisateur</label>
                  <input
                    type="text"
                    value={form.organizer}
                    onChange={e => updateForm('organizer', e.target.value)}
                    placeholder="Fédération / Club"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Date de début <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={form.dateStart}
                    onChange={e => updateForm('dateStart', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Date de fin</label>
                  <input
                    type="date"
                    value={form.dateEnd}
                    onChange={e => updateForm('dateEnd', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Clôture des inscriptions</label>
                  <input
                    type="date"
                    value={form.registrationDeadline}
                    onChange={e => updateForm('registrationDeadline', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Capacité totale</label>
                  <input
                    type="number"
                    min={1}
                    value={form.capacity}
                    onChange={e => updateForm('capacity', parseInt(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              </div>

              {/* Late registration toggle */}
              <div className="mt-4 flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div>
                  <p className="text-sm font-medium text-gray-700">Inscriptions tardives</p>
                  <p className="text-xs text-gray-500">Autoriser les inscriptions après la date limite</p>
                </div>
                <button
                  onClick={() => updateForm('lateRegistrationAllowed', !form.lateRegistrationAllowed)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.lateRegistrationAllowed ? 'bg-orange-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${form.lateRegistrationAllowed ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
              {form.lateRegistrationAllowed && (
                <div className="mt-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Date limite tardive</label>
                  <input
                    type="date"
                    value={form.lateRegistrationDeadline}
                    onChange={e => updateForm('lateRegistrationDeadline', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              )}
            </div>

            {/* Location */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-gray-500" /> Lieu
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Salle / Venue</label>
                  <input type="text" value={form.venue} onChange={e => updateForm('venue', e.target.value)}
                    placeholder="Palais des Sports" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ville</label>
                  <input type="text" value={form.city} onChange={e => updateForm('city', e.target.value)}
                    list="ci-municipalities"
                    placeholder="Commune" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Adresse complète</label>
                  <input type="text" value={form.address} onChange={e => updateForm('address', e.target.value)}
                    placeholder="Rue, quartier..." className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
                </div>
              </div>
            </div>

            {/* Requirements */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Shield className="w-4 h-4 text-gray-500" /> Documents requis
              </h2>
              <div className="space-y-3">
                {[
                  { key: 'requireMedicalCert' as const, label: 'Certificat médical', desc: 'Obligatoire pour participer' },
                  { key: 'requireLicence' as const, label: 'Licence fédérale', desc: 'Licence valide en cours' },
                  { key: 'requireFederalInsurance' as const, label: 'Assurance fédérale', desc: 'Couverture assurance active' },
                ].map(item => (
                  <div key={item.key} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div>
                      <p className="text-sm font-medium text-gray-700">{item.label}</p>
                      <p className="text-xs text-gray-500">{item.desc}</p>
                    </div>
                    <button
                      onClick={() => updateForm(item.key, !form[item.key])}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form[item.key] ? 'bg-orange-500' : 'bg-gray-300'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${form[item.key] ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Contact & Visibility */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Globe className="w-4 h-4 text-gray-500" /> Contact & Visibilité
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email de contact</label>
                  <input type="email" value={form.contactEmail} onChange={e => updateForm('contactEmail', e.target.value)}
                    placeholder="fitkd@aviso.ci" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Téléphone</label>
                  <input type="tel" value={form.contactPhone} onChange={e => updateForm('contactPhone', e.target.value)}
                    placeholder="+225 XX XX XX XX XX" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div>
                  <p className="text-sm font-medium text-gray-700">Compétition publique</p>
                  <p className="text-xs text-gray-500">Visible sur le portail public</p>
                </div>
                <button
                  onClick={() => updateForm('isPublic', !form.isPublic)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.isPublic ? 'bg-orange-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${form.isPublic ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── STEP 2: Categories ────────────────────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <Tag className="w-4 h-4 text-gray-500" />
                  Catégories de compétition
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${DISCIPLINE_META[form.discipline].bg} ${DISCIPLINE_META[form.discipline].color}`}>
                    {form.discipline}
                  </span>
                </h2>
                <button
                  onClick={addCategory}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Ajouter
                </button>
              </div>

              {form.categories.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <Tag className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-medium">Aucune catégorie ajoutée</p>
                  <p className="text-xs mt-1">Cliquez sur &quot;Ajouter&quot; pour créer une catégorie</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {form.categories.map((cat, idx) => (
                    <div key={cat.id} className="border border-gray-200 rounded-xl overflow-hidden">
                      <div
                        className="flex items-center gap-3 p-4 cursor-pointer hover:bg-gray-50 transition-colors"
                        onClick={() => setExpandedCategory(expandedCategory === cat.id ? null : cat.id)}
                      >
                        <GripVertical className="w-4 h-4 text-gray-300 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {cat.name || `Catégorie ${idx + 1} — ${cat.ageGroup} ${cat.gender} ${cat.weightClass}`}
                          </p>
                          <p className="text-xs text-gray-500">
                            {BRACKET_TYPE_LABELS[cat.bracketType]} · Max {cat.maxParticipants} athlètes
                            {cat.autoAdvance && <span className="ml-2 text-green-600">⚡ Auto-avancement</span>}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={e => { e.stopPropagation(); removeCategory(cat.id); }}
                            className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {expandedCategory === cat.id ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                        </div>
                      </div>

                      {expandedCategory === cat.id && (
                        <div className="border-t border-gray-100 p-4 bg-gray-50">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="md:col-span-3">
                              <label className="block text-xs font-medium text-gray-600 mb-1">Nom personnalisé (optionnel)</label>
                              <input
                                type="text"
                                value={cat.name}
                                onChange={e => updateCategory(cat.id, 'name', e.target.value)}
                                placeholder="Ex: Senior Homme -68kg"
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Genre</label>
                              <select value={cat.gender} onChange={e => updateCategory(cat.id, 'gender', e.target.value as 'H' | 'F' | 'Mixte')}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white">
                                <option value="H">Homme</option>
                                <option value="F">Femme</option>
                                <option value="Mixte">Mixte</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Groupe d&apos;âge</label>
                              <select value={cat.ageGroup} onChange={e => updateCategory(cat.id, 'ageGroup', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white">
                                {AGE_GROUPS.map(ag => <option key={ag} value={ag}>{ag}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Catégorie de poids</label>
                              <select value={cat.weightClass} onChange={e => updateCategory(cat.id, 'weightClass', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white">
                                {WEIGHT_CLASSES_KYORUGI.map(w => <option key={w} value={w}>{w}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Format de bracket</label>
                              <select value={cat.bracketType} onChange={e => updateCategory(cat.id, 'bracketType', e.target.value as BracketType)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white">
                                {BRACKET_TYPES_BY_DISCIPLINE[form.discipline].map(bt => (
                                  <option key={bt} value={bt}>{BRACKET_TYPE_LABELS[bt]}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Max participants</label>
                              <input type="number" min={2} max={256} value={cat.maxParticipants}
                                onChange={e => updateCategory(cat.id, 'maxParticipants', parseInt(e.target.value) || 32)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white" />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Frais d&apos;inscription (FCFA)</label>
                              <input type="text" value={cat.entryFee}
                                onChange={e => updateCategory(cat.id, 'entryFee', e.target.value)}
                                placeholder="500"
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white" />
                            </div>
                            {form.tatamiConfigs.length > 0 && (
                              <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">Tatami assigné</label>
                                <select value={cat.tatamiId} onChange={e => updateCategory(cat.id, 'tatamiId', e.target.value)}
                                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white">
                                  <option value="">— Non assigné —</option>
                                  {form.tatamiConfigs.map(t => (
                                    <option key={t.id} value={t.id}>{t.label}</option>
                                  ))}
                                </select>
                              </div>
                            )}
                            {/* Auto-advance per category */}
                            <div className="md:col-span-3 flex items-center justify-between p-3 bg-white rounded-lg border border-gray-200">
                              <div>
                                <p className="text-xs font-medium text-gray-700">Avancement automatique pour cette catégorie</p>
                                <p className="text-xs text-gray-500">Le vainqueur avance automatiquement au tour suivant</p>
                              </div>
                              <button
                                onClick={() => updateCategory(cat.id, 'autoAdvance', !cat.autoAdvance)}
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${cat.autoAdvance ? 'bg-green-500' : 'bg-gray-300'}`}
                              >
                                <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${cat.autoAdvance ? 'translate-x-5' : 'translate-x-0.5'}`} />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── STEP 3: Phase Dates ───────────────────────────────────────────── */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-gray-500" /> Dates & Phases de compétition
                </h2>
                <button
                  onClick={addPhase}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Ajouter une phase
                </button>
              </div>

              {form.phaseDates.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <Calendar className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-medium">Aucune phase définie</p>
                  <p className="text-xs mt-1">Ajoutez les étapes clés de votre compétition</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {form.phaseDates.map((phase, idx) => (
                    <div key={phase.id} className="border border-gray-200 rounded-xl overflow-hidden">
                      <div
                        className="flex items-center gap-3 p-4 cursor-pointer hover:bg-gray-50 transition-colors"
                        onClick={() => setExpandedPhase(expandedPhase === phase.id ? null : phase.id)}
                      >
                        <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center text-xs font-bold flex-shrink-0">
                          {idx + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900">{phase.label || `Phase ${idx + 1}`}</p>
                          <p className="text-xs text-gray-500">
                            {phase.date ? `${phase.date}${phase.time ? ` à ${phase.time}` : ''}` : 'Date non définie'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={e => { e.stopPropagation(); removePhase(phase.id); }}
                            className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {expandedPhase === phase.id ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                        </div>
                      </div>

                      {expandedPhase === phase.id && (
                        <div className="border-t border-gray-100 p-4 bg-gray-50">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="md:col-span-3">
                              <label className="block text-xs font-medium text-gray-600 mb-1">Libellé de la phase</label>
                              <select value={phase.label} onChange={e => updatePhase(phase.id, 'label', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white">
                                {PHASE_LABELS.map(l => <option key={l} value={l}>{l}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Date</label>
                              <input type="date" value={phase.date} onChange={e => updatePhase(phase.id, 'date', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white" />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Heure</label>
                              <input type="time" value={phase.time} onChange={e => updatePhase(phase.id, 'time', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white" />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">Description (optionnel)</label>
                              <input type="text" value={phase.description} onChange={e => updatePhase(phase.id, 'description', e.target.value)}
                                placeholder="Détails supplémentaires..."
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white" />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick phase templates */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Zap className="w-4 h-4 text-yellow-500" /> Modèles rapides
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {[
                  { label: 'Compétition 1 jour', phases: ['Ouverture des inscriptions', 'Clôture des inscriptions', 'Pesée officielle', 'Début des compétitions', 'Finales', 'Cérémonie de remise des prix'] },
                  { label: 'Compétition 2 jours', phases: ['Ouverture des inscriptions', 'Clôture des inscriptions', 'Pesée officielle', 'Tirage au sort', 'Début des compétitions', 'Demi-finales', 'Finales', 'Cérémonie de remise des prix'] },
                ].map(template => (
                  <button
                    key={template.label}
                    onClick={() => {
                      const phases = template.phases.map((label, i) => ({
                        id: `phase-tpl-${i}-${Date.now()}`,
                        label,
                        date: '',
                        time: '',
                        description: '',
                      }));
                      setForm(prev => ({ ...prev, phaseDates: phases }));
                    }}
                    className="px-3 py-2 text-xs font-medium text-gray-600 bg-gray-50 border border-gray-200 rounded-lg hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700 transition-colors text-left"
                  >
                    {template.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── STEP 4: Tatamis / Rings ───────────────────────────────────────── */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-gray-500" /> Configuration Tatamis / Rings
                </h2>
                <button
                  onClick={addTatami}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Ajouter
                </button>
              </div>

              {/* Quick generate */}
              <div className="mb-4 p-3 bg-gray-50 rounded-lg border border-gray-200">
                <p className="text-xs font-medium text-gray-600 mb-2 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-yellow-500" /> Génération rapide
                </p>
                <div className="flex flex-wrap gap-2">
                  {[2, 4, 6, 8, 10, 12].map(n => (
                    <button
                      key={n}
                      onClick={() => generateTatamis(n)}
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-gray-200 rounded-lg hover:bg-orange-50 hover:border-orange-300 hover:text-orange-700 transition-colors"
                    >
                      {n} tatamis
                    </button>
                  ))}
                </div>
              </div>

              {form.tatamiConfigs.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <LayoutGrid className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-medium">Aucun tatami configuré</p>
                  <p className="text-xs mt-1">Utilisez la génération rapide ou ajoutez manuellement</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {form.tatamiConfigs.map(tatami => (
                    <div key={tatami.id} className={`border rounded-xl p-4 transition-all ${tatami.isActive ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50 opacity-60'}`}>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold ${
                            tatami.discipline === 'Kyorugi' ? 'bg-orange-100 text-orange-600' :
                            tatami.discipline === 'Poomsae'? 'bg-blue-100 text-blue-600' : 'bg-purple-100 text-purple-600'
                          }`}>
                            {tatami.number}
                          </div>
                          <div>
                            <input
                              type="text"
                              value={tatami.label}
                              onChange={e => updateTatami(tatami.id, 'label', e.target.value)}
                              className="text-sm font-medium text-gray-900 bg-transparent border-none outline-none focus:bg-white focus:border focus:border-gray-300 focus:rounded px-1 w-28"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => updateTatami(tatami.id, 'isActive', !tatami.isActive)}
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${tatami.isActive ? 'bg-green-500' : 'bg-gray-300'}`}
                          >
                            <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${tatami.isActive ? 'translate-x-5' : 'translate-x-0.5'}`} />
                          </button>
                          <button onClick={() => removeTatami(tatami.id)} className="p-1 text-red-400 hover:text-red-600 rounded transition-colors">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">Discipline</label>
                          <select value={tatami.discipline} onChange={e => updateTatami(tatami.id, 'discipline', e.target.value as Discipline)}
                            className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-orange-400">
                            {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">Capacité (matchs)</label>
                          <input type="number" min={1} value={tatami.capacity}
                            onChange={e => updateTatami(tatami.id, 'capacity', parseInt(e.target.value) || 1)}
                            className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {form.tatamiConfigs.length > 0 && (
                <div className="mt-4 p-3 bg-blue-50 border border-blue-100 rounded-lg flex items-start gap-2">
                  <Info className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-blue-700">
                    <strong>{form.tatamiConfigs.filter(t => t.isActive).length} tatamis actifs</strong> configurés.
                    Les catégories peuvent être assignées à des tatamis spécifiques dans l&apos;étape Catégories.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── STEP 5: Auto-Advance ──────────────────────────────────────────── */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-gray-500" /> Avancement automatique
                </h2>
                <button
                  onClick={() => updateAutoAdvance('enabled', !form.autoAdvance.enabled)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.autoAdvance.enabled ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${form.autoAdvance.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
              <p className="text-sm text-gray-500 mb-6">
                Configure comment les vainqueurs progressent automatiquement dans le bracket
              </p>

              <div className={`space-y-4 transition-opacity ${form.autoAdvance.enabled ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
                {[
                  {
                    key: 'advanceOnWin' as const,
                    label: 'Avancement sur victoire',
                    desc: 'Le vainqueur est automatiquement placé au match suivant dès la fin du combat',
                    icon: <Award className="w-4 h-4 text-green-500" />,
                  },
                  {
                    key: 'requireConfirmation' as const,
                    label: 'Confirmation requise',
                    desc: 'Un arbitre ou staff doit confirmer le résultat avant l\'avancement',
                    icon: <Shield className="w-4 h-4 text-blue-500" />,
                  },
                  {
                    key: 'notifyOnAdvance' as const,
                    label: 'Notification d\'avancement',
                    desc: 'Envoyer une notification à l\'athlète et au coach lors de l\'avancement',
                    icon: <Radio className="w-4 h-4 text-orange-500" />,
                  },
                  {
                    key: 'skipByeRounds' as const,
                    label: 'Passer les tours BYE',
                    desc: 'Les athlètes avec un BYE avancent automatiquement sans attente',
                    icon: <Shuffle className="w-4 h-4 text-purple-500" />,
                  },
                ].map(item => (
                  <div key={item.key} className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5">{item.icon}</div>
                      <div>
                        <p className="text-sm font-medium text-gray-800">{item.label}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => updateAutoAdvance(item.key, !form.autoAdvance[item.key])}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors flex-shrink-0 ml-4 ${form.autoAdvance[item.key] ? 'bg-green-500' : 'bg-gray-300'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${form.autoAdvance[item.key] ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>
                ))}

                {/* Delay setting */}
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                  <div className="flex items-center gap-3 mb-3">
                    <Timer className="w-4 h-4 text-gray-500" />
                    <div>
                      <p className="text-sm font-medium text-gray-800">Délai d&apos;avancement</p>
                      <p className="text-xs text-gray-500">Temps d&apos;attente avant l&apos;avancement automatique (secondes)</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min={0}
                      max={300}
                      step={15}
                      value={form.autoAdvance.advanceDelay}
                      onChange={e => updateAutoAdvance('advanceDelay', parseInt(e.target.value))}
                      className="flex-1 accent-orange-500"
                    />
                    <span className="text-sm font-semibold text-gray-700 w-16 text-right">
                      {form.autoAdvance.advanceDelay}s
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-gray-400 mt-1">
                    <span>Immédiat</span>
                    <span>5 min</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Per-category override summary */}
            {form.categories.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <Tag className="w-4 h-4 text-gray-400" /> Paramètres par catégorie
                </h3>
                <div className="space-y-2">
                  {form.categories.map((cat, idx) => (
                    <div key={cat.id} className="flex items-center justify-between py-2 px-3 rounded-lg bg-gray-50 border border-gray-100">
                      <span className="text-sm text-gray-700">
                        {cat.name || `Catégorie ${idx + 1} — ${cat.ageGroup} ${cat.gender} ${cat.weightClass}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cat.autoAdvance ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                          {cat.autoAdvance ? '⚡ Auto' : 'Manuel'}
                        </span>
                        <button
                          onClick={() => updateCategory(cat.id, 'autoAdvance', !cat.autoAdvance)}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${cat.autoAdvance ? 'bg-green-500' : 'bg-gray-300'}`}
                        >
                          <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${cat.autoAdvance ? 'translate-x-5' : 'translate-x-0.5'}`} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── STEP 6: Summary ───────────────────────────────────────────────── */}
        {step === 6 && (
          <div className="space-y-4">
            {/* Summary card */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-green-500" /> Récapitulatif
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Left col */}
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Compétition</p>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-orange-400 flex-shrink-0" />
                        <span className="text-sm font-semibold text-gray-900">{form.name || '—'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${DISCIPLINE_META[form.discipline].bg} ${DISCIPLINE_META[form.discipline].color}`}>
                          {form.discipline}
                        </span>
                        <span className="text-xs text-gray-500">{form.level}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Calendar className="w-3.5 h-3.5 text-gray-400" />
                        {form.dateStart || '—'}{form.dateEnd ? ` → ${form.dateEnd}` : ''}
                      </div>
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <MapPin className="w-3.5 h-3.5 text-gray-400" />
                        {[form.venue, form.city].filter(Boolean).join(', ') || '—'}
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Catégories</p>
                    {form.categories.length === 0 ? (
                      <p className="text-sm text-gray-400 italic">Aucune catégorie</p>
                    ) : (
                      <div className="space-y-1">
                        {form.categories.map((c, i) => (
                          <div key={c.id} className="flex items-center gap-2 text-sm text-gray-700">
                            <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-500 text-xs flex items-center justify-center font-medium">{i + 1}</span>
                            {c.name || `${c.ageGroup} ${c.gender} ${c.weightClass}`}
                            <span className="text-xs text-gray-400">({BRACKET_TYPE_LABELS[c.bracketType]})</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right col */}
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Tatamis</p>
                    {form.tatamiConfigs.length === 0 ? (
                      <p className="text-sm text-gray-400 italic">Aucun tatami configuré</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {form.tatamiConfigs.map(t => (
                          <span key={t.id} className={`text-xs px-2 py-1 rounded-lg font-medium ${t.isActive ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-gray-100 text-gray-400 border border-gray-200'}`}>
                            {t.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Phases</p>
                    {form.phaseDates.length === 0 ? (
                      <p className="text-sm text-gray-400 italic">Aucune phase définie</p>
                    ) : (
                      <div className="space-y-1">
                        {form.phaseDates.map(p => (
                          <div key={p.id} className="flex items-center gap-2 text-sm text-gray-700">
                            <Clock className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                            <span>{p.label}</span>
                            {p.date && <span className="text-xs text-gray-400">{p.date}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Avancement auto</p>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs px-2 py-1 rounded-full font-medium ${form.autoAdvance.enabled ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-gray-100 text-gray-500 border border-gray-200'}`}>
                        {form.autoAdvance.enabled ? '⚡ Activé' : 'Désactivé'}
                      </span>
                      {form.autoAdvance.enabled && (
                        <span className="text-xs text-gray-500">Délai: {form.autoAdvance.advanceDelay}s</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Validation warnings */}
            {(!form.name || !form.dateStart) && (
              <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-amber-800">Champs requis manquants</p>
                  <ul className="text-xs text-amber-700 mt-1 space-y-0.5">
                    {!form.name && <li>• Nom de la compétition</li>}
                    {!form.dateStart && <li>• Date de début</li>}
                  </ul>
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => handleSave(false)}
                disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-white border border-gray-300 text-gray-700 rounded-xl font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Sauvegarder en brouillon
              </button>
              <button
                onClick={() => handleSave(true)}
                disabled={saving || !form.name || !form.dateStart}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-orange-500 text-white rounded-xl font-medium hover:bg-orange-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Publier la compétition
              </button>
            </div>
          </div>
        )}

        {/* ── Navigation ────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t border-gray-200">
          <button
            onClick={() => setStep(s => Math.max(1, s - 1))}
            disabled={step === 1}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-4 h-4" /> Précédent
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleSave(false)}
              disabled={saving || !form.name}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" /> Sauvegarder
            </button>
          </div>

          {step < 6 ? (
            <button
              onClick={() => {
                if (step === 1 && !canProceed(1)) {
                  addToast('Veuillez renseigner le nom et la date de début.', 'error');
                  return;
                }
                setStep(s => Math.min(6, s + 1));
              }}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-gray-900 rounded-lg hover:bg-gray-800 transition-colors"
            >
              Suivant <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={() => handleSave(true)}
              disabled={saving || !form.name || !form.dateStart}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-orange-500 rounded-lg hover:bg-orange-600 transition-colors disabled:opacity-50"
            >
              <Send className="w-4 h-4" /> Publier
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
